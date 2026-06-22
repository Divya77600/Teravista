import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getExecutivePerformance, getAllLeads } from '../../services/firestoreService';

const ExecutivePerformanceScreen = () => {
  const [executives, setExecutives] = useState([]);
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const execData = await getExecutivePerformance();
      const leadsData = await getAllLeads();
      setExecutives(execData);
      setLeads(leadsData);
    } catch (error) {
      console.error('Error loading performance data:', error);
    } finally {
      setLoading(false);
    }
  };

  const getExecutiveStats = (executiveId) => {
    const execLeads = leads.filter(lead => lead.assignedTo === executiveId);
    return {
      total: execLeads.length,
      won: execLeads.filter(l => l.status === 'Won').length,
      lost: execLeads.filter(l => l.status === 'Lost').length,
      conversionRate: execLeads.length > 0 
        ? ((execLeads.filter(l => l.status === 'Won').length / execLeads.length) * 100).toFixed(1)
        : 0
    };
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Executive Performance</Text>
        <Text style={styles.headerSubtitle}>Track team performance</Text>
      </View>

      {executives.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="people-outline" size={48} color="#ccc" />
          <Text style={styles.emptyText}>No executives registered yet</Text>
        </View>
      ) : (
        executives.map((executive) => {
          const stats = getExecutiveStats(executive.id);
          return (
            <View key={executive.id} style={styles.executiveCard}>
              <View style={styles.executiveHeader}>
                <View style={styles.executiveAvatar}>
                  <Ionicons name="person-circle" size={50} color="#007AFF" />
                </View>
                <View style={styles.executiveInfo}>
                  <Text style={styles.executiveName}>{executive.name}</Text>
                  <Text style={styles.executiveEmail}>{executive.email}</Text>
                  <Text style={styles.executivePhone}>{executive.phone || 'No phone'}</Text>
                </View>
              </View>

              <View style={styles.statsRow}>
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{stats.total}</Text>
                  <Text style={styles.statLabel}>Total Leads</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: '#34C759' }]}>{stats.won}</Text>
                  <Text style={styles.statLabel}>Won</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: '#FF3B30' }]}>{stats.lost}</Text>
                  <Text style={styles.statLabel}>Lost</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { color: '#007AFF' }]}>{stats.conversionRate}%</Text>
                  <Text style={styles.statLabel}>Conversion</Text>
                </View>
              </View>

              <View style={styles.performanceBar}>
                <View style={styles.performanceBarLabel}>
                  <Text style={styles.performanceBarLabelText}>Performance Score</Text>
                  <Text style={styles.performanceBarLabelValue}>{stats.conversionRate}%</Text>
                </View>
                <View style={styles.performanceProgressBar}>
                  <View 
                    style={[
                      styles.performanceProgressBarFill, 
                      { 
                        width: `${stats.conversionRate}%`,
                        backgroundColor: stats.conversionRate >= 50 ? '#34C759' : stats.conversionRate >= 30 ? '#FF9500' : '#FF3B30'
                      }
                    ]} 
                  />
                </View>
              </View>

              <View style={styles.detailsSection}>
                <Text style={styles.detailsTitle}>Details</Text>
                <View style={styles.detailRow}>
                  <Ionicons name="calendar" size={16} color="#666" />
                  <Text style={styles.detailText}>
                    Joined: {executive.createdAt?.toDate?.()?.toLocaleDateString() || 'N/A'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#666" />
                  <Text style={styles.detailText}>
                    Leads Closed: {executive.leadsClosed || 0}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Ionicons name="trophy" size={16} color="#666" />
                  <Text style={styles.detailText}>
                    Total Won: {executive.leadsWon || 0}
                  </Text>
                </View>
              </View>

              <View style={styles.ratingSection}>
                <Text style={styles.ratingTitle}>Rating</Text>
                <View style={styles.ratingBadge}>
                  <Text style={styles.ratingText}>
                    {stats.conversionRate >= 50 ? 'Excellent' : stats.conversionRate >= 30 ? 'Good' : 'Needs Improvement'}
                  </Text>
                </View>
              </View>
            </View>
          );
        })
      )}

      <View style={styles.summarySection}>
        <Text style={styles.summaryTitle}>Team Summary</Text>
        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Ionicons name="people" size={24} color="#007AFF" />
            <View style={styles.summaryInfo}>
              <Text style={styles.summaryValue}>{executives.length}</Text>
              <Text style={styles.summaryLabel}>Total Executives</Text>
            </View>
          </View>
          <View style={styles.summaryItem}>
            <Ionicons name="list" size={24} color="#FF9500" />
            <View style={styles.summaryInfo}>
              <Text style={styles.summaryValue}>{leads.length}</Text>
              <Text style={styles.summaryLabel}>Total Leads</Text>
            </View>
          </View>
          <View style={styles.summaryItem}>
            <Ionicons name="person" size={24} color="#34C759" />
            <View style={styles.summaryInfo}>
              <Text style={styles.summaryValue}>
                {executives.length > 0 ? (leads.length / executives.length).toFixed(1) : 0}
              </Text>
              <Text style={styles.summaryLabel}>Avg Leads/Exec</Text>
            </View>
          </View>
        </View>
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
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    marginTop: 10,
  },
  executiveCard: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  executiveHeader: {
    flexDirection: 'row',
    marginBottom: 20,
  },
  executiveAvatar: {
    marginRight: 15,
  },
  executiveInfo: {
    flex: 1,
  },
  executiveName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  executiveEmail: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  executivePhone: {
    fontSize: 12,
    color: '#999',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  performanceBar: {
    marginBottom: 20,
  },
  performanceBarLabel: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  performanceBarLabelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  performanceBarLabelValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  performanceProgressBar: {
    height: 10,
    backgroundColor: '#e0e0e0',
    borderRadius: 5,
    overflow: 'hidden',
  },
  performanceProgressBarFill: {
    height: '100%',
    borderRadius: 5,
  },
  detailsSection: {
    marginBottom: 20,
  },
  detailsTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  ratingSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ratingTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  ratingBadge: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#E3F2FD',
  },
  ratingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
  summarySection: {
    backgroundColor: '#fff',
    margin: 15,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
  },
  summaryCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  summaryItem: {
    alignItems: 'center',
  },
  summaryInfo: {
    marginTop: 8,
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#666',
  },
});

export default ExecutivePerformanceScreen;
