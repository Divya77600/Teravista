import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { subscribeToVillas, saveVilla } from '../../services/firestoreService';
import { VILLA_FACING, VILLA_COUNT } from '../../constants/constants';

const PAGE_SIZE = 10;

// Build the full 1..VILLA_COUNT list, overlaying any saved villa docs on top of
// the defaults so villas that have never been edited still render.
const buildVillas = (savedById) => {
  const list = [];
  for (let n = 1; n <= VILLA_COUNT; n++) {
    const id = `villa-${n}`;
    const saved = savedById[id] || {};
    list.push({
      id,
      number: n,
      name: saved.name || `Villa ${n}`,
      villaType: saved.villaType || 'North',
      plotArea: saved.plotArea || 0,
      superBuiltUpArea: saved.superBuiltUpArea || 0,
    });
  }
  return list;
};

const AllVillasScreen = ({ navigation }) => {
  const [savedById, setSavedById] = useState({});
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);

  // Edit modal state.
  const [editing, setEditing] = useState(null); // the villa being edited, or null
  const [name, setName] = useState('');
  const [villaType, setVillaType] = useState('North');
  const [plotArea, setPlotArea] = useState('');
  const [superBuiltUpArea, setSuperBuiltUpArea] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToVillas((villas) => {
      const map = {};
      villas.forEach((v) => { map[v.id] = v; });
      setSavedById(map);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const villas = buildVillas(savedById);
  const totalPages = Math.max(1, Math.ceil(VILLA_COUNT / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageVillas = villas.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openEdit = (villa) => {
    setEditing(villa);
    setName(villa.name);
    setVillaType(villa.villaType);
    setPlotArea(villa.plotArea ? String(villa.plotArea) : '');
    setSuperBuiltUpArea(villa.superBuiltUpArea ? String(villa.superBuiltUpArea) : '');
  };

  const closeEdit = () => {
    if (saving) return;
    setEditing(null);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Villa name cannot be empty');
      return;
    }
    const plot = Number(plotArea || 0);
    const built = Number(superBuiltUpArea || 0);
    if (Number.isNaN(plot) || plot < 0 || Number.isNaN(built) || built < 0) {
      Alert.alert('Error', 'Please enter valid non-negative areas');
      return;
    }

    setSaving(true);
    try {
      await saveVilla(editing.id, {
        name: name.trim(),
        villaType,
        plotArea: plot,
        superBuiltUpArea: built,
      });
      setEditing(null);
    } catch (error) {
      console.error('saveVilla error:', error);
      Alert.alert('Error', 'Failed to save villa. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const formatArea = (v) => (v ? `${Number(v).toLocaleString()} sqft` : '—');

  const openPaymentSchedule = (item) =>
    navigation.navigate('PaymentSchedule', { villaId: item.id, villaNumber: item.number });

  const renderVilla = ({ item }) => (
    <View style={styles.card}>
      <TouchableOpacity activeOpacity={0.7} onPress={() => openPaymentSchedule(item)}>
        <View style={styles.cardHeader}>
          <Text style={styles.villaName}>{item.name}</Text>
          <View style={styles.typeBadge}>
            <Ionicons name="compass-outline" size={13} color="#007AFF" />
            <Text style={styles.typeBadgeText}>{item.villaType}</Text>
          </View>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Plot Area</Text>
          <Text style={styles.detailValue}>{formatArea(item.plotArea)}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Super Build-up Area</Text>
          <Text style={styles.detailValue}>{formatArea(item.superBuiltUpArea)}</Text>
        </View>

        <View style={styles.tapHint}>
          <Ionicons name="cash-outline" size={13} color="#888" />
          <Text style={styles.tapHintText}>Tap for payment schedule</Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity style={styles.editButton} onPress={() => openEdit(item)}>
        <Ionicons name="create-outline" size={16} color="#007AFF" />
        <Text style={styles.editButtonText}>Edit</Text>
      </TouchableOpacity>
    </View>
  );

  const renderPagination = () => {
    if (VILLA_COUNT <= PAGE_SIZE) return null;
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
          <Text style={styles.headerTitle}>All Villas</Text>
          <Text style={styles.headerSubtitle}>{VILLA_COUNT} villas</Text>
        </View>
      </View>

      <FlatList
        data={pageVillas}
        renderItem={renderVilla}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListFooterComponent={renderPagination}
      />

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={closeEdit}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit {editing?.name}</Text>

            <Text style={styles.fieldLabel}>Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Villa name"
            />

            <Text style={styles.fieldLabel}>Villa Type</Text>
            <View style={styles.typeSelector}>
              {VILLA_FACING.map((dir) => (
                <TouchableOpacity
                  key={dir}
                  style={[styles.typeOption, villaType === dir && styles.typeOptionActive]}
                  onPress={() => setVillaType(dir)}
                >
                  <Text style={[styles.typeOptionText, villaType === dir && styles.typeOptionTextActive]}>
                    {dir}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Plot Area (sqft)</Text>
            <TextInput
              style={styles.input}
              value={plotArea}
              onChangeText={setPlotArea}
              placeholder="0"
              keyboardType="numeric"
            />

            <Text style={styles.fieldLabel}>Super Build-up Area (sqft)</Text>
            <TextInput
              style={styles.input}
              value={superBuiltUpArea}
              onChangeText={setSuperBuiltUpArea}
              placeholder="0"
              keyboardType="numeric"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={closeEdit} disabled={saving}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalButton, styles.saveButton]} onPress={handleSave} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    backgroundColor: '#f5f5f5',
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
  headerLeft: {
    flexShrink: 1,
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
  listContent: {
    padding: 15,
  },
  card: {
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
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  villaName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    flexShrink: 1,
    marginRight: 10,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  typeBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#007AFF',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
  },
  detailLabel: {
    fontSize: 14,
    color: '#666',
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  tapHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  tapHintText: {
    fontSize: 12,
    color: '#888',
    fontStyle: 'italic',
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#007AFF',
    backgroundColor: '#F0F7FF',
  },
  editButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 15,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  typeSelector: {
    flexDirection: 'row',
    gap: 8,
  },
  typeOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    alignItems: 'center',
  },
  typeOptionActive: {
    borderColor: '#007AFF',
    backgroundColor: '#007AFF',
  },
  typeOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  typeOptionTextActive: {
    color: '#fff',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: '#f0f0f0',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#666',
  },
  saveButton: {
    backgroundColor: '#007AFF',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
});

export default AllVillasScreen;
