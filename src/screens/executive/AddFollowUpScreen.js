import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator, Platform, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { addFollowUp } from '../../services/firestoreService';
import { FOLLOW_UP_TYPES } from '../../constants/constants';
import { useDialog } from '../../context/DialogContext';

const AddFollowUpScreen = ({ route, navigation }) => {
  const { leadId, leadData } = route.params;
  const { select } = useDialog();
  const [loading, setLoading] = useState(false);
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);
  const [androidMode, setAndroidMode] = useState(null); // 'date' -> 'time' sequence on Android
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [formData, setFormData] = useState({
    type: FOLLOW_UP_TYPES.CALL,
    notes: '',
    nextFollowUpDate: ''
  });

  const handleSubmit = async () => {
    if (!formData.notes) {
      Alert.alert('Error', 'Please add follow-up notes');
      return;
    }

    setLoading(true);
    try {
      // CP leads live in the `cpLeads` collection, direct leads in `leads`.
      const collectionName = leadData?.source === 'channelPartner' ? 'cpLeads' : 'leads';
      await addFollowUp(leadId, formData, collectionName);
      Alert.alert('Success', 'Follow-up added successfully');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to add follow-up');
    } finally {
      setLoading(false);
    }
  };

  const showTypePicker = async () => {
    const type = await select({
      title: 'Select Follow-up Type',
      options: Object.values(FOLLOW_UP_TYPES),
      value: formData.type,
    });
    if (type != null) setFormData({ ...formData, type });
  };

  const showDatePicker = () => {
    setSelectedDate(formData.nextFollowUpDate ? new Date(formData.nextFollowUpDate) : new Date());
    if (Platform.OS === 'android') {
      setAndroidMode('date'); // pick date first, then time (Android has no combined dialog)
    } else {
      setDatePickerVisible(true);
    }
  };

  // Android shows two sequential native dialogs: pick the date, then the time.
  const onAndroidChange = (event, picked) => {
    if (event.type !== 'set' || !picked) {
      setAndroidMode(null);
      return;
    }
    if (androidMode === 'date') {
      const d = new Date(selectedDate);
      d.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      setSelectedDate(d);
      setAndroidMode('time');
    } else {
      const d = new Date(selectedDate);
      d.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      setAndroidMode(null);
      setFormData((prev) => ({ ...prev, nextFollowUpDate: d.toISOString() }));
    }
  };

  // iOS inline picker updates the working value until the user taps Done.
  const onIosChange = (event, picked) => {
    if (picked) setSelectedDate(picked);
  };

  const confirmIosDate = () => {
    setFormData((prev) => ({ ...prev, nextFollowUpDate: selectedDate.toISOString() }));
    setDatePickerVisible(false);
  };

  const isWeb = Platform.OS === 'web';

  // On web, @react-native-community/datetimepicker isn't supported, so we use the
  // browser's native <input type="datetime-local">. Value/min are
  // 'YYYY-MM-DDTHH:mm' strings in LOCAL time. IMPORTANT: format from LOCAL parts,
  // not toISOString() (UTC), otherwise timezones ahead of UTC (e.g. IST) shift the
  // day/time. `new Date('YYYY-MM-DDTHH:mm')` parses back as local time.
  const toDatetimeLocalValue = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const toDateInputValue = (iso) => (iso ? toDatetimeLocalValue(new Date(iso)) : '');
  const nowInputValue = toDatetimeLocalValue(new Date());
  const onWebDateChange = (e) => {
    const val = e.target.value;
    setFormData((prev) => ({
      ...prev,
      nextFollowUpDate: val ? new Date(val).toISOString() : '',
    }));
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.form}>
        <Text style={styles.formTitle}>Add Follow-up</Text>
        <Text style={styles.leadName}>{leadData.name}</Text>

        <TouchableOpacity style={styles.pickerContainer} onPress={showTypePicker}>
          <Text style={styles.label}>Follow-up Type</Text>
          <View style={styles.pickerValue}>
            <Text style={styles.pickerText}>{formData.type}</Text>
            <Ionicons name="chevron-down" size={20} color="#666" />
          </View>
        </TouchableOpacity>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Notes *</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            value={formData.notes}
            onChangeText={(text) => setFormData({ ...formData, notes: text })}
            placeholder="Enter follow-up notes..."
            multiline
            numberOfLines={4}
          />
        </View>

        {isWeb ? (
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Next Follow-up Date & Time</Text>
            <input
              type="datetime-local"
              value={toDateInputValue(formData.nextFollowUpDate)}
              min={nowInputValue}
              onChange={onWebDateChange}
              style={{
                padding: 12,
                fontSize: 16,
                borderRadius: 8,
                border: '1px solid #ddd',
                backgroundColor: '#fff',
                width: '100%',
                boxSizing: 'border-box',
              }}
            />
          </View>
        ) : (
          <TouchableOpacity style={styles.pickerContainer} onPress={showDatePicker}>
            <Text style={styles.label}>Next Follow-up Date & Time</Text>
            <View style={styles.pickerValue}>
              <Text style={styles.pickerText}>
                {formData.nextFollowUpDate
                  ? new Date(formData.nextFollowUpDate).toLocaleString()
                  : 'Select date & time...'}
              </Text>
              <Ionicons name="calendar" size={20} color="#666" />
            </View>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.submitButton}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitButtonText}>Save Follow-up</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>

      {Platform.OS === 'android' && androidMode && (
        <DateTimePicker
          value={selectedDate}
          mode={androidMode}
          display="default"
          minimumDate={androidMode === 'date' ? new Date() : undefined}
          onChange={onAndroidChange}
        />
      )}

      <Modal
        visible={Platform.OS === 'ios' && isDatePickerVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setDatePickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Follow-up Date & Time</Text>

            <DateTimePicker
              value={selectedDate}
              mode="datetime"
              display="inline"
              minimumDate={new Date()}
              onChange={onIosChange}
              style={styles.iosPicker}
            />

            <TouchableOpacity style={styles.doneButton} onPress={confirmIosDate}>
              <Text style={styles.doneButtonText}>Done</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelModalButton}
              onPress={() => setDatePickerVisible(false)}
            >
              <Text style={styles.cancelModalText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  form: {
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
  formTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 5,
    textAlign: 'center',
  },
  leadName: {
    fontSize: 16,
    color: '#666',
    marginBottom: 20,
    textAlign: 'center',
  },
  pickerContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  pickerValue: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    backgroundColor: '#f9f9f9',
  },
  pickerText: {
    fontSize: 16,
    color: '#333',
  },
  inputContainer: {
    marginBottom: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
  },
  multilineInput: {
    height: 100,
    textAlignVertical: 'top',
  },
  submitButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cancelButton: {
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#007AFF',
  },
  cancelButtonText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    width: '90%',
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
    textAlign: 'center',
  },
  iosPicker: {
    alignSelf: 'center',
    marginBottom: 10,
  },
  doneButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 5,
  },
  doneButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  cancelModalButton: {
    marginTop: 10,
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  cancelModalText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
});

export default AddFollowUpScreen;
