import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { db } from '../../../firebaseConfig';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { getAllUsers, assignCPLeadToExecutive, deleteCPLead } from '../../services/firestoreService';
import { formatVisitDateTime } from '../../constants/constants';
import { useDialog } from '../../context/DialogContext';

const PAGE_SIZE = 10;

const CPLeadsScreen = ({ navigation, route }) => {
  const { partnerId, partnerName } = route.params || {};
  const { select, confirm } = useDialog();
  const [leads, setLeads] = useState([]);
  const [executives, setExecutives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    setCurrentPage(1); // reset to first page when the search or filter changes
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    const q = query(
      collection(db, 'cpLeads'),
      where('channelPartnerId', '==', partnerId),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setLeads(leadsData);
      setLoading(false);
    }, (error) => {
      console.error('Error fetching CP leads:', error);
      setLoading(false);
    });

    return unsubscribe;
  }, [partnerId]);

  useEffect(() => {
    loadExecutives();
  }, []);

  const loadExecutives = async () => {
    try {
      const users = await getAllUsers();
      setExecutives(users.filter(user => user.role === 'Executive'));
    } catch (error) {
      console.error('Error loading executives:', error);
    }
  };

  const handleAssignLead = async (leadId) => {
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
      await assignCPLeadToExecutive(leadId, uid);
      Alert.alert('Success', `Lead assigned to ${exec?.name || 'executive'}`);
    } catch (error) {
      console.error('Error assigning lead:', error);
      Alert.alert('Error', 'Failed to assign lead');
    }
  };

  const handleDeleteLead = async (leadId) => {
    const ok = await confirm({
      title: 'Delete Lead',
      message: 'Are you sure you want to delete this lead?',
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteCPLead(leadId);
      Alert.alert('Success', 'Lead deleted successfully');
    } catch (error) {
      Alert.alert('Error', 'Failed to delete lead');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Bulk-assign every selected lead to one executive.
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
    let ok = 0;
    for (const id of selectedIds) {
      try {
        await assignCPLeadToExecutive(id, uid);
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

  const getStatusColor = (status) => {
    switch (status) {
      case 'new': return '#007AFF';
      case 'contacted': return '#FF9500';
      case 'qualified': return '#5856D6';
      case 'converted': return '#34C759';
      case 'lost': return '#FF3B30';
      default: return '#999';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'new': return 'New';
      case 'contacted': return 'Contacted';
      case 'qualified': return 'Qualified';
      case 'converted': return 'Converted';
      case 'lost': return 'Lost';
      default: return status;
    }
  };

  // Filter by status. Options are built from the statuses actually present on the
  // CP leads (they use their own status values), labelled via getStatusLabel.
  const openStatusFilter = async () => {
    const present = Array.from(new Set(leads.map((l) => l.status).filter(Boolean)));
    const options = [
      { label: 'All statuses', value: 'All' },
      ...present.map((s) => ({ label: getStatusLabel(s), value: s })),
    ];
    const chosen = await select({ title: 'Filter by Status', options, value: statusFilter });
    if (chosen != null) setStatusFilter(chosen);
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = timestamp.toDate();
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  };

  const openDetails = (item) => navigation.navigate('LeadDetail', {
    leadId: item.id,
    leadData: {
      ...item,
      source: 'channelPartner',
      name: item.leadName,
      email: item.leadEmail,
      phone: item.leadPhone,
    },
  });

  const renderLeadItem = ({ item }) => (
    <TouchableOpacity style={styles.leadCard} activeOpacity={0.7} onPress={() => openDetails(item)}>
      <View style={styles.leadHeader}>
        {!item.assignedTo && (
          <TouchableOpacity
            onPress={() => toggleSelect(item.id)}
            style={styles.checkbox}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={selectedIds.includes(item.id) ? 'checkbox' : 'square-outline'}
              size={22}
              color="#007AFF"
            />
          </TouchableOpacity>
        )}
        <View style={styles.leadInfo}>
          <Text style={styles.leadName}>{item.leadName}</Text>
          <Text style={styles.leadContact}>{item.leadEmail || 'No email'} • {item.leadPhone}</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
          <Text style={styles.statusText}>{getStatusLabel(item.status)}</Text>
        </View>
      </View>

      <View style={styles.leadDetails}>
        <View style={styles.detailItem}>
          <Ionicons name="person-outline" size={16} color="#666" />
          <Text style={styles.detailText}>CP: {item.channelPartnerName}</Text>
        </View>
        {!!item.projectInterest && (
          <View style={styles.detailItem}>
            <Ionicons name="home-outline" size={16} color="#666" />
            <Text style={styles.detailText}>{item.projectInterest}</Text>
          </View>
        )}
        {!!item.budget && (
          <View style={styles.detailItem}>
            <Ionicons name="cash-outline" size={16} color="#666" />
            <Text style={styles.detailText}>{item.budget}</Text>
          </View>
        )}
        <View style={styles.detailItem}>
          <Ionicons name="calendar-outline" size={16} color="#666" />
          <Text style={styles.detailText}>{formatDate(item.createdAt)}</Text>
        </View>
      </View>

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
          style={[styles.actionButton, !item.assignedTo && styles.assignButton]}
          onPress={() => handleAssignLead(item.id)}
          disabled={!!item.assignedTo}
        >
          <Ionicons 
            name={item.assignedTo ? "checkmark-circle" : "person-add"}
            size={20} 
            color={item.assignedTo ? "#34C759" : "#fff"} 
          />
          <Text style={[!item.assignedTo ? styles.actionTextWhite : styles.actionText, item.assignedTo && styles.assignedText]}>
            {item.assignedTo ? 'Assigned' : 'Assign'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => handleDeleteLead(item.id)}
        >
          <Ionicons name="trash-outline" size={20} color="#FF3B30" />
          <Text style={styles.actionText}>Delete</Text>
        </TouchableOpacity>
        {/* <Text style={styles.leadId}>ID: {item.id}</Text> */}
      </View>
    </TouchableOpacity>
  );

  const filteredLeads = leads.filter((l) => {
    const s = searchQuery.trim().toLowerCase();
    const matchesSearch = !s
      || (l.leadName || '').toLowerCase().includes(s)
      || (l.leadPhone || '').includes(searchQuery.trim())
      || (l.leadEmail || '').toLowerCase().includes(s);
    const matchesStatus = statusFilter === 'All' || (l.status || '') === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Only unassigned leads can be selected for assignment.
  const assignableIds = filteredLeads.filter((l) => !l.assignedTo).map((l) => l.id);
  const allSelected = assignableIds.length > 0 && assignableIds.every((id) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : assignableIds);
  };

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageLeads = filteredLeads.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const renderPagination = () => {
    if (filteredLeads.length <= PAGE_SIZE) return null;
    return (
      <View style={styles.pagination}>
        <TouchableOpacity
          style={[styles.pageButton, safePage === 1 && styles.pageButtonDisabled]}
          onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
          disabled={safePage === 1}
        >
          <Ionicons name="chevron-back" size={18} color={safePage === 1 ? '#bbb' : '#007AFF'} />
          <Text style={[styles.pageButtonText, safePage === 1 && styles.pageButtonTextDisabled]}>Prev</Text>
        </TouchableOpacity>

        <Text style={styles.pageIndicator}>Page {safePage} of {totalPages}</Text>

        <TouchableOpacity
          style={[styles.pageButton, safePage === totalPages && styles.pageButtonDisabled]}
          onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          disabled={safePage === totalPages}
        >
          <Text style={[styles.pageButtonText, safePage === totalPages && styles.pageButtonTextDisabled]}>Next</Text>
          <Ionicons name="chevron-forward" size={18} color={safePage === totalPages ? '#bbb' : '#007AFF'} />
        </TouchableOpacity>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color="#007AFF" />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{partnerName}'s Leads</Text>
            <Text style={styles.headerSubtitle}>{filteredLeads.length} leads</Text>
          </View>
        </View>
      </View>

      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search leads (name, phone, email)..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.filterButton} onPress={openStatusFilter}>
            <Ionicons name="filter" size={20} color="#007AFF" />
          </TouchableOpacity>
        </View>

        {statusFilter !== 'All' && (
          <View style={styles.filterTag}>
            <Text style={styles.filterTagText}>Status: {getStatusLabel(statusFilter)}</Text>
            <TouchableOpacity onPress={() => setStatusFilter('All')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color="#FF3B30" />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.selectBar}>
          <TouchableOpacity
            style={styles.selectAllBtn}
            onPress={toggleSelectAll}
            disabled={assignableIds.length === 0}
          >
            <Ionicons
              name={allSelected ? 'checkbox' : 'square-outline'}
              size={20}
              color={assignableIds.length === 0 ? '#ccc' : '#007AFF'}
            />
            <Text style={[styles.selectAllText, assignableIds.length === 0 && { color: '#ccc' }]}>
              Select all ({assignableIds.length})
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
    alignItems: 'center',
    padding: 20,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerText: {
    marginLeft: 10,
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  controls: {
    backgroundColor: '#fff',
    paddingHorizontal: 15,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#f2f2f2',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  filterButton: {
    width: 44,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 10,
    backgroundColor: '#F0F7FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  filterTagText: {
    fontSize: 13,
    color: '#007AFF',
    fontWeight: '600',
  },
  selectBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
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
  listContent: {
    padding: 15,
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
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 6,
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
  leadActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    paddingTop: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 12,
  },
  assignButton: {
    backgroundColor: '#007AFF',
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginLeft: 6,
  },
  actionTextWhite: {
    color: '#fff',
  },
  assignedText: {
    color: '#666',
  },
  leadId: {
    fontSize: 12,
    color: '#999',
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
});

export default CPLeadsScreen;
