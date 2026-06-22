import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useFocusEffect } from '@react-navigation/native';
import { getLeadStatistics, getAllUsers } from '../../services/firestoreService';

const AdminDashboard = ({ navigation }) => {
  const { logout, userData } = useAuth();
  const [stats, setStats] = useState(null);
  const [executives, setExecutives] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const leadStats = await getLeadStatistics();
      const users = await getAllUsers();
      setStats(leadStats);
      setExecutives(users);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      loadData();
    }, [])
  );

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              await logout();
            } catch (error) {
              Alert.alert('Error', 'Failed to logout');
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  const StatCard = ({ icon, title, value, color }) => (
    <View style={styles.statCard}>
      <View style={[styles.iconContainer, { backgroundColor: color }]}>
        <Ionicons name={icon} size={24} color="#fff" />
      </View>
      <View style={styles.statInfo}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statTitle}>{title}</Text>
      </View>
    </View>
  );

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
        <StatCard icon="people" title="Total Leads" value={stats?.total || 0} color="#007AFF" />
        <StatCard icon="person-add" title="New Leads" value={stats?.new || 0} color="#34C759" />
        <StatCard icon="checkmark-circle" title="Won" value={stats?.won || 0} color="#34C759" />
        <StatCard icon="close-circle" title="Lost" value={stats?.lost || 0} color="#FF3B30" />
        <StatCard icon="person" title="Assigned" value={stats?.assigned || 0} color="#FF9500" />
        <StatCard icon="person-remove" title="Unassigned" value={stats?.unassigned || 0} color="#FF3B30" />
      </View>

      <View style={styles.quickActions}>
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

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lead Status Overview</Text>
        <View style={styles.statusContainer}>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#007AFF' }]} />
            <Text style={styles.statusText}>New: {stats?.new || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#5856D6' }]} />
            <Text style={styles.statusText}>Contacted: {stats?.contacted || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF9500' }]} />
            <Text style={styles.statusText}>Qualified: {stats?.qualified || 0}</Text>
          </View>
          <View style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: '#FF2D55' }]} />
            <Text style={styles.statusText}>Proposal: {stats?.proposal || 0}</Text>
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
        <Text style={styles.sectionTitle}>Active Executives</Text>
        {executives.length === 0 ? (
          <Text style={styles.noDataText}>No executives registered yet</Text>
        ) : (
          executives.map((executive) => (
            <TouchableOpacity 
              key={executive.id} 
              style={styles.executiveCard}
              onPress={() => navigation.navigate('Leads', { executiveId: executive.uid, executiveName: executive.name })}
              activeOpacity={0.7}
            >
              <View style={styles.executiveInfo}>
                <Ionicons name="person-circle" size={40} color="#007AFF" />
                <View style={styles.executiveDetails}>
                  <Text style={styles.executiveName}>{executive.name}</Text>
                  <Text style={styles.executiveEmail}>{executive.email}</Text>
                </View>
              </View>
              <View style={styles.executiveStats}>
                <Text style={styles.executiveStat}>Assigned: {executive.totalLeadsAssigned || 0}</Text>
                <Text style={styles.executiveStat}>Closed: {executive.leadsClosed || 0}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#999" style={styles.chevronIcon} />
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
    flexDirection: 'row',
    justifyContent: 'space-around',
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
  quickActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  executiveInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  executiveDetails: {
    marginLeft: 12,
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
  executiveStats: {
    alignItems: 'flex-end',
  },
  executiveStat: {
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
  chevronIcon: {
    marginLeft: 10,
  },
  noDataText: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    padding: 20,
  },
});

export default AdminDashboard;
