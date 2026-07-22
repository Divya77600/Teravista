import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { subscribeToAssignedLeads } from '../../services/firestoreService';
import { recordCheckIn, recordCheckOut, getTodayAttendance } from '../../services/attendanceService';
import { LEAD_STATUS, OFFICE_LOCATION, getLeadStatusColor } from '../../constants/constants';

const ExecutiveDashboard = ({ navigation }) => {
  const { userData, logout } = useAuth();
  const { confirm } = useDialog();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkedIn, setCheckedIn] = useState(false);
  const [attnLoading, setAttnLoading] = useState(false);

  // Live subscription so dashboard counts update the moment a lead is assigned.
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

  // Attendance: load today's state so the button shows the correct label.
  useEffect(() => {
    if (!userData?.uid) return;
    getTodayAttendance(userData.uid).then((a) => setCheckedIn(a.checkedIn));
  }, [userData?.uid]);

  // Manual check-in / check-out. The in/out time is recorded only when the
  // executive is within OFFICE_LOCATION.radiusM of the office; otherwise the
  // action is rejected and the button label does not change.
  const handleAttendance = async () => {
    if (!userData?.uid || attnLoading) return;
    setAttnLoading(true);
    try {
      const res = checkedIn
        ? await recordCheckOut({ uid: userData.uid, name: userData.name })
        : await recordCheckIn({ uid: userData.uid, name: userData.name });

      switch (res.status) {
        case 'checked-in':
          setCheckedIn(true);
          Alert.alert('Checked In', 'Your check-in time has been recorded.');
          break;
        case 'checked-out':
          setCheckedIn(false);
          Alert.alert('Checked Out', 'Your check-out time has been recorded.');
          break;
        case 'out-of-range': {
          const away = res.distance ? `~${(res.distance / 1000).toFixed(1)} km` : 'too far';
          Alert.alert(
            'Out of range',
            `You are ${away} from the office. ${checkedIn ? 'Check-out' : 'Check-in'} is only allowed within ${OFFICE_LOCATION.radiusM / 1000} km.`
          );
          break;
        }
        case 'no-permission':
          Alert.alert('Location needed', 'Please enable location permission to record attendance.');
          break;
        default:
          Alert.alert('Error', 'Could not record attendance. Please try again.');
      }
    } finally {
      setAttnLoading(false);
    }
  };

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

  const stats = {
    total: leads.length,
    new: leads.filter(l => l.status === LEAD_STATUS.NEW).length,
    hot: leads.filter(l => l.status === LEAD_STATUS.HOT).length,
    cold: leads.filter(l => l.status === LEAD_STATUS.COLD).length,
    warm: leads.filter(l => l.status === LEAD_STATUS.WARM).length,
    siteVisit: leads.filter(l => l.status === LEAD_STATUS.SITE_VISIT).length,
    rnr: leads.filter(l => l.status === LEAD_STATUS.RNR).length,
    won: leads.filter(l => l.status === LEAD_STATUS.WON).length,
    lost: leads.filter(l => l.status === LEAD_STATUS.LOST).length,
  };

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

  const isToday = (value) => {
    if (!value) return false;
    const d = new Date(value);
    if (isNaN(d.getTime())) return false;
    return d.toDateString() === new Date().toDateString();
  };
  const todaysFollowUpCount = leads.filter((l) => isToday(l.nextFollowUp)).length;

  const recentLeads = leads.slice(0, 5);

  return (
    <ScrollView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.greetingBlock}>
          <Text style={styles.welcomeText}>Welcome back,</Text>
          <Text style={styles.userName}>{userData?.name || 'Executive'}</Text>
          <Text style={styles.roleText}>Role: {userData?.role || 'Unknown'}</Text>
        </View>
        <View style={styles.headerIcons}>
          <TouchableOpacity
            style={[styles.attnButton, checkedIn ? styles.attnButtonOut : styles.attnButtonIn]}
            onPress={handleAttendance}
            disabled={attnLoading}
            activeOpacity={0.8}
          >
            {attnLoading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons
                  name={checkedIn ? 'log-out-outline' : 'log-in-outline'}
                  size={16}
                  color="#fff"
                />
                <Text style={styles.attnButtonText}>{checkedIn ? 'Check Out' : 'Check In'}</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.bellIcon}
            onPress={() => navigation.navigate('My Leads')}
          >
            <Ionicons name="notifications-outline" size={26} color="#007AFF" />
            {todaysFollowUpCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{todaysFollowUpCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerIcon} onPress={handleLogout}>
            <Ionicons name="person-circle" size={40} color="#007AFF" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.statsGrid}>
        <StatCard
          icon="people"
          title="Total Leads"
          value={stats.total}
          color="#007AFF"
          onPress={() => navigation.navigate('My Leads')}
        />
        <StatCard
          icon="person-add"
          title="New"
          value={stats.new}
          color="#34C759"
          onPress={() => navigation.navigate('FilteredLeads', { presetStatus: LEAD_STATUS.NEW, filterTitle: 'New Leads' })}
        />
        <StatCard
          icon="checkmark-circle"
          title="Won"
          value={stats.won}
          color="#34C759"
          onPress={() => navigation.navigate('FilteredLeads', { presetStatus: LEAD_STATUS.WON, filterTitle: 'Won Leads' })}
        />
        <StatCard
          icon="close-circle"
          title="Lost"
          value={stats.lost}
          color="#FF3B30"
          onPress={() => navigation.navigate('FilteredLeads', { presetStatus: LEAD_STATUS.LOST, filterTitle: 'Lost Leads' })}
        />
        <StatCard
          icon="flame"
          title="Hot"
          value={stats.hot}
          color="#FF3B30"
          onPress={() => navigation.navigate('FilteredLeads', { presetStatus: LEAD_STATUS.HOT, filterTitle: 'Hot Leads' })}
        />
        <StatCard
          icon="location"
          title="Site Visit"
          value={stats.siteVisit}
          color="#FF2D55"
          onPress={() => navigation.navigate('FilteredLeads', { presetStatus: LEAD_STATUS.SITE_VISIT, filterTitle: 'Site Visit Leads' })}
        />
      </View>

      <TouchableOpacity
        style={styles.followUpBanner}
        activeOpacity={0.8}
        onPress={() =>
          navigation.navigate('FilteredLeads', { followUpToday: true, filterTitle: "Today's Follow-ups" })
        }
      >
        <View style={styles.followUpIcon}>
          <Ionicons name="calendar" size={24} color="#fff" />
        </View>
        <View style={styles.followUpInfo}>
          <Text style={styles.followUpCount}>{todaysFollowUpCount}</Text>
          <Text style={styles.followUpLabel}>
            {todaysFollowUpCount === 1 ? "Follow-up due today" : "Follow-ups due today"}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#fff" />
      </TouchableOpacity>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Leads</Text>
          <TouchableOpacity onPress={() => navigation.navigate('My Leads')}>
            <Text style={styles.seeAllText}>See All</Text>
          </TouchableOpacity>
        </View>

        {recentLeads.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="document-text-outline" size={48} color="#ccc" />
            <Text style={styles.emptyText}>No leads assigned yet</Text>
          </View>
        ) : (
          recentLeads.map((lead) => (
            <TouchableOpacity
              key={lead.id}
              style={styles.leadCard}
              onPress={() => navigation.navigate('LeadDetail', { leadId: lead.id, leadData: lead })}
            >
              <View style={styles.leadHeader}>
                <View style={styles.leadInfo}>
                  <Text style={styles.leadName}>{lead.name}</Text>
                  <Text style={styles.leadContact}>{lead.phone}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: getStatusColor(lead.status) }]}>
                  <Text style={styles.statusText}>{lead.status}</Text>
                </View>
              </View>
              <View style={styles.leadDetails}>
                <Text style={styles.leadDetail}>{lead.villaType || 'Not specified'}</Text>
                <Text style={styles.leadDetail}>{lead.budget || 'Not specified'}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const getStatusColor = getLeadStatusColor;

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
  greetingBlock: {
    flexShrink: 1,
    marginRight: 8,
  },
  welcomeText: {
    fontSize: 14,
    color: '#666',
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 4,
  },
  roleText: {
    fontSize: 12,
    color: '#007AFF',
    marginTop: 2,
    fontWeight: '600',
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  attnButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    minWidth: 96,
  },
  attnButtonIn: {
    backgroundColor: '#34C759',
  },
  attnButtonOut: {
    backgroundColor: '#FF3B30',
  },
  attnButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  bellIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FF3B30',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  headerIcon: {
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
  followUpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FF9500',
    marginHorizontal: 15,
    marginTop: 5,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  followUpIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  followUpInfo: {
    flex: 1,
  },
  followUpCount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  followUpLabel: {
    fontSize: 13,
    color: '#fff',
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
  },
  seeAllText: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '600',
  },
  leadCard: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  leadHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  leadInfo: {
    flex: 1,
  },
  leadName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  leadContact: {
    fontSize: 14,
    color: '#666',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#fff',
  },
  leadDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  leadDetail: {
    fontSize: 12,
    color: '#666',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  emptyText: {
    fontSize: 14,
    color: '#999',
    marginTop: 10,
  },
});

export default ExecutiveDashboard;
