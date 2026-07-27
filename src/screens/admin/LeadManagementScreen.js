import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, TextInput, Platform, StatusBar, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { getAllLeads, deleteLead, deleteCPLead, assignLeadToExecutive, assignCPLeadToExecutive, getAllUsers, subscribeToAllLeads } from '../../services/firestoreService';
import { syncLeadsFromGoogleSheet, syncLeadsToFirestore } from '../../services/googleSheetsService';
import { LEAD_STATUS, getLeadStatusColor, formatVisitDateTime } from '../../constants/constants';
import { exportLeadsToCsv } from '../../utils/exportLeads';
import { useDialog } from '../../context/DialogContext';

const PAGE_SIZE = 10;

const LeadManagementScreen = ({ navigation, route }) => {
  const { executiveId, executiveName, presetStatus, assignmentFilter, filterTitle, execFilter } = route.params || {};
  const isDrillDown = !!(executiveId || presetStatus || assignmentFilter);
  const { confirm, select, alert } = useDialog();
  const [leads, setLeads] = useState([]);
  const [filteredLeads, setFilteredLeads] = useState([]);
  const [executives, setExecutives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(presetStatus || 'All');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [sourceModalVisible, setSourceModalVisible] = useState(false);
  const [sheetModalVisible, setSheetModalVisible] = useState(false);
  const [sheetUrl, setSheetUrl] = useState('');

  // Helper to convert various timestamp formats to milliseconds
  const toMillis = (value) => {
    if (!value) return 0;
    if (typeof value.toDate === 'function') return value.toDate().getTime();
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    const t = new Date(value).getTime();
    return isNaN(t) ? 0 : t;
  };

  // Get window start time based on filter
  const getWindowStartMs = (filter) => {
    if (!filter || filter === 'All') return null;
    const now = new Date();
    const start = new Date(now);
    switch (filter) {
      case 'Today':
        start.setHours(0, 0, 0, 0);
        break;
      case 'This Week':
        start.setDate(now.getDate() - now.getDay());
        start.setHours(0, 0, 0, 0);
        break;
      case 'This Month':
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        break;
      default:
        return null;
    }
    return start.getTime();
  };

  // Live subscription to all leads. New leads (including Google Sheet imports)
  // appear instantly, without needing to re-open the screen or pull to refresh.
  useEffect(() => {
    setLoading(true);
    const windowStartMs = getWindowStartMs(execFilter);
    const applyScope = (leadsData) => {
      let filteredData = executiveId
        ? leadsData.filter(lead => lead.assignedTo === executiveId)
        : leadsData;
      if (assignmentFilter === 'assigned') {
        filteredData = filteredData.filter(lead => !!lead.assignedTo);
      } else if (assignmentFilter === 'unassigned') {
        filteredData = filteredData.filter(lead => !lead.assignedTo);
      }
      // Apply time filter if specified
      if (windowStartMs != null) {
        filteredData = filteredData.filter(lead => toMillis(lead.createdAt) >= windowStartMs);
      }
      setLeads(filteredData);
      setLoading(false);
    };
    const unsubscribe = subscribeToAllLeads(applyScope);
    return unsubscribe;
  }, [executiveId, assignmentFilter, execFilter]);

  useFocusEffect(
    React.useCallback(() => {
      loadExecutives();
    }, [])
  );

  useEffect(() => {
    filterLeads();
  }, [leads, searchQuery, statusFilter]);

  // One-off refresh (kept for callers after mutations; the live listener above
  // already keeps the list current, so this is a best-effort no-op fallback).
  const loadLeads = async () => {
    try {
      const leadsData = await getAllLeads();
      let filteredData = executiveId
        ? leadsData.filter(lead => lead.assignedTo === executiveId)
        : leadsData;
      if (assignmentFilter === 'assigned') {
        filteredData = filteredData.filter(lead => !!lead.assignedTo);
      } else if (assignmentFilter === 'unassigned') {
        filteredData = filteredData.filter(lead => !lead.assignedTo);
      }
      setLeads(filteredData);
    } catch (error) {
      console.error('Error loading leads:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadExecutives = async () => {
    try {
      const users = await getAllUsers();
      setExecutives(users);
    } catch (error) {
      console.error('Error loading executives:', error);
    }
  };

  const filterLeads = () => {
    let filtered = leads;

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

  const handleDeleteLead = async (lead) => {
    const ok = await confirm({
      title: 'Delete Lead',
      message: 'Are you sure you want to delete this lead?',
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      // Channel-partner leads live in the cpLeads collection and keep the CP's
      // submitted-lead counter in sync; route them to the dedicated delete so
      // the count doesn't drift. Direct leads go through the normal delete.
      if (lead.source === 'channelPartner') {
        await deleteCPLead(lead.id);
      } else {
        await deleteLead(lead.id);
      }
      Alert.alert('Success', 'Lead deleted successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to delete lead');
    }
  };

  const openAddLeadOptions = () => {
    setSourceModalVisible(true);
  };

  const chooseManual = () => {
    setSourceModalVisible(false);
    navigation.navigate('AddEditLead');
  };

  const chooseGoogleSheet = () => {
    setSourceModalVisible(false);
    setSheetUrl('');
    setSheetModalVisible(true);
  };

  const submitSheetUrl = () => {
    const url = sheetUrl.trim();
    if (!url) {
      Alert.alert('Enter URL', 'Please paste a Google Sheet URL.');
      return;
    }
    if (!url.includes('docs.google.com/spreadsheets')) {
      Alert.alert('Invalid URL', 'Please enter a valid Google Sheets URL.');
      return;
    }
    setSheetModalVisible(false);
    handleSyncFromGoogleSheet(url);
  };

  // Manual, on-demand import from a PUBLIC Google Sheet URL. (The private sheet
  // is imported automatically server-side by the Apps Script; this is only for
  // ad-hoc public sheets shared "Anyone with the link".)
  const handleSyncFromGoogleSheet = async (customUrl) => {
    try {
      setSyncing(true);

      const sheetLeads = await syncLeadsFromGoogleSheet(customUrl);

      if (sheetLeads.length === 0) {
        Alert.alert('No Leads', 'No leads found in Google Sheet');
        return;
      }

      // Get existing leads for duplicate checking
      const existingLeads = await getAllLeads();

      // Sync leads to Firestore with duplicate checking
      const result = await syncLeadsToFirestore(sheetLeads, existingLeads);

      await alert({
        title: 'Sync Complete',
        message: `Synced: ${result.synced.length} leads\nSkipped (duplicates): ${result.skipped.length} leads`,
      });
      // The live listener refreshes the list automatically; go back to the
      // dashboard so its stats update too.
      if (!executiveId) {
        navigation.navigate('Dashboard');
      }
    } catch (error) {
      console.error('Error syncing from Google Sheet:', error);
      Alert.alert('Sync Error', error.message || 'Failed to sync leads from Google Sheet');
    } finally {
      setSyncing(false);
    }
  };

  const handleAssignLead = async (lead) => {
    if (executives.length === 0) {
      Alert.alert('No Executives', 'No executives available to assign');
      return;
    }

    const uid = await select({
      title: 'Assign Lead',
      options: executives.map(exec => ({ label: exec.name, value: exec.uid })),
    });
    if (uid == null) return;

    const exec = executives.find(e => e.uid === uid);
    try {
      // Channel-partner leads live in the cpLeads collection; route them to the
      // matching assign function so we don't try to update a non-existent
      // leads/{id} doc. Use the executive's UID, not the document ID.
      if (lead.source === 'channelPartner') {
        await assignCPLeadToExecutive(lead.id, uid);
      } else {
        await assignLeadToExecutive(lead.id, uid);
      }
      Alert.alert('Success', `Lead assigned to ${exec?.name || 'executive'}`);
    } catch (error) {
      console.error('Error assigning lead:', error);
      Alert.alert('Error', 'Failed to assign lead');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Select / clear all currently-filtered leads.
  const allSelected = filteredLeads.length > 0 && filteredLeads.every((l) => selectedIds.includes(l.id));
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : filteredLeads.map((l) => l.id));
  };

  // Bulk (re)assign every selected lead to one executive.
  const handleAssignSelected = async () => {
    if (selectedIds.length === 0) return;
    if (executives.length === 0) {
      Alert.alert('No Executives', 'No executives available to assign');
      return;
    }
    const uid = await select({
      title: `Assign ${selectedIds.length} lead(s) to`,
      options: executives.map((exec) => ({ label: exec.name, value: exec.uid })),
    });
    if (uid == null) return;

    const exec = executives.find((e) => e.uid === uid);
    // Look up each selected lead so we can route CP leads to the cpLeads
    // collection instead of leads/{id} (which would throw "No document").
    const leadsById = new Map(leads.map((l) => [l.id, l]));
    let ok = 0;
    for (const id of selectedIds) {
      try {
        const lead = leadsById.get(id);
        if (lead?.source === 'channelPartner') {
          await assignCPLeadToExecutive(id, uid);
        } else {
          await assignLeadToExecutive(id, uid);
        }
        ok += 1;
      } catch (error) {
        console.error('Error assigning lead:', id, error);
      }
    }
    setSelectedIds([]);
    Alert.alert(
      ok === selectedIds.length ? 'Success' : 'Partially done',
      `${ok} of ${selectedIds.length} lead(s) assigned to ${exec?.name || 'executive'}`
    );
  };

  const getStatusColor = getLeadStatusColor;

  // uid -> executive name, so lead cards can show who a lead is assigned to.
  // Works for direct and CP leads alike (both store the executive uid in assignedTo).
  const execNameByUid = useMemo(() => {
    const map = {};
    executives.forEach((e) => { if (e.uid) map[e.uid] = e.name; });
    return map;
  }, [executives]);

  const renderLeadItem = ({ item }) => (
    <TouchableOpacity
      style={styles.leadCard}
      onPress={() => navigation.navigate('LeadDetail', { leadId: item.id, leadData: item })}
      activeOpacity={0.7}
    >
      <View style={styles.leadHeader}>
        <TouchableOpacity
          onPress={(e) => { e.stopPropagation(); toggleSelect(item.id); }}
          style={styles.checkbox}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons
            name={selectedIds.includes(item.id) ? 'checkbox' : 'square-outline'}
            size={22}
            color="#007AFF"
          />
        </TouchableOpacity>
        <View style={styles.leadInfo}>
          <Text style={styles.leadName}>{item.name}</Text>
          <Text style={styles.leadContact}>{item.email} • {item.phone}</Text>
          {item.source === 'channelPartner' && (
            <View style={styles.cpBadge}>
              <Ionicons name="people" size={12} color="#34C759" />
              <Text style={styles.cpBadgeText}>CP: {item.channelPartnerName || 'Channel Partner'}</Text>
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

      <View style={styles.assignedRow}>
        <Ionicons
          name={item.assignedTo ? 'person' : 'person-outline'}
          size={15}
          color={item.assignedTo ? '#007AFF' : '#999'}
        />
        <Text style={[styles.assignedText, !item.assignedTo && styles.assignedTextMuted]}>
          {item.assignedTo
            ? `Assigned To - ${execNameByUid[item.assignedTo] || 'Unknown'}`
            : 'Unassigned'}
        </Text>
      </View>

      {item.source === 'channelPartner' && !!item.channelPartnerCompany && (
        <View style={styles.cpCompanyRow}>
          <Ionicons name="business" size={15} color="#34C759" />
          <Text style={styles.cpCompanyText}>CP - {item.channelPartnerCompany}</Text>
        </View>
      )}

      {item.status === 'Site Visit' && !!(item.siteVisitAt || item.nextFollowUp) && (
        <View style={styles.visitDateRow}>
          <Ionicons name="location" size={15} color="#FF2D55" />
          <Text style={styles.visitDateText}>
            Visit: {item.siteVisitAt
              ? formatVisitDateTime(item.siteVisitAt)
              : new Date(item.nextFollowUp).toLocaleDateString()}
          </Text>
        </View>
      )}

      <View style={styles.leadActions}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={(e) => {
            e.stopPropagation();
            navigation.navigate('AddEditLead', { leadId: item.id, leadData: item });
          }}
        >
          <Ionicons name="create-outline" size={20} color="#007AFF" />
          <Text style={styles.actionText}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={(e) => {
            e.stopPropagation();
            handleAssignLead(item);
          }}
        >
          <Ionicons 
            name={item.assignedTo ? "person-checkmark-outline" : "person-add-outline"} 
            size={20} 
            color={item.assignedTo ? "#34C759" : "#FF9500"} 
          />
          <Text style={styles.actionText}>{item.assignedTo ? 'Assigned' : 'Assign'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionButton}
          onPress={(e) => {
            e.stopPropagation();
            handleDeleteLead(item);
          }}
        >
          <Ionicons name="trash-outline" size={20} color="#FF3B30" />
          <Text style={styles.actionText}>Delete</Text>
        </TouchableOpacity>
      </View>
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
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>
            {filterTitle || (executiveName ? `${executiveName}'s Leads` : 'Leads')}
          </Text>
          <Text style={styles.headerSubtitle}>{filteredLeads.length} leads</Text>
          {isDrillDown && (
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Text style={styles.backText}>← Back</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.headerActions}>
          {!isDrillDown && (
            <TouchableOpacity
              style={styles.addButton}
              onPress={openAddLeadOptions}
            >
              <Ionicons name="add" size={24} color="#fff" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.exportButton}
            onPress={() => exportLeadsToCsv(filteredLeads, executives)}
          >
            <Ionicons name="share-outline" size={20} color="#fff" />
          </TouchableOpacity>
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

      <View style={styles.selectBar}>
        <TouchableOpacity
          style={styles.selectAllBtn}
          onPress={toggleSelectAll}
          disabled={filteredLeads.length === 0}
        >
          <Ionicons
            name={allSelected ? 'checkbox' : 'square-outline'}
            size={20}
            color={filteredLeads.length === 0 ? '#ccc' : '#007AFF'}
          />
          <Text style={[styles.selectAllText, filteredLeads.length === 0 && { color: '#ccc' }]}>
            Select all ({filteredLeads.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.assignSelectedBtn, selectedIds.length === 0 && styles.assignSelectedBtnDisabled]}
          onPress={handleAssignSelected}
          disabled={selectedIds.length === 0}
        >
          <Ionicons name="person-add" size={16} color="#fff" />
          <Text style={styles.assignSelectedText}>Assign ({selectedIds.length})</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={pageLeads}
        renderItem={renderLeadItem}
        keyExtractor={(item) => item.id}
        extraData={selectedIds}
        contentContainerStyle={styles.listContent}
        ListFooterComponent={renderPagination}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="document-text-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No leads found</Text>
          </View>
        }
      />

      {/* Add-lead source chooser */}
      <Modal
        visible={sourceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSourceModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setSourceModalVisible(false)}
        >
          <TouchableOpacity style={styles.modalContent} activeOpacity={1} onPress={() => {}}>
            <Text style={styles.modalTitle}>Add New Lead</Text>
            <Text style={styles.modalSubtitle}>How would you like to add leads?</Text>

            <TouchableOpacity style={styles.optionButton} onPress={chooseManual}>
              <Ionicons name="create-outline" size={22} color="#007AFF" />
              <View style={styles.optionTextWrap}>
                <Text style={styles.optionTitle}>Manual</Text>
                <Text style={styles.optionDesc}>Enter lead details yourself</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#bbb" />
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionButton} onPress={chooseGoogleSheet}>
              <Ionicons name="grid-outline" size={22} color="#34C759" />
              <View style={styles.optionTextWrap}>
                <Text style={styles.optionTitle}>Google Sheet</Text>
                <Text style={styles.optionDesc}>Import from a public sheet URL</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#bbb" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setSourceModalVisible(false)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Google Sheet URL input */}
      <Modal
        visible={sheetModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Import from Google Sheet</Text>
            <Text style={styles.modalSubtitle}>
              Paste the Google Sheet link. The sheet must be shared as "Anyone with the link".
            </Text>

            <TextInput
              style={styles.sheetInput}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={sheetUrl}
              onChangeText={setSheetUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              multiline
            />

            <TouchableOpacity
              style={styles.modalPrimaryButton}
              onPress={submitSheetUrl}
              disabled={syncing}
            >
              {syncing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.modalPrimaryText}>Sync Leads</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setSheetModalVisible(false)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    marginTop: 4,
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
  headerLeft: {
    flexShrink: 1,
    marginRight: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  syncButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#34C759',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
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
    elevation: 5,
  },
  searchContainer: {
    flexDirection: 'row',
    padding: 15,
    backgroundColor: '#fff',
  },
  selectBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginLeft: 6,
  },
  assignSelectedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  assignSelectedBtnDisabled: {
    backgroundColor: '#bcd7f5',
  },
  assignSelectedText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  checkbox: {
    marginRight: 10,
    justifyContent: 'center',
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
    marginBottom: 12,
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
  visitDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  visitDateText: {
    fontSize: 13,
    color: '#FF2D55',
    fontWeight: '600',
  },
  assignedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  assignedText: {
    fontSize: 13,
    color: '#007AFF',
    fontWeight: '600',
  },
  assignedTextMuted: {
    color: '#999',
  },
  cpCompanyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  cpCompanyText: {
    fontSize: 13,
    color: '#34C759',
    fontWeight: '600',
  },
  leadActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    paddingTop: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 20,
  },
  actionText: {
    fontSize: 14,
    marginLeft: 4,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#666',
    marginBottom: 16,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#eee',
    backgroundColor: '#fafafa',
    marginBottom: 12,
  },
  optionTextWrap: {
    flex: 1,
    marginLeft: 12,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  optionDesc: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  sheetInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    backgroundColor: '#f9f9f9',
    minHeight: 70,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  modalPrimaryButton: {
    backgroundColor: '#007AFF',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalPrimaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalCancelButton: {
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  modalCancelText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
});

export default LeadManagementScreen;
