import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, TextInput, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDialog } from '../../context/DialogContext';
import { getAttendanceSince, localDateStr } from '../../services/attendanceService';

const FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
];

// Earliest date (YYYY-MM-DD) to include for the selected filter.
const filterStartDate = (key) => {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === 'today') return localDateStr(midnight);
  if (key === 'week') {
    const day = midnight.getDay(); // 0=Sun..6=Sat
    const sinceMonday = day === 0 ? 6 : day - 1;
    return localDateStr(new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() - sinceMonday));
  }
  return localDateStr(new Date(now.getFullYear(), now.getMonth(), 1)); // month
};

const fmtTime = (ts) => {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

const fmtDate = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};

const fmtDuration = (login, logout) => {
  if (!login || !logout) return null;
  const a = login.toDate ? login.toDate() : new Date(login);
  const b = logout.toDate ? logout.toDate() : new Date(logout);
  const mins = Math.max(0, Math.round((b - a) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};

const AttendanceScreen = ({ navigation }) => {
  const { select } = useDialog();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('today');
  const [searchQuery, setSearchQuery] = useState('');

  const load = async (key) => {
    setLoading(true);
    try {
      const data = await getAttendanceSince(filterStartDate(key));
      setRecords(data);
    } catch (e) {
      console.error('Error loading attendance:', e);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  const openFilter = async () => {
    const choice = await select({
      title: 'Show attendance',
      options: FILTERS.map((f) => ({ label: f.label, value: f.key })),
      value: filter,
    });
    if (choice != null) setFilter(choice);
  };

  const filterLabel = FILTERS.find((f) => f.key === filter)?.label || 'Today';

  const shown = records.filter((r) => {
    const s = searchQuery.trim().toLowerCase();
    return !s || (r.executiveName || '').toLowerCase().includes(s);
  });

  const renderItem = ({ item }) => {
    const duration = fmtDuration(item.loginTime, item.logoutTime);
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={20} color="#007AFF" />
          </View>
          <Text style={styles.name} numberOfLines={1}>{item.executiveName || 'Executive'}</Text>
          <Text style={styles.date}>{fmtDate(item.date)}</Text>
        </View>
        <View style={styles.times}>
          <View style={styles.timePill}>
            <Ionicons name="log-in-outline" size={15} color="#34C759" />
            <Text style={styles.timeText}>In {fmtTime(item.loginTime)}</Text>
          </View>
          <View style={styles.timePill}>
            <Ionicons name="log-out-outline" size={15} color="#FF3B30" />
            <Text style={styles.timeText}>Out {fmtTime(item.logoutTime)}</Text>
          </View>
          {duration && (
            <View style={styles.timePill}>
              <Ionicons name="time-outline" size={15} color="#666" />
              <Text style={styles.timeText}>{duration}</Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={26} color="#007AFF" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>Attendance</Text>
          <Text style={styles.headerSubtitle}>{shown.length} record(s)</Text>
        </View>
        <TouchableOpacity style={styles.filterDropdown} onPress={openFilter} activeOpacity={0.7}>
          <Text style={styles.filterDropdownText}>{filterLabel}</Text>
          <Ionicons name="chevron-down" size={16} color="#007AFF" />
        </TouchableOpacity>
      </View>

      <View style={styles.controls}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search executive..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
        />
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : (
        <FlatList
          data={shown}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-outline" size={48} color="#ccc" />
              <Text style={styles.emptyText}>No attendance for this period</Text>
            </View>
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  backButton: { marginRight: 8 },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#333' },
  headerSubtitle: { fontSize: 13, color: '#666', marginTop: 2 },
  filterDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF3FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
  },
  filterDropdownText: { fontSize: 13, fontWeight: '600', color: '#007AFF', marginRight: 4 },
  controls: {
    backgroundColor: '#fff',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  searchInput: {
    backgroundColor: '#f2f2f2',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  listContent: { padding: 15 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  name: { flex: 1, fontSize: 16, fontWeight: '600', color: '#333' },
  date: { fontSize: 13, color: '#666' },
  times: { flexDirection: 'row', flexWrap: 'wrap' },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F7FA',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    marginRight: 8,
    marginBottom: 6,
  },
  timeText: { fontSize: 13, color: '#444', marginLeft: 5, fontWeight: '500' },
  emptyContainer: { alignItems: 'center', paddingVertical: 50 },
  emptyText: { fontSize: 16, color: '#999', marginTop: 10 },
});

export default AttendanceScreen;
