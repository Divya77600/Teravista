import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { useFocusEffect } from '@react-navigation/native';
import { getLeadStatistics, getAllUsers, runLeadIndexBackfillOnce } from '../../services/firestoreService';
import { LEAD_STATUS } from '../../constants/constants';

const EXEC_FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'all', label: 'All' },
];

// Start (local) of the selected activity window. Returns null for 'all'.
const getWindowStartMs = (filter) => {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (filter === 'today') return midnight.getTime();
  if (filter === 'week') {
    const day = midnight.getDay(); // 0=Sun..6=Sat
    const sinceMonday = day === 0 ? 6 : day - 1;
    return new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - sinceMonday).getTime();
  }
  if (filter === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return null; // 'all'
};

// Count activity timestamps at or after the window start.
const countInWindow = (events, startMs) => {
  if (!events || !events.length) return 0;
  if (startMs == null) return events.length;
  return events.reduce((n, ts) => (new Date(ts).getTime() >= startMs ? n + 1 : n), 0);
};

const AdminDashboard = ({ navigation }) => {
  const { logout, userData } = useAuth();
  const { confirm, select } = useDialog();
  const [stats, setStats] = useState(null);
  const [executives, setExecutives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [execFilter, setExecFilter] = useState('all');

  // One-time: populate the dedup index (leadIndex) from existing leads + CP leads
  // so pre-existing leads are caught by the duplicate check. Guarded so it only
  // runs once. Fire-and-forget.
  useEffect(() => {
    runLeadIndexBackfillOnce();
  }, []);

  const loadData = async () => {
    try {
      const leadStats = await getLeadStatistics();
      const windowStartMs = getWindowStartMs(execFilter);
      const users = await getAllUsers(windowStartMs);
      setStats(leadStats);
      setExecutives(users);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Leads are imported from the (private) Google Sheet server-side by the
  // Apps Script (google-apps-script/SheetToFirestore.gs) and land in Firestore;
  // the dashboard just reads them. No client-side sheet fetching here.
  useFocusEffect(
    React.useCallback(() => {
      loadData();
    }, [execFilter])
  );

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Logout',
      message: 'Are you sure you want to logout?',
      confirmText: 'Logout',
      destructive: true,
    });
    if (!ok) return;
    try {
      await logout();
      // On web, reload to guarantee a clean state.
      if (Platform.OS === 'web') {
        window.location.reload();
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to logout');
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  const StatCard = ({ icon, title, value, color, onPress }) => (
    <TouchableOpacity style={styles.statCard} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.iconContainer, { backgroundColor: color }]}>
        <Ionicons name={icon} size={24} color="#fff" />
      </View>
      <View style={styles.statInfo}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statTitle}>{title}</Text>
      </View>
    </TouchableOpacity>
  );

  const windowStartMs = getWindowStartMs(execFilter);
  const execFilterLabel = EXEC_FILTERS.find((f) => f.key === execFilter)?.label || 'All';

  const openExecFilter = async () => {
    const choice = await select({
      title: 'Filter activity',
      options: EXEC_FILTERS.map((f) => ({ label: f.label, value: f.key })),
      value: execFilter,
    });
    if (choice != null) setExecFilter(choice);
  };

  return (
    <ScrollView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Admin Dashboard</Text>
          <Text style={styles.headerSubtitle}>Tera Vista CRM</Text>
          <Text style={styles.roleText}>Role: {userData?.role || 'Unknown'}</Text>
        </View>
        <TouchableOpacity style={styles.profileIcon} onPress={handleLogout}>
          <Ionicons name="person-circle" size={40} color="#007AFF" />
        </TouchableOpacity>
      </View>

      <View style={styles.statsGrid}>
        <StatCard
          icon="people"
          title="Total Leads"
          value={stats?.total || 0}
          color="#007AFF"
          onPress={() => navigation.navigate('Leads')}
        />
        <StatCard
          icon="person-add"
          title="New Leads"
          value={stats?.new || 0}
          color="#34C759"
          onPress={() => navigation.navigate('ExecutiveLeads', { presetStatus: LEAD_STATUS.NEW, filterTitle: 'New Leads' })}
        />
        <StatCard
          icon="checkmark-circle"
          title="Won"
          value={stats?.won || 0}
          color="#34C759"
          onPress={() => navigation.navigate('ExecutiveLeads', { presetStatus: LEAD_STATUS.WON, filterTitle: 'Won Leads' })}
        />
        <StatCard
          icon="close-circle"
          title="Lost"
          value={stats?.lost || 0}
          color="#FF3B30"
          onPress={() => navigation.navigate('ExecutiveLeads', { presetStatus: LEAD_STATUS.LOST, filterTitle: 'Lost Leads' })}
        />
        <StatCard
          icon="person"
          title="Assigned"
          value={stats?.assigned || 0}
          color="#FF9500"
          onPress={() => navigation.navigate('ExecutiveLeads', { assignmentFilter: 'assigned', filterTitle: 'Assigned Leads' })}
        />
        <StatCard
          icon="person-remove"
          title="Unassigned"
          value={stats?.unassigned || 0}
          color="#FF3B30"
          onPress={() => navigation.navigate('ExecutiveLeads', { assignmentFilter: 'unassigned', filterTitle: 'Unassigned Leads' })}
        />
        <StatCard
          icon="flame"
          title="Hot"
          value={stats?.hot || 0}
          color="#FF3B30"
          onPress={() => navigation.navigate('ExecutiveLeads', { presetStatus: LEAD_STATUS.HOT, filterTitle: 'Hot Leads' })}
        />
        <StatCard
          icon="location"
          title="Site Visit"
          value={stats?.siteVisit || 0}
          color="#FF2D55"
          onPress={() => navigation.navigate('ExecutiveLeads', { presetStatus: LEAD_STATUS.SITE_VISIT, filterTitle: 'Site Visit Leads' })}
        />
      </View>

      <View style={styles.quickActions}>
        <View style={styles.quickActionsRow}>
          <TouchableOpacity
            style={styles.quickActionButton}
            onPress={() => navigation.navigate('AddEditLead')}
          >
            <Ionicons name="add-circle" size={24} color="#007AFF" />
            <Text style={styles.quickActionText}>Create Lead</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickActionButton}
            onPress={() => navigation.navigate('Leads')}
          >
            <Ionicons name="list" size={24} color="#007AFF" />
            <Text style={styles.quickActionText}>Manage Leads</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.quickActionsRow, { marginTop: 10 }]}>
          <TouchableOpacity
            style={styles.quickActionButton}
            onPress={() => navigation.navigate('CPManagement')}
          >
            <Ionicons name="people-outline" size={24} color="#34C759" />
            <Text style={styles.quickActionText}>Channel Partners</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickActionButton}
            onPress={() => navigation.navigate('Attendance')}
          >
            <Ionicons name="calendar-outline" size={24} color="#FF9500" />
            <Text style={styles.quickActionText}>Attendance</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lead Status Overview</Text>
        <View style={styles.statusContainer}>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#007AFF' }]} />
            <Text style={styles.statusText}>New: {stats?.new || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF3B30' }]} />
            <Text style={styles.statusText}>Hot: {stats?.hot || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF9500' }]} />
            <Text style={styles.statusText}>Warm: {stats?.warm || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#5AC8FA' }]} />
            <Text style={styles.statusText}>Cold: {stats?.cold || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#5856D6' }]} />
            <Text style={styles.statusText}>RNR: {stats?.rnr || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF2D55' }]} />
            <Text style={styles.statusText}>Site Visit: {stats?.siteVisit || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#34C759' }]} />
            <Text style={styles.statusText}>Won: {stats?.won || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF3B30' }]} />
            <Text style={styles.statusText}>Lost: {stats?.lost || 0}</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Active Executives</Text>
          <TouchableOpacity style={styles.filterDropdown} onPress={openExecFilter} activeOpacity={0.7}>
            <Text style={styles.filterDropdownText}>{execFilterLabel}</Text>
            <Ionicons name="chevron-down" size={16} color="#007AFF" />
          </TouchableOpacity>
        </View>

        {executives.length === 0 ? (
          <Text style={styles.noDataText}>No executives registered yet</Text>
        ) : (
          executives.map((executive) => (
            <TouchableOpacity
              key={executive.id}
              style={styles.executiveCard}
              onPress={() => navigation.navigate('ExecutiveLeads', { executiveId: executive.uid, executiveName: executive.name, execFilter })}
              activeOpacity={0.7}
            >
              <View style={styles.executiveHeader}>
                <View style={styles.executiveInfo}>
                  <View style={styles.avatar}>
                    <Ionicons name="person" size={22} color="#007AFF" />
                  </View>
                  <View style={styles.executiveDetails}>
                    <Text style={styles.executiveName}>{executive.name}</Text>
                    <Text style={styles.executiveEmail} numberOfLines={1}>{executive.email}</Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#bbb" />
              </View>
              <View style={styles.executiveStatsRow}>
                <View style={[styles.statPill, { backgroundColor: '#FFF3E0' }]}>
                  <Ionicons name="briefcase-outline" size={14} color="#FF9500" />
                  <Text style={[styles.statPillText, { color: '#FF9500' }]}>
                    Assigned: {executive.totalLeadsAssigned || 0}
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: '#E8F8EE' }]}>
                  <Ionicons name="checkmark-done-outline" size={14} color="#34C759" />
                  <Text style={[styles.statPillText, { color: '#34C759' }]}>
                    Won: {executive.leadsWon || 0}
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: '#EDE7F6' }]}>
                  <Ionicons name="call-outline" size={14} color="#5856D6" />
                  <Text style={[styles.statPillText, { color: '#5856D6' }]}>
                    Calls: {countInWindow(executive.callEvents, windowStartMs)}
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: '#FDE9EF' }]}>
                  <Ionicons name="location-outline" size={14} color="#FF2D55" />
                  <Text style={[styles.statPillText, { color: '#FF2D55' }]}>
                    Site Visits: {executive.siteVisits || 0}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>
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
    marginTop: 5,
  },
  roleText: {
    fontSize: 12,
    color: '#007AFF',
    marginTop: 2,
    fontWeight: '600',
  },
  profileIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 15,
    justifyContent: 'space-between',
  },
  quickActions: {
    padding: 15,
    backgroundColor: '#fff',
    margin: 15,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  quickActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 8,
    marginHorizontal: 5,
  },
  quickActionButtonFull: {
    marginHorizontal: 5,
    marginTop: 10,
  },
  quickActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginLeft: 8,
  },
  statCard: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  iconContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  statInfo: {
    flex: 1,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  statTitle: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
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
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
  },
  statusContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '50%',
    marginBottom: 10,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 14,
    color: '#333',
  },
  executiveCard: {
    backgroundColor: '#fafafa',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#eee',
  },
  executiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  executiveInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  executiveDetails: {
    marginLeft: 12,
    flex: 1,
  },
  executiveName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  executiveEmail: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  filterDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF3FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
  },
  filterDropdownText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#007AFF',
    marginRight: 4,
  },
  executiveStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 12,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 6,
  },
  statPillText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  noDataText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    padding: 20,
  },
});

export default AdminDashboard;
