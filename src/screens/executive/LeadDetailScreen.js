import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking, Platform, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { getLead, updateLead, getCPLead, updateCPLead } from '../../services/firestoreService';
import { LEAD_STATUS, getLeadStatusColor, formatVisitDateTime } from '../../constants/constants';

const LeadDetailScreen = ({ route, navigation }) => {
  const { leadId, leadData } = route.params;
  const { userData } = useAuth();
  const { confirm } = useDialog();
  const [lead, setLead] = useState(leadData || null);
  const [loading, setLoading] = useState(!leadData);
  // Site-Visit date+time capture. `siteVisitDate` is the working value; the
  // iOS/web modal is driven by `siteVisitPickerVisible`, and Android uses the
  // two native dialogs sequentially via `androidVisitMode` ('date' -> 'time').
  const [siteVisitDate, setSiteVisitDate] = useState(new Date());
  const [siteVisitPickerVisible, setSiteVisitPickerVisible] = useState(false);
  const [androidVisitMode, setAndroidVisitMode] = useState(null);

  // Reload the lead every time the screen regains focus (e.g. after adding a
  // follow-up) so the follow-up history and status stay up to date.
  useFocusEffect(
    React.useCallback(() => {
      loadLead();
    }, [leadId])
  );

  const loadLead = async () => {
    try {
      // Try to load as regular lead first
      const regularLead = await getLead(leadId);
      if (regularLead) {
        // `source` is the discriminator ('direct' vs 'channelPartner') that decides
        // which collection to update; `leadSource` holds the marketing source shown
        // in the UI. Keep them separate so neither clobbers the other.
        setLead({ ...regularLead, source: 'direct', leadSource: regularLead.source });
        setLoading(false);
        return;
      }

      // If not found, try as CP lead
      const cpLead = await getCPLead(leadId);
      if (cpLead) {
        // Map CP lead fields to match regular lead structure
        setLead({
          ...cpLead,
          source: 'channelPartner',
          name: cpLead.leadName,
          email: cpLead.leadEmail,
          phone: cpLead.leadPhone,
          villaType: cpLead.projectInterest,
          budget: cpLead.budget,
          leadSource: cpLead.leadSource,
        });
      }
    } catch (error) {
      console.error('Error loading lead:', error);
      Alert.alert('Error', 'Failed to load lead details');
    } finally {
      setLoading(false);
    }
  };

  // Persist a status change (plus any extra fields) to the correct collection —
  // cpLeads for Channel Partner leads, leads otherwise — and update local state.
  const commitStatus = async (newStatus, extra = {}) => {
    try {
      const payload = { status: newStatus, ...extra };
      if (lead.source === 'channelPartner') {
        await updateCPLead(leadId, payload);
      } else {
        await updateLead(leadId, payload);
      }
      setLead({ ...lead, ...payload });
      Alert.alert('Success', 'Status updated successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to update status');
    }
  };

  const handleStatusChange = async (newStatus) => {
    // Site Visit needs a scheduled date + time — open the picker instead of the
    // plain confirm. Applies to both direct and CP leads. Cancelling aborts the
    // status change (nothing is saved).
    if (newStatus === LEAD_STATUS.SITE_VISIT) {
      const initial = lead.siteVisitAt ? new Date(lead.siteVisitAt) : new Date();
      setSiteVisitDate(isNaN(initial.getTime()) ? new Date() : initial);
      if (Platform.OS === 'android') {
        setAndroidVisitMode('date');
      } else {
        setSiteVisitPickerVisible(true);
      }
      return;
    }

    const ok = await confirm({
      title: 'Update Status',
      message: `Change status to ${newStatus}?`,
      confirmText: 'Update',
    });
    if (!ok) return;
    await commitStatus(newStatus);
  };

  // Android shows two sequential native dialogs: pick the date, then the time.
  const onAndroidVisitChange = (event, picked) => {
    if (event.type !== 'set' || !picked) {
      setAndroidVisitMode(null);
      return;
    }
    if (androidVisitMode === 'date') {
      const d = new Date(siteVisitDate);
      d.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      setSiteVisitDate(d);
      setAndroidVisitMode('time');
    } else {
      const d = new Date(siteVisitDate);
      d.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      setAndroidVisitMode(null);
      commitStatus(LEAD_STATUS.SITE_VISIT, { siteVisitAt: d.toISOString() });
    }
  };

  // iOS inline picker updates the working value until the user taps Done.
  const onIosVisitChange = (event, picked) => {
    if (picked) setSiteVisitDate(picked);
  };

  const confirmSiteVisit = () => {
    setSiteVisitPickerVisible(false);
    commitStatus(LEAD_STATUS.SITE_VISIT, { siteVisitAt: siteVisitDate.toISOString() });
  };

  // Web <input type="datetime-local"> uses 'YYYY-MM-DDTHH:mm' in LOCAL time.
  const toDatetimeLocalValue = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const sanitizePhone = (phone) => (phone || '').replace(/[^\d+]/g, '');

  const handleCall = () => {
    const number = sanitizePhone(lead.phone);
    if (!number) {
      Alert.alert('No phone number', 'This lead does not have a phone number.');
      return;
    }
    Linking.openURL(`tel:${number}`).catch(() =>
      Alert.alert('Error', 'Unable to open the phone dialer.')
    );
  };

  const handleWhatsApp = () => {
    const number = sanitizePhone(lead.phone);
    if (!number) {
      Alert.alert('No phone number', 'This lead does not have a phone number.');
      return;
    }
    // Try the WhatsApp app first, then fall back to the wa.me web link
    Linking.openURL(`whatsapp://send?phone=${number}`).catch(() =>
      Linking.openURL(`https://wa.me/${number}`).catch(() =>
        Alert.alert('Error', 'WhatsApp does not appear to be installed.')
      )
    );
  };

  // createdAt may be an ISO string (new follow-ups) or a Firestore Timestamp (legacy)
  const toDateValue = (value) => {
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate();
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  };

  const getFollowUpTime = (followUp) => {
    const d = toDateValue(followUp?.createdAt);
    return d ? d.getTime() : 0;
  };

  const formatFollowUpDate = (value) => {
    const d = toDateValue(value);
    return d ? d.toLocaleDateString() : 'N/A';
  };

  const getStatusColor = getLeadStatusColor;

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={[styles.statusBadge, { backgroundColor: getStatusColor(lead.status) }]}>
            <Text style={styles.statusText}>{lead.status}</Text>
          </View>
          {lead.source === 'channelPartner' && (
            <View style={styles.cpBadge}>
              <Ionicons name="people" size={14} color="#34C759" />
              <Text style={styles.cpBadgeText}>Channel Partner</Text>
            </View>
          )}
        </View>
        <Text style={styles.headerTitle}>{lead.name}</Text>
        {lead.source === 'channelPartner' && lead.channelPartnerName && (
          <Text style={styles.cpName}>From: {lead.channelPartnerName}</Text>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Contact Information</Text>
        <View style={styles.infoRow}>
          <Ionicons name="mail" size={20} color="#007AFF" />
          <Text style={styles.infoText}>{lead.email}</Text>
        </View>
        <View style={styles.infoRow}>
          <Ionicons name="call" size={20} color="#007AFF" />
          <Text style={styles.infoText}>{lead.phone}</Text>
        </View>
        {lead.phone ? (
          <View style={styles.contactActions}>
            <TouchableOpacity
              style={[styles.contactButton, styles.callButton]}
              onPress={handleCall}
              activeOpacity={0.8}
            >
              <Ionicons name="call" size={18} color="#fff" />
              <Text style={styles.contactButtonText}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.contactButton, styles.whatsappButton]}
              onPress={handleWhatsApp}
              activeOpacity={0.8}
            >
              <Ionicons name="logo-whatsapp" size={18} color="#fff" />
              <Text style={styles.contactButtonText}>WhatsApp</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {lead.address && (
          <View style={styles.infoRow}>
            <Ionicons name="location" size={20} color="#007AFF" />
            <Text style={styles.infoText}>{lead.address}</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Property Requirements</Text>
        <View style={styles.infoRow}>
          <Ionicons name="home" size={20} color="#FF9500" />
          <Text style={styles.infoText}>{lead.villaType || 'Not specified'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Ionicons name="cash" size={20} color="#FF9500" />
          <Text style={styles.infoText}>{lead.budget || 'Not specified'}</Text>
        </View>
        <View style={styles.infoRow}>
          <Ionicons name="information-circle" size={20} color="#FF9500" />
          <Text style={styles.infoText}>Source: {lead.leadSource || 'Not specified'}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Update Status</Text>
        <View style={styles.statusOptions}>
          {Object.values(LEAD_STATUS).map((status) => (
            <TouchableOpacity
              key={status}
              style={[
                styles.statusOption,
                lead.status === status && styles.activeStatusOption,
                { borderColor: getStatusColor(status) }
              ]}
              onPress={() => handleStatusChange(status)}
            >
              <Text
                style={[
                  styles.statusOptionText,
                  lead.status === status && styles.activeStatusOptionText,
                  { color: lead.status === status ? '#fff' : getStatusColor(status) }
                ]}
              >
                {status}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {lead.status === LEAD_STATUS.SITE_VISIT && !!(lead.siteVisitAt || lead.nextFollowUp) && (
          <View style={styles.visitInfoRow}>
            <Ionicons name="location" size={18} color="#FF2D55" />
            <Text style={styles.visitInfoText}>
              Site Visit: {lead.siteVisitAt
                ? formatVisitDateTime(lead.siteVisitAt)
                : new Date(lead.nextFollowUp).toLocaleDateString()}
            </Text>
            <TouchableOpacity onPress={() => handleStatusChange(LEAD_STATUS.SITE_VISIT)}>
              <Text style={styles.visitEditText}>Change</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Follow-up History</Text>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => navigation.navigate('AddFollowUp', { leadId, leadData: lead })}
          >
            <Ionicons name="add" size={20} color="#fff" />
          </TouchableOpacity>
        </View>

        {lead.followUpHistory && lead.followUpHistory.length > 0 ? (
          [...lead.followUpHistory]
            .sort((a, b) => getFollowUpTime(b) - getFollowUpTime(a))
            .map((followUp, index) => (
            <View key={index} style={styles.followUpCard}>
              <View style={styles.followUpHeader}>
                <Text style={styles.followUpType}>{followUp.type}</Text>
                <Text style={styles.followUpDate}>
                  {formatFollowUpDate(followUp.createdAt)}
                </Text>
              </View>
              <Text style={styles.followUpNotes}>{followUp.notes}</Text>
              {followUp.nextFollowUpDate && (
                <View style={styles.nextFollowUp}>
                  <Ionicons name="calendar" size={14} color="#FF9500" />
                  <Text style={styles.nextFollowUpText}>
                    Next: {new Date(followUp.nextFollowUpDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </Text>
                </View>
              )}
            </View>
          ))
        ) : (
          <Text style={styles.noDataText}>No follow-ups recorded yet</Text>
        )}
      </View>

      {lead.notes && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notes</Text>
          <Text style={styles.notesText}>{lead.notes}</Text>
        </View>
      )}

      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => navigation.navigate('AddFollowUp', { leadId, leadData: lead })}
        >
          <Ionicons name="add-circle" size={24} color="#007AFF" />
          <Text style={styles.actionButtonText}>Add Follow-up</Text>
        </TouchableOpacity>
      </View>

      {/* Android: sequential native date -> time dialogs for the Site Visit. */}
      {Platform.OS === 'android' && androidVisitMode && (
        <DateTimePicker
          value={siteVisitDate}
          mode={androidVisitMode}
          display="default"
          onChange={onAndroidVisitChange}
        />
      )}

      {/* iOS & Web: modal with an inline datetime picker (web uses a native input). */}
      <Modal
        visible={Platform.OS !== 'android' && siteVisitPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSiteVisitPickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Schedule Site Visit</Text>

            {Platform.OS === 'web' ? (
              <input
                type="datetime-local"
                value={toDatetimeLocalValue(siteVisitDate)}
                onChange={(e) => {
                  if (e.target.value) setSiteVisitDate(new Date(e.target.value));
                }}
                style={{
                  padding: 12,
                  fontSize: 16,
                  borderRadius: 8,
                  border: '1px solid #ddd',
                  backgroundColor: '#fff',
                  width: '100%',
                  boxSizing: 'border-box',
                  marginBottom: 16,
                }}
              />
            ) : (
              <DateTimePicker
                value={siteVisitDate}
                mode="datetime"
                display="inline"
                onChange={onIosVisitChange}
                style={styles.iosPicker}
              />
            )}

            <TouchableOpacity style={styles.doneButton} onPress={confirmSiteVisit}>
              <Text style={styles.doneButtonText}>Confirm Visit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancelModalButton}
              onPress={() => setSiteVisitPickerVisible(false)}
            >
              <Text style={styles.cancelModalText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    backgroundColor: '#fff',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    alignItems: 'center',
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
  },
  cpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F8EE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  cpBadgeText: {
    fontSize: 12,
    color: '#34C759',
    marginLeft: 4,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  cpName: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  section: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 15,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  infoText: {
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
  },
  contactActions: {
    flexDirection: 'row',
    marginTop: 4,
    marginLeft: 32,
  },
  contactButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 10,
  },
  callButton: {
    backgroundColor: '#007AFF',
  },
  whatsappButton: {
    backgroundColor: '#25D366',
  },
  contactButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    marginLeft: 6,
  },
  statusOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  statusOption: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
    marginBottom: 8,
  },
  activeStatusOption: {
    backgroundColor: '#007AFF',
  },
  statusOptionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  activeStatusOptionText: {
    color: '#fff',
  },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  followUpCard: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  followUpHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  followUpType: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  followUpDate: {
    fontSize: 12,
    color: '#666',
  },
  followUpNotes: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  nextFollowUp: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  nextFollowUpText: {
    fontSize: 12,
    color: '#FF9500',
    marginLeft: 4,
  },
  noDataText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    paddingVertical: 20,
  },
  notesText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    padding: 15,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginLeft: 8,
  },
  visitInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    padding: 12,
    backgroundColor: '#FFF0F3',
    borderRadius: 8,
  },
  visitInfoText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#FF2D55',
    marginLeft: 8,
  },
  visitEditText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#007AFF',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modalContent: {
    backgroundColor: '#fff',
    padding: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1a1a1a',
    marginBottom: 12,
    textAlign: 'center',
  },
  iosPicker: {
    alignSelf: 'center',
  },
  doneButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  doneButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  cancelModalButton: {
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  cancelModalText: {
    color: '#666',
    fontSize: 16,
  },
});

export default LeadDetailScreen;
