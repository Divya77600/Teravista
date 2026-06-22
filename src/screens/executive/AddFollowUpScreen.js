import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator, Platform, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addFollowUp, updateLead, updateUserPerformance } from '../../services/firestoreService';
import { useAuth } from '../../context/AuthContext';
import { FOLLOW_UP_TYPES, LEAD_STATUS } from '../../constants/constants';

const AddFollowUpScreen = ({ route, navigation }) => {
  const { leadId, leadData } = route.params;
  const { userData } = useAuth();
  const [loading, setLoading] = useState(false);
  const [isDatePickerVisible, setDatePickerVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [formData, setFormData] = useState({
    type: FOLLOW_UP_TYPES.CALL,
    notes: '',
    nextFollowUpDate: '',
    outcome: ''
  });

  const handleSubmit = async () => {
    if (!formData.notes) {
      Alert.alert('Error', 'Please add follow-up notes');
      return;
    }

    setLoading(true);
    try {
      await addFollowUp(leadId, formData);
      
      // Update lead status if outcome is provided
      if (formData.outcome) {
        let newStatus = leadData.status;
        if (formData.outcome === 'Interested') {
          newStatus = LEAD_STATUS.QUALIFIED;
        } else if (formData.outcome === 'Not Interested') {
          newStatus = LEAD_STATUS.LOST;
        }
        
        await updateLead(leadId, { status: newStatus });
        
        // Update executive performance
        if (newStatus === LEAD_STATUS.WON) {
          await updateUserPerformance(userData.uid, {
            leadsClosed: (userData.leadsClosed || 0) + 1,
            leadsWon: (userData.leadsWon || 0) + 1
          });
        } else if (newStatus === LEAD_STATUS.LOST) {
          await updateUserPerformance(userData.uid, {
            leadsClosed: (userData.leadsClosed || 0) + 1,
            leadsLost: (userData.leadsLost || 0) + 1
          });
        }
      }
      
      Alert.alert('Success', 'Follow-up added successfully');
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to add follow-up');
    } finally {
      setLoading(false);
    }
  };

  const showTypePicker = () => {
    Alert.alert(
      'Select Follow-up Type',
      'Choose the type of follow-up',
      Object.values(FOLLOW_UP_TYPES).map(type => ({
        text: type,
        onPress: () => setFormData({ ...formData, type })
      }))
    );
  };

  const showOutcomePicker = () => {
    const outcomes = ['Interested', 'Not Interested', 'Follow-up Required', 'No Response'];
    Alert.alert(
      'Select Outcome',
      'Choose the outcome of this follow-up',
      outcomes.map(outcome => ({
        text: outcome,
        onPress: () => setFormData({ ...formData, outcome })
      }))
    );
  };

  const showDatePicker = () => {
    setDatePickerVisible(true);
  };

  const handleDateSelect = (daysOffset) => {
    const newDate = new Date();
    newDate.setDate(newDate.getDate() + daysOffset);
    setSelectedDate(newDate);
    setFormData({ 
      ...formData, 
      nextFollowUpDate: newDate.toISOString() 
    });
    setDatePickerVisible(false);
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

        <TouchableOpacity style={styles.pickerContainer} onPress={showOutcomePicker}>
          <Text style={styles.label}>Outcome</Text>
          <View style={styles.pickerValue}>
            <Text style={styles.pickerText}>{formData.outcome || 'Select outcome...'}</Text>
            <Ionicons name="chevron-down" size={20} color="#666" />
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.pickerContainer} onPress={showDatePicker}>
          <Text style={styles.label}>Next Follow-up Date</Text>
          <View style={styles.pickerValue}>
            <Text style={styles.pickerText}>
              {formData.nextFollowUpDate 
                ? new Date(formData.nextFollowUpDate).toLocaleDateString() 
                : 'Select date...'}
            </Text>
            <Ionicons name="calendar" size={20} color="#666" />
          </View>
        </TouchableOpacity>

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

      <Modal
        visible={isDatePickerVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setDatePickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Follow-up Date</Text>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(1)}
            >
              <Text style={styles.dateOptionText}>Tomorrow</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(3)}
            >
              <Text style={styles.dateOptionText}>In 3 days</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(7)}
            >
              <Text style={styles.dateOptionText}>In 1 week</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(14)}
            >
              <Text style={styles.dateOptionText}>In 2 weeks</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(30)}
            >
              <Text style={styles.dateOptionText}>In 1 month</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.dateOption}
              onPress={() => handleDateSelect(0)}
            >
              <Text style={styles.dateOptionText}>Today</Text>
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
    width: '80%',
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 15,
    textAlign: 'center',
  },
  dateOption: {
    backgroundColor: '#f5f5f5',
    padding: 15,
    borderRadius: 8,
    marginBottom: 10,
    alignItems: 'center',
  },
  dateOptionText: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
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
