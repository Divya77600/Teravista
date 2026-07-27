import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Platform, StatusBar, FlatList, Alert, Button } from 'react-native';
import { db } from '../../../firebaseConfig';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { formatVisitDateTime } from '../../constants/constants';

const PAGE_SIZE = 10;

const CPDashboardScreen = ({ navigation }) => {
  const { userData, logout } = useAuth();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [stats, setStats] = useState({
    total: 0,
    new: 0,
    contacted: 0,
    qualified: 0,
    converted: 0,
    lost: 0
  });

  useEffect(() => {
    if (!userData?.uid) return;

    const q = query(
      collection(db, 'cpLeads'),
      where('channelPartnerId', '==', userData.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      setLeads(leadsData);

      // Calculate stats
      const newStats = {
        total: leadsData.length,
        new: leadsData.filter(l => l.status === 'new').length,
        contacted: leadsData.filter(l => l.status === 'contacted').length,
        qualified: leadsData.filter(l => l.status === 'qualified').length,
        converted: leadsData.filter(l => l.status === 'converted').length,
        lost: leadsData.filter(l => l.status === 'lost').length
      };
      setStats(newStats);
      setLoading(false);
    }, (error) => {
      console.error('Error fetching leads:', error);
      setLoading(false);
    });

    return unsubscribe;
  }, [userData?.uid]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'new': return '#007AFF';
      case 'contacted': return '#FF9500';
      case 'qualified': return '#5856D6';
      case 'converted': return '#34C759';
      case 'lost': return '#FF3B30';
      default: return '#8E8E93';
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

  const formatDate = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = timestamp.toDate();
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  };

  const handleLogout = async () => {
    console.log('Logout button clicked');
    try {
      await logout();
      console.log('Logout successful');
      // On web, reload the page to ensure clean state
      if (Platform.OS === 'web') {
        window.location.reload();
      }
    } catch (error) {
      console.error('Logout error:', error);
      Alert.alert('Error', 'Logout failed');
    }
  };

  const renderLeadItem = ({ item }) => (
    <View style={styles.leadItem}>
      <View style={styles.leadHeader}>
        <Text style={styles.leadName}>{item.leadName}</Text>
      </View>
      <View style={styles.leadDetails}>
        <View style={styles.detailRow}>
          <Ionicons name="call-outline" size={16} color="#666" />
          <Text style={styles.detailText}>{item.leadPhone}</Text>
        </View>
        {!!item.leadEmail && (
          <View style={styles.detailRow}>
            <Ionicons name="mail-outline" size={16} color="#666" />
            <Text style={styles.detailText}>{item.leadEmail}</Text>
          </View>
        )}
        {!!item.projectInterest && (
          <View style={styles.detailRow}>
            <Ionicons name="home-outline" size={16} color="#666" />
            <Text style={styles.detailText}>{item.projectInterest}</Text>
          </View>
        )}
        <View style={styles.detailRow}>
          <Ionicons name="calendar-outline" size={16} color="#666" />
          <Text style={styles.detailText}>{formatDate(item.createdAt)}</Text>
        </View>
        {item.status === 'Site Visit' && !!(item.siteVisitAt || item.nextFollowUp) && (
          <View style={styles.detailRow}>
            <Ionicons name="location" size={16} color="#FF2D55" />
            <Text style={[styles.detailText, { color: '#FF2D55', fontWeight: '600' }]}>
              Site Visit: {item.siteVisitAt
                ? formatVisitDateTime(item.siteVisitAt)
                : new Date(item.nextFollowUp).toLocaleDateString()}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.leadId}>Lead ID: {item.id}</Text>
    </View>
  );

  const isWeb = Platform.OS === 'web';

  const totalPages = Math.max(1, Math.ceil(leads.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageLeads = leads.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const renderPagination = () => {
    if (leads.length <= PAGE_SIZE) return null;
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
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.content, isWeb && styles.webContent]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>Channel Partner Dashboard</Text>
              <Text style={styles.subtitle}>Welcome, {userData?.name}</Text>
              {userData?.status === 'pending' && (
                <View style={styles.pendingBadge}>
                  <Text style={styles.pendingText}>Account Pending Approval</Text>
                </View>
              )}
            </View>
            {Platform.OS === 'web' ? (
              <Button 
                title="Logout" 
                onPress={handleLogout}
                color="#007AFF"
              />
            ) : (
              <TouchableOpacity 
                style={styles.logoutButton}
                onPress={handleLogout}
                activeOpacity={0.8}
              >
                <Ionicons name="log-out-outline" size={24} color="#fff" />
                <Text style={styles.logoutText}>Logout</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Stats Cards */}
          <View style={styles.statsContainer}>
            <View style={styles.statCard}>
              <Text style={styles.statNumber}>{stats.total}</Text>
              <Text style={styles.statLabel}>Total Leads</Text>
            </View>
            <View style={[styles.statCard, styles.convertedCard]}>
              <Text style={[styles.statNumber, styles.whiteText]}>{stats.converted}</Text>
              <Text style={[styles.statLabel, styles.whiteText]}>Converted</Text>
            </View>
            <View style={[styles.statCard, styles.newCard]}>
              <Text style={[styles.statNumber, styles.whiteText]}>{stats.new}</Text>
              <Text style={[styles.statLabel, styles.whiteText]}>New</Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtons}>
            <TouchableOpacity 
              style={[styles.actionButton, userData?.status !== 'approved' && styles.disabledButton]}
              onPress={() => navigation.navigate('Submit Lead')}
              disabled={userData?.status !== 'approved'}
            >
              <Ionicons name="add-circle-outline" size={24} color="#fff" />
              <Text style={styles.actionButtonText}>Submit New Lead</Text>
            </TouchableOpacity>
          </View>

          {/* Leads List */}
          <View style={styles.leadsSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>My Leads</Text>
              <Text style={styles.leadCount}>{leads.length} leads</Text>
            </View>
            
            {leads.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="document-text-outline" size={48} color="#ccc" />
                <Text style={styles.emptyText}>No leads submitted yet</Text>
                <Text style={styles.emptySubtext}>Start by submitting your first lead</Text>
              </View>
            ) : (
              <FlatList
                data={pageLeads}
                renderItem={renderLeadItem}
                keyExtractor={(item) => item.id}
                scrollEnabled={false}
                contentContainerStyle={styles.leadsList}
                ListFooterComponent={renderPagination}
              />
            )}
          </View>
        </View>
      </ScrollView>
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
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    padding: 20,
  },
  webContent: {
    maxWidth: 800,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 25,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 5,
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  logoutText: {
    fontSize: 14,
    color: '#fff',
    marginLeft: 8,
    fontWeight: '600',
  },
  pendingBadge: {
    backgroundColor: '#FF9500',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  pendingText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 25,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 15,
    marginHorizontal: 5,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  convertedCard: {
    backgroundColor: '#34C759',
  },
  newCard: {
    backgroundColor: '#007AFF',
  },
  statNumber: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 5,
  },
  whiteText: {
    color: '#fff',
  },
  statLabel: {
    fontSize: 14,
    color: '#666',
  },
  actionButtons: {
    marginBottom: 25,
  },
  actionButton: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 15,
    borderRadius: 10,
  },
  disabledButton: {
    backgroundColor: '#ccc',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 10,
  },
  leadsSection: {
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  leadCount: {
    fontSize: 14,
    color: '#666',
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    backgroundColor: '#fff',
    borderRadius: 15,
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
    marginTop: 15,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    marginTop: 5,
  },
  leadsList: {
    paddingBottom: 20,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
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
  leadItem: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 10,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  leadHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  leadName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  leadDetails: {
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  detailText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  assignedText: {
    color: '#007AFF',
    fontWeight: '600',
  },
  leadId: {
    fontSize: 12,
    color: '#999',
    marginTop: 5,
  },
});

export default CPDashboardScreen;
