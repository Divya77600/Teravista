import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, TextInput, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { db } from '../../../firebaseConfig';
import { collection, query, where, orderBy, onSnapshot, updateDoc, doc } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';

const PAGE_SIZE = 10;

const CPManagementScreen = ({ navigation }) => {
  const { userData } = useAuth();
  const { confirm } = useDialog();
  const [partners, setPartners] = useState([]);
  // Live lead counts keyed by channelPartnerId (CP uid). Computed from the
  // cpLeads collection so the card never shows a stale denormalized counter.
  const [leadCounts, setLeadCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all, pending, approved, rejected
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Reset to the first page whenever the filter or search changes.
  useEffect(() => {
    setCurrentPage(1);
  }, [filter, searchQuery]);

  useEffect(() => {
    const q = query(
      collection(db, 'channelPartners'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const rawPartners = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      // De-duplicate by uid: a self-healed CP may briefly have both a legacy
      // random-id doc and a canonical channelPartners/{uid} doc. Prefer canonical.
      const byUid = new Map();
      for (const p of rawPartners) {
        const key = p.uid || p.id;
        const existing = byUid.get(key);
        if (!existing || p.id === p.uid) byUid.set(key, p);
      }
      setPartners(Array.from(byUid.values()));
      setLoading(false);
    }, (error) => {
      console.error('Error fetching channel partners:', error);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  // Live count of actual cpLeads per channel partner. This is the source of
  // truth for the "Leads" stat — the stored totalLeadsSubmitted counter drifts
  // out of sync when leads are deleted, so we never rely on it for display.
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'cpLeads'),
      (snapshot) => {
        const counts = {};
        snapshot.docs.forEach((d) => {
          const cpId = d.data().channelPartnerId;
          if (cpId) counts[cpId] = (counts[cpId] || 0) + 1;
        });
        setLeadCounts(counts);
      },
      (error) => console.error('Error counting cpLeads:', error)
    );

    return unsubscribe;
  }, []);

  const handleApprove = async (partner) => {
    const ok = await confirm({
      title: 'Approve Channel Partner',
      message: `Are you sure you want to approve ${partner.name}?`,
      confirmText: 'Approve',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'channelPartners', partner.id), {
        status: 'approved',
        approvedBy: userData.uid,
        approvedAt: new Date()
      });
      Alert.alert('Success', 'Channel Partner approved successfully');
    } catch (error) {
      console.error('Error approving partner:', error);
      Alert.alert('Error', 'Failed to approve partner');
    }
  };

  const handleReject = async (partner) => {
    const ok = await confirm({
      title: 'Reject Channel Partner',
      message: `Are you sure you want to reject ${partner.name}?`,
      confirmText: 'Reject',
      destructive: true,
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'channelPartners', partner.id), {
        status: 'rejected',
        approvedBy: userData.uid,
        approvedAt: new Date()
      });
      Alert.alert('Success', 'Channel Partner rejected');
    } catch (error) {
      console.error('Error rejecting partner:', error);
      Alert.alert('Error', 'Failed to reject partner');
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'approved': return '#34C759';
      case 'rejected': return '#FF3B30';
      case 'pending': return '#FF9500';
      default: return '#999';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'approved': return 'Approved';
      case 'rejected': return 'Rejected';
      case 'pending': return 'Pending';
      default: return status;
    }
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

  const filteredPartners = partners.filter(partner => {
    const matchesFilter = filter === 'all' || partner.status === filter;
    const matchesSearch = !searchQuery || 
      partner.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      partner.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      partner.company?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const totalPages = Math.max(1, Math.ceil(filteredPartners.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagePartners = filteredPartners.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const renderPagination = () => {
    if (filteredPartners.length <= PAGE_SIZE) return null;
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

  const renderPartnerItem = ({ item }) => (
    <View style={styles.partnerCard}>
      <View style={styles.partnerHeader}>
        <View style={styles.partnerInfo}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={24} color="#007AFF" />
          </View>
          <View style={styles.partnerDetails}>
            <Text style={styles.partnerName}>{item.name}</Text>
            <Text style={styles.partnerCompany}>{item.company}</Text>
            <Text style={styles.partnerEmail}>{item.email}</Text>
          </View>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) }]}>
          <Text style={styles.statusText}>{getStatusLabel(item.status)}</Text>
        </View>
      </View>

      <View style={styles.partnerStats}>
        <View style={styles.statItem}>
          <Ionicons name="call-outline" size={16} color="#666" />
          <Text style={styles.statText}>{item.phone}</Text>
        </View>
        {!!item.reraNumber && (
          <View style={styles.statItem}>
            <Ionicons name="document-text-outline" size={16} color="#666" />
            <Text style={styles.statText}>RERA: {item.reraNumber}</Text>
          </View>
        )}
        {!!item.panNumber && (
          <View style={styles.statItem}>
            <Ionicons name="card-outline" size={16} color="#666" />
            <Text style={styles.statText}>PAN: {item.panNumber}</Text>
          </View>
        )}
        <View style={styles.statItem}>
          <Ionicons name="calendar-outline" size={16} color="#666" />
          <Text style={styles.statText}>Joined: {formatDate(item.createdAt)}</Text>
        </View>
        <View style={styles.statItem}>
          <Ionicons name="people-outline" size={16} color="#007AFF" />
          <Text style={styles.statText}>Leads: {leadCounts[item.uid || item.id] || 0}</Text>
        </View>
        <View style={styles.statItem}>
          <Ionicons name="checkmark-circle-outline" size={16} color="#34C759" />
          <Text style={styles.statText}>Converted: {item.totalLeadsConverted || 0}</Text>
        </View>
      </View>

      {item.status === 'pending' && (
        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={[styles.actionButton, styles.approveButton]}
            onPress={() => handleApprove(item)}
          >
            <Ionicons name="checkmark" size={18} color="#fff" />
            <Text style={styles.actionButtonText}>Approve</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.rejectButton]}
            onPress={() => handleReject(item)}
          >
            <Ionicons name="close" size={18} color="#fff" />
            <Text style={styles.actionButtonText}>Reject</Text>
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity
        style={styles.viewLeadsButton}
        onPress={() => navigation.navigate('CPLeads', { partnerId: item.id, partnerName: item.name })}
      >
        <Ionicons name="list-outline" size={18} color="#007AFF" />
        <Text style={styles.viewLeadsText}>View Leads</Text>
      </TouchableOpacity>
    </View>
  );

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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={26} color="#007AFF" />
        </TouchableOpacity>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Channel Partners</Text>
          <Text style={styles.headerSubtitle}>{partners.length} partners</Text>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search partners..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>

      <View style={styles.filterContainer}>
        <TouchableOpacity
          style={[styles.filterButton, filter === 'all' && styles.activeFilter]}
          onPress={() => setFilter('all')}
        >
          <Text style={[styles.filterText, filter === 'all' && styles.activeFilterText]}>All</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterButton, filter === 'pending' && styles.activeFilter]}
          onPress={() => setFilter('pending')}
        >
          <Text style={[styles.filterText, filter === 'pending' && styles.activeFilterText]}>Pending</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterButton, filter === 'approved' && styles.activeFilter]}
          onPress={() => setFilter('approved')}
        >
          <Text style={[styles.filterText, filter === 'approved' && styles.activeFilterText]}>Approved</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterButton, filter === 'rejected' && styles.activeFilter]}
          onPress={() => setFilter('rejected')}
        >
          <Text style={[styles.filterText, filter === 'rejected' && styles.activeFilterText]}>Rejected</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={pagePartners}
        renderItem={renderPartnerItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListFooterComponent={renderPagination}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="people-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No channel partners found</Text>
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
  backButton: {
    marginRight: 8,
  },
  headerLeft: {
    flex: 1,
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
  searchContainer: {
    padding: 15,
    backgroundColor: '#fff',
  },
  searchInput: {
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 16,
  },
  filterContainer: {
    flexDirection: 'row',
    padding: 15,
    backgroundColor: '#fff',
    gap: 10,
  },
  filterButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
  },
  activeFilter: {
    backgroundColor: '#007AFF',
  },
  filterText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  activeFilterText: {
    color: '#fff',
  },
  listContent: {
    padding: 15,
  },
  partnerCard: {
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
  partnerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  partnerInfo: {
    flexDirection: 'row',
    flex: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  partnerDetails: {
    flex: 1,
  },
  partnerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  partnerCompany: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  partnerEmail: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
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
  partnerStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    marginBottom: 8,
  },
  statText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 6,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
  },
  approveButton: {
    backgroundColor: '#34C759',
  },
  rejectButton: {
    backgroundColor: '#FF3B30',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  viewLeadsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#007AFF',
    borderRadius: 8,
  },
  viewLeadsText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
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

export default CPManagementScreen;
