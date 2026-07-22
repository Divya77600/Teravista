import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getLeadStatistics, exportLeadsData } from '../../services/firestoreService';
import { LEAD_STATUS } from '../../constants/constants';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const ReportsScreen = () => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const statsData = await getLeadStatistics();
      setStats(statsData);
    } catch (error) {
      console.error('Error loading stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    try {
      const csvData = await exportLeadsData();
      
      // Create a temporary file
      const fileUri = FileSystem.documentDirectory + 'leads_export.csv';
      await FileSystem.writeAsStringAsync(fileUri, csvData);
      
      // Share the file
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri);
      } else {
        Alert.alert('Info', 'Sharing is not available on this device');
      }
    } catch (error) {
      console.error('Error exporting data:', error);
      Alert.alert('Error', 'Failed to export data');
    } finally {
      setExporting(false);
    }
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

  const totalConversionRate = stats.total > 0 
    ? ((stats.won / stats.total) * 100).toFixed(1)
    : 0;

  return (
    <ScrollView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Reports & Analytics</Text>
        <TouchableOpacity
          style={styles.exportButton}
          onPress={handleExportData}
          disabled={exporting}
        >
          {exporting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <>
              <Ionicons name="download" size={20} color="#fff" />
              <Text style={styles.exportButtonText}>Export</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.statsGrid}>
        <StatCard icon="people" title="Total Leads" value={stats.total} color="#007AFF" />
        <StatCard icon="trending-up" title="Conversion Rate" value={`${totalConversionRate}%`} color="#34C759" />
        <StatCard icon="checkmark-circle" title="Won" value={stats.won} color="#34C759" />
        <StatCard icon="close-circle" title="Lost" value={stats.lost} color="#FF3B30" />
        <StatCard icon="person" title="Assigned" value={stats.assigned} color="#FF9500" />
        <StatCard icon="person-remove" title="Unassigned" value={stats.unassigned} color="#FF3B30" />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lead Status Distribution</Text>
        
        <View style={styles.chartContainer}>
          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#007AFF' }]} />
              <Text style={styles.chartLabelText}>New</Text>
            </View>
            <Text style={styles.chartValue}>{stats.new}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.new / stats.total) * 100 : 0}%`, backgroundColor: '#007AFF' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#FF3B30' }]} />
              <Text style={styles.chartLabelText}>Hot</Text>
            </View>
            <Text style={styles.chartValue}>{stats.hot}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.hot / stats.total) * 100 : 0}%`, backgroundColor: '#FF3B30' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#FF9500' }]} />
              <Text style={styles.chartLabelText}>Warm</Text>
            </View>
            <Text style={styles.chartValue}>{stats.warm}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.warm / stats.total) * 100 : 0}%`, backgroundColor: '#FF9500' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#5AC8FA' }]} />
              <Text style={styles.chartLabelText}>Cold</Text>
            </View>
            <Text style={styles.chartValue}>{stats.cold}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.cold / stats.total) * 100 : 0}%`, backgroundColor: '#5AC8FA' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#5856D6' }]} />
              <Text style={styles.chartLabelText}>RNR</Text>
            </View>
            <Text style={styles.chartValue}>{stats.rnr}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.rnr / stats.total) * 100 : 0}%`, backgroundColor: '#5856D6' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#FF2D55' }]} />
              <Text style={styles.chartLabelText}>Site Visit</Text>
            </View>
            <Text style={styles.chartValue}>{stats.siteVisit}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.siteVisit / stats.total) * 100 : 0}%`, backgroundColor: '#FF2D55' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#34C759' }]} />
              <Text style={styles.chartLabelText}>Won</Text>
            </View>
            <Text style={styles.chartValue}>{stats.won}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.won / stats.total) * 100 : 0}%`, backgroundColor: '#34C759' }]} />
            </View>
          </View>

          <View style={styles.chartRow}>
            <View style={styles.chartLabel}>
              <View style={[styles.chartDot, { backgroundColor: '#FF3B30' }]} />
              <Text style={styles.chartLabelText}>Lost</Text>
            </View>
            <Text style={styles.chartValue}>{stats.lost}</Text>
            <View style={styles.chartBar}>
              <View style={[styles.chartBarFill, { width: `${stats.total > 0 ? (stats.lost / stats.total) * 100 : 0}%`, backgroundColor: '#FF3B30' }]} />
            </View>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Key Metrics</Text>
        
        <View style={styles.metricCard}>
          <View style={styles.metricHeader}>
            <Ionicons name="funnel" size={24} color="#007AFF" />
            <Text style={styles.metricTitle}>Lead Funnel</Text>
          </View>
          <View style={styles.metricContent}>
            <Text style={styles.metricText}>
              {stats.new} → {stats.hot} → {stats.warm} → {stats.siteVisit} → {stats.won}
            </Text>
            <Text style={styles.metricSubtext}>
              New → Hot → Warm → Site Visit → Won
            </Text>
          </View>
        </View>

        <View style={styles.metricCard}>
          <View style={styles.metricHeader}>
            <Ionicons name="pie-chart" size={24} color="#34C759" />
            <Text style={styles.metricTitle}>Win Rate</Text>
          </View>
          <View style={styles.metricContent}>
            <Text style={styles.metricValue}>{totalConversionRate}%</Text>
            <Text style={styles.metricSubtext}>
              {stats.won} won out of {stats.total} total leads
            </Text>
          </View>
        </View>

        <View style={styles.metricCard}>
          <View style={styles.metricHeader}>
            <Ionicons name="people" size={24} color="#FF9500" />
            <Text style={styles.metricTitle}>Assignment Rate</Text>
          </View>
          <View style={styles.metricContent}>
            <Text style={styles.metricValue}>
              {stats.total > 0 ? ((stats.assigned / stats.total) * 100).toFixed(1) : 0}%
            </Text>
            <Text style={styles.metricSubtext}>
              {stats.assigned} assigned out of {stats.total} total leads
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recommendations</Text>
        
        <View style={styles.recommendationCard}>
          <Ionicons name="lightbulb" size={20} color="#FF9500" />
          <Text style={styles.recommendationText}>
            {stats.unassigned > 0 
              ? `You have ${stats.unassigned} unassigned leads. Consider assigning them to executives.`
              : 'All leads are assigned. Great job!'}
          </Text>
        </View>

        <View style={styles.recommendationCard}>
          <Ionicons name="trending-up" size={20} color="#007AFF" />
          <Text style={styles.recommendationText}>
            {parseFloat(totalConversionRate) < 20 
              ? 'Conversion rate is below 20%. Focus on improving follow-up strategies.'
              : 'Conversion rate is healthy. Keep up the good work!'}
          </Text>
        </View>

        <View style={styles.recommendationCard}>
          <Ionicons name="checkmark-circle" size={20} color="#34C759" />
          <Text style={styles.recommendationText}>
            {stats.new > stats.hot
              ? 'Many leads are in "New" status. Encourage executives to make initial contacts.'
              : 'Lead progression looks balanced.'}
          </Text>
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
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  exportButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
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
  chartContainer: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 15,
  },
  chartRow: {
    marginBottom: 12,
  },
  chartLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  chartDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  chartLabelText: {
    fontSize: 14,
    color: '#333',
  },
  chartValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 6,
  },
  chartBar: {
    height: 8,
    backgroundColor: '#e0e0e0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  chartBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  metricCard: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 15,
    marginBottom: 12,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  metricTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginLeft: 10,
  },
  metricContent: {
    marginLeft: 34,
  },
  metricText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 4,
  },
  metricSubtext: {
    fontSize: 12,
    color: '#666',
  },
  recommendationCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  },
  recommendationText: {
    fontSize: 14,
    color: '#333',
    marginLeft: 10,
    flex: 1,
    lineHeight: 20,
  },
});

export default ReportsScreen;
