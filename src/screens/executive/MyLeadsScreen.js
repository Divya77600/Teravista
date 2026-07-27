import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, TextInput, Platform, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { subscribeToAssignedLeads } from '../../services/firestoreService';
import { LEAD_STATUS, getLeadStatusColor, formatVisitDateTime } from '../../constants/constants';
import { exportLeadsToCsv } from '../../utils/exportLeads';

const PAGE_SIZE = 10;

const MyLeadsScreen = ({ navigation, route }) => {
  const { presetStatus, filterTitle, followUpToday } = route.params || {};
  const isDrillDown = !!(presetStatus || followUpToday);
  const { userData } = useAuth();
  const { select } = useDialog();
  const [leads, setLeads] = useState([]);
  const [filteredLeads, setFilteredLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(presetStatus || 'All');
  const [currentPage, setCurrentPage] = useState(1);

  // Live subscription to this executive's leads (direct + Channel Partner).
  // Newly assigned leads appear instantly without re-opening the screen.
  useEffect(() => {
    if (!userData?.uid) {
      setLeads([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeToAssignedLeads(userData.uid, (leadsData) => {
      setLeads(leadsData);
      setLoading(false);
    });
    return unsubscribe;
  }, [userData?.uid]);

  useEffect(() => {
    filterLeads();
  }, [leads, searchQuery, statusFilter]);

  const filterLeads = () => {
    let filtered = leads;

    if (followUpToday) {
      const today = new Date().toDateString();
      filtered = filtered.filter((lead) => {
        if (!lead.nextFollowUp) return false;
        const d = new Date(lead.nextFollowUp);
        return !isNaN(d.getTime()) && d.toDateString() === today;
      });
    }

    if (searchQuery) {
      filtered = filtered.filter(lead =>
        lead.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        lead.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        lead.phone?.includes(searchQuery)
      );
    }

    if (statusFilter !== 'All') {
      filtered = filtered.filter(lead => lead.status === statusFilter);
    }

    setFilteredLeads(filtered);
    setCurrentPage(1); // reset to first page whenever filters change
  };

  const sanitizePhone = (phone) => (phone || '').replace(/[^\d+]/g, '');

  const handleCall = (phone) => {
    const number = sanitizePhone(phone);
    if (!number) {
      Alert.alert('No phone number', 'This lead does not have a phone number.');
      return;
    }
    Linking.openURL(`tel:${number}`).catch(() =>
      Alert.alert('Error', 'Unable to open the phone dialer.')
    );
  };

  const handleWhatsApp = (phone) => {
    const number = sanitizePhone(phone);
    if (!number) {
      Alert.alert('No phone number', 'This lead does not have a phone number.');
      return;
    }
    Linking.openURL(`whatsapp://send?phone=${number}`).catch(() =>
      Linking.openURL(`https://wa.me/${number}`).catch(() =>
        Alert.alert('Error', 'WhatsApp does not appear to be installed.')
      )
    );
  };

  const getStatusColor = (status) => {
    return getLeadStatusColor(status);
  };

  const renderLeadItem = ({ item }) => (
    <TouchableOpacity
      style={styles.leadCard}
      onPress={() => navigation.navigate('LeadDetail', { leadId: item.id, leadData: item })}
    >
      <View style={styles.leadHeader}>
        <View style={styles.leadInfo}>
          <Text style={styles.leadName}>{item.name}</Text>
          <Text style={styles.leadContact}>{item.email} • {item.phone}</Text>
          {item.source === 'channelPartner' && (
            <View style={styles.cpBadge}>
              <Ionicons name="people" size={12} color="#34C759" />
              <Text style={styles.cpBadgeText}>CP: {item.channelPartnerName}</Text>
            </View>
          )}
        </View>
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
          <Text style={styles.statusText}>{item.status}</Text>
        </View>
      </View>

      <View style={styles.leadDetails}>
        <View style={styles.detailItem}>
          <Ionicons name="home" size={16} color="#666" />
          <Text style={styles.detailText}>{item.villaType || 'Not specified'}</Text>
        </View>
        <View style={styles.detailItem}>
          <Ionicons name="cash" size={16} color="#666" />
          <Text style={styles.detailText}>{item.budget || 'Not specified'}</Text>
        </View>
      </View>

      {item.source === 'channelPartner' && !!item.channelPartnerCompany && (
        <View style={styles.cpCompanyRow}>
          <Ionicons name="business" size={14} color="#34C759" />
          <Text style={styles.cpCompanyText}>CP - {item.channelPartnerCompany}</Text>
        </View>
      )}

      {item.status === 'Site Visit' && !!(item.siteVisitAt || item.nextFollowUp) && (
        <View style={styles.followUpInfo}>
          <Ionicons name="location" size={14} color="#FF2D55" />
          <Text style={styles.followUpText}>
            Visit: {item.siteVisitAt
              ? formatVisitDateTime(item.siteVisitAt)
              : new Date(item.nextFollowUp).toLocaleDateString()}
          </Text>
        </View>
      )}

      {item.status !== 'Site Visit' && !!item.nextFollowUp && (
        <View style={styles.followUpInfo}>
          <Ionicons name="calendar" size={14} color="#FF9500" />
          <Text style={styles.followUpText}>
            Next Follow-up: {new Date(item.nextFollowUp).toLocaleDateString()}
          </Text>
        </View>
      )}

      {item.phone ? (
        <View style={styles.contactActions}>
          <TouchableOpacity
            style={[styles.contactButton, styles.callButton]}
            onPress={(e) => {
              e.stopPropagation();
              handleCall(item.phone);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="call" size={16} color="#fff" />
            <Text style={styles.contactButtonText}>Call</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.contactButton, styles.whatsappButton]}
            onPress={(e) => {
              e.stopPropagation();
              handleWhatsApp(item.phone);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="logo-whatsapp" size={16} color="#fff" />
            <Text style={styles.contactButtonText}>WhatsApp</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const pageLeads = filteredLeads.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const renderPagination = () => {
    if (filteredLeads.length <= PAGE_SIZE) return null;
    return (
      <View style={styles.pagination}>
        <TouchableOpacity
          style={[styles.pageButton, currentPage === 1 && styles.pageButtonDisabled]}
          onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
          disabled={currentPage === 1}
        >
          <Ionicons name="chevron-back" size={18} color={currentPage === 1 ? '#bbb' : '#007AFF'} />
          <Text style={[styles.pageButtonText, currentPage === 1 && styles.pageButtonTextDisabled]}>Prev</Text>
        </TouchableOpacity>

        <Text style={styles.pageIndicator}>Page {currentPage} of {totalPages}</Text>

        <TouchableOpacity
          style={[styles.pageButton, currentPage === totalPages && styles.pageButtonDisabled]}
          onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          disabled={currentPage === totalPages}
        >
          <Text style={[styles.pageButtonText, currentPage === totalPages && styles.pageButtonTextDisabled]}>Next</Text>
          <Ionicons name="chevron-forward" size={18} color={currentPage === totalPages ? '#bbb' : '#007AFF'} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>{filterTitle || 'My Leads'}</Text>
          <Text style={styles.headerSubtitle}>{filteredLeads.length} leads</Text>
          {isDrillDown && (
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Text style={styles.backText}>← Back</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.exportButton}
            onPress={() => exportLeadsToCsv(filteredLeads)}
          >
            <Ionicons name="share-outline" size={20} color="#fff" />
          </TouchableOpacity>
          {!isDrillDown && (
            <TouchableOpacity
              style={styles.addButton}
              onPress={() => navigation.navigate('AddEditLead')}
            >
              <Ionicons name="add" size={24} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search leads..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <TouchableOpacity
          style={styles.filterButton}
          onPress={async () => {
            const statuses = ['All', ...Object.values(LEAD_STATUS)];
            const status = await select({
              title: 'Filter by Status',
              options: statuses,
              value: statusFilter,
            });
            if (status != null) setStatusFilter(status);
          }}
        >
          <Ionicons name="filter" size={20} color="#007AFF" />
        </TouchableOpacity>
      </View>

      {statusFilter !== 'All' && (
        <View style={styles.filterTag}>
          <Text style={styles.filterTagText}>Status: {statusFilter}</Text>
          <TouchableOpacity onPress={() => setStatusFilter('All')}>
            <Ionicons name="close-circle" size={16} color="#FF3B30" />
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={pageLeads}
        renderItem={renderLeadItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListFooterComponent={renderPagination}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="document-text-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No leads found</Text>
          </View>
        }
      />
    </View>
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerLeft: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exportButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FF9500',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  addButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  backText: {
    fontSize: 14,
    color: '#007AFF',
    marginTop: 6,
  },
  searchContainer: {
    flexDirection: 'row',
    padding: 15,
    backgroundColor: '#fff',
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontSize: 16,
    marginRight: 10,
  },
  filterButton: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginHorizontal: 15,
    marginBottom: 10,
    borderRadius: 16,
    alignSelf: 'flex-start',
  },
  filterTagText: {
    fontSize: 12,
    color: '#007AFF',
    marginRight: 6,
  },
  listContent: {
    padding: 15,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 4,
  },
  pageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#E3F2FD',
  },
  pageButtonDisabled: {
    backgroundColor: '#f0f0f0',
  },
  pageButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginHorizontal: 2,
  },
  pageButtonTextDisabled: {
    color: '#bbb',
  },
  pageIndicator: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  leadCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  leadHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  leadInfo: {
    flex: 1,
  },
  leadName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  leadContact: {
    fontSize: 14,
    color: '#666',
  },
  cpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F8EE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  cpBadgeText: {
    fontSize: 11,
    color: '#34C759',
    marginLeft: 4,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
  },
  leadDetails: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 15,
  },
  detailText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 4,
  },
  followUpInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  followUpText: {
    fontSize: 12,
    color: '#FF9500',
    marginLeft: 6,
  },
  cpCompanyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  cpCompanyText: {
    fontSize: 13,
    color: '#34C759',
    fontWeight: '600',
  },
  contactActions: {
    flexDirection: 'row',
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingTop: 12,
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
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    marginTop: 10,
  },
});

export default MyLeadsScreen;
