import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { getAssignedLeads } from '../../services/firestoreService';
import { LEAD_STATUS } from '../../constants/constants';

const MyPerformanceScreen = () => {
  const { userData } = useAuth();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    loadPerformanceData();
  }, []);

  const loadPerformanceData = async () => {
    try {
      const leadsData = await getAssignedLeads(userData?.uid);
      setLeads(leadsData);
      
      const performanceStats = {
        total: leadsData.length,
        new: leadsData.filter(l => l.status === LEAD_STATUS.NEW).length,
        hot: leadsData.filter(l => l.status === LEAD_STATUS.HOT).length,
        cold: leadsData.filter(l => l.status === LEAD_STATUS.COLD).length,
        warm: leadsData.filter(l => l.status === LEAD_STATUS.WARM).length,
        siteVisit: leadsData.filter(l => l.status === LEAD_STATUS.SITE_VISIT).length,
        rnr: leadsData.filter(l => l.status === LEAD_STATUS.RNR).length,
        won: leadsData.filter(l => l.status === LEAD_STATUS.WON).length,
        lost: leadsData.filter(l => l.status === LEAD_STATUS.LOST).length,
        conversionRate: leadsData.length > 0 
          ? ((leadsData.filter(l => l.status === LEAD_STATUS.WON).length / leadsData.length) * 100).toFixed(1)
          : 0
      };
      
      setStats(performanceStats);
    } catch (error) {
      console.error('Error loading performance data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  const StatCard = ({ icon, title, value, subtitle, color }) => (
    <View style={styles.statCard}>
      <View style={[styles.iconContainer, { backgroundColor: color }]}>
        <Ionicons name={icon} size={28} color="#fff" />
      </View>
      <View style={styles.statInfo}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statTitle}>{title}</Text>
        {subtitle && <Text style={styles.statSubtitle}>{subtitle}</Text>}
      </View>
    </View>
  );

  return (
    <ScrollView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Performance</Text>
        <Text style={styles.headerSubtitle}>{userData?.name || 'Executive'}</Text>
      </View>

      <View style={styles.statsGrid}>
        <StatCard 
          icon="people" 
          title="Total Leads" 
          value={stats?.total || 0} 
          color="#007AFF" 
        />
        <StatCard 
          icon="trending-up" 
          title="Conversion Rate" 
          value={`${stats?.conversionRate || 0}%`} 
          color="#34C759" 
        />
        <StatCard 
          icon="checkmark-circle" 
          title="Won Deals" 
          value={stats?.won || 0} 
          subtitle={`${stats?.total > 0 ? ((stats.won / stats.total) * 100).toFixed(1) : 0}% of total`}
          color="#34C759" 
        />
        <StatCard 
          icon="close-circle" 
          title="Lost Deals" 
          value={stats?.lost || 0} 
          subtitle={`${stats?.total > 0 ? ((stats.lost / stats.total) * 100).toFixed(1) : 0}% of total`}
          color="#FF3B30" 
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lead Status Breakdown</Text>
        
        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>New</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.new || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View 
              style={[
                styles.progressBarFill, 
                { width: `${stats?.total > 0 ? (stats.new / stats.total) * 100 : 0}%`, backgroundColor: '#007AFF' }
              ]} 
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Hot</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.hot || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${stats?.total > 0 ? (stats.hot / stats.total) * 100 : 0}%`, backgroundColor: '#FF3B30' }
              ]}
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Warm</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.warm || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${stats?.total > 0 ? (stats.warm / stats.total) * 100 : 0}%`, backgroundColor: '#FF9500' }
              ]}
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Cold</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.cold || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${stats?.total > 0 ? (stats.cold / stats.total) * 100 : 0}%`, backgroundColor: '#5AC8FA' }
              ]}
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>RNR</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.rnr || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${stats?.total > 0 ? (stats.rnr / stats.total) * 100 : 0}%`, backgroundColor: '#5856D6' }
              ]}
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Site Visit</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.siteVisit || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${stats?.total > 0 ? (stats.siteVisit / stats.total) * 100 : 0}%`, backgroundColor: '#FF2D55' }
              ]}
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Won</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.won || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View 
              style={[
                styles.progressBarFill, 
                { width: `${stats?.total > 0 ? (stats.won / stats.total) * 100 : 0}%`, backgroundColor: '#34C759' }
              ]} 
            />
          </View>
        </View>

        <View style={styles.progressBarContainer}>
          <View style={styles.progressBarLabel}>
            <Text style={styles.progressBarLabelText}>Lost</Text>
            <Text style={styles.progressBarLabelValue}>{stats?.lost || 0}</Text>
          </View>
          <View style={styles.progressBar}>
            <View 
              style={[
                styles.progressBarFill, 
                { width: `${stats?.total > 0 ? (stats.lost / stats.total) * 100 : 0}%`, backgroundColor: '#FF3B30' }
              ]} 
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Performance Tips</Text>
        <View style={styles.tipCard}>
          <Ionicons name="bulb" size={24} color="#FF9500" />
          <View style={styles.tipContent}>
            <Text style={styles.tipTitle}>Focus on Follow-ups</Text>
            <Text style={styles.tipText}>
              Regular follow-ups can increase conversion rates by up to 40%
            </Text>
          </View>
        </View>
        <View style={styles.tipCard}>
          <Ionicons name="speedometer" size={24} color="#007AFF" />
          <View style={styles.tipContent}>
            <Text style={styles.tipTitle}>Response Time</Text>
            <Text style={styles.tipText}>
              Responding to new leads within 5 minutes increases chances of conversion
            </Text>
          </View>
        </View>
        <View style={styles.tipCard}>
          <Ionicons name="chatbubbles" size={24} color="#34C759" />
          <View style={styles.tipContent}>
            <Text style={styles.tipTitle}>Personalized Communication</Text>
            <Text style={styles.tipText}>
              Tailor your communication based on customer preferences and villa type interest
            </Text>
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
  statSubtitle: {
    fontSize: 10,
    color: '#999',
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
  progressBarContainer: {
    marginBottom: 15,
  },
  progressBarLabel: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  progressBarLabelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  progressBarLabelValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  tipCard: {
    flexDirection: 'row',
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  tipContent: {
    marginLeft: 12,
    flex: 1,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  tipText: {
    fontSize: 12,
    color: '#666',
    lineHeight: 16,
  },
});

export default MyPerformanceScreen;
