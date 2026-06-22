import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { createLead, updateLead, getAllUsers } from '../../services/firestoreService';
import { LEAD_STATUS, VILLA_TYPES, BUDGET_RANGES, SOURCES } from '../../constants/constants';

const AddEditLeadScreen = ({ route, navigation }) => {
  const { leadId, leadData } = route.params || {};
  const isEditing = !!leadId;

  const [loading, setLoading] = useState(false);
  const [executives, setExecutives] = useState([]);
  
  // Simple individual state variables
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [villaType, setVillaType] = useState('');
  const [budget, setBudget] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState(LEAD_STATUS.NEW);
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [address, setAddress] = useState('');
  const [preferredContact, setPreferredContact] = useState('');

  useEffect(() => {
    loadExecutives();
    if (isEditing && leadData) {
      setName(leadData.name || '');
      setEmail(leadData.email || '');
      setPhone(leadData.phone || '');
      setVillaType(leadData.villaType || '');
      setBudget(leadData.budget || '');
      setSource(leadData.source || '');
      setStatus(leadData.status || LEAD_STATUS.NEW);
      setAssignedTo(leadData.assignedTo || '');
      setNotes(leadData.notes || '');
      setAddress(leadData.address || '');
      setPreferredContact(leadData.preferredContact || '');
    }
  }, [isEditing, leadData]);

  const loadExecutives = async () => {
    try {
      const users = await getAllUsers();
      setExecutives(users);
    } catch (error) {
      console.error('Error loading executives:', error);
    }
  };

  const handleSave = async () => {
    if (!name || !email || !phone) {
      Alert.alert('Error', 'Please fill in required fields (Name, Email, Phone)');
      return;
    }

    setLoading(true);
    try {
      const leadData = {
        name,
        email,
        phone,
        villaType,
        budget,
        source,
        status,
        assignedTo,
        notes,
        address,
        preferredContact
      };

      if (isEditing) {
        await updateLead(leadId, leadData);
        Alert.alert('Success', 'Lead updated successfully');
      } else {
        await createLead(leadData);
        Alert.alert('Success', 'Lead created successfully');
      }
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', 'Failed to save lead');
    } finally {
      setLoading(false);
    }
  };

  const showPicker = (title, options, currentValue, onSelect) => {
    Alert.alert(
      title,
      'Select an option',
      options.map(option => ({
        text: option,
        onPress: () => onSelect(option)
      }))
    );
  };

  const PickerField = ({ label, value, options, onSelect }) => (
    <TouchableOpacity
      style={styles.pickerContainer}
      onPress={() => showPicker(label, options, value, onSelect)}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pickerValue}>
        <Text style={styles.pickerText}>{value || 'Select...'}</Text>
        <Text style={styles.pickerArrow}>▼</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.form}>
        <Text style={styles.formTitle}>{isEditing ? 'Edit Lead' : 'Add New Lead'}</Text>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Name *</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Enter customer name"
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Email *</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Enter email address"
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Phone *</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="Enter phone number"
            keyboardType="phone-pad"
          />
        </View>

        <PickerField
          label="Villa Type"
          value={villaType}
          options={Object.values(VILLA_TYPES)}
          onSelect={setVillaType}
        />

        <PickerField
          label="Budget Range"
          value={budget}
          options={BUDGET_RANGES}
          onSelect={setBudget}
        />

        <PickerField
          label="Lead Source"
          value={source}
          options={SOURCES}
          onSelect={setSource}
        />

        <PickerField
          label="Status"
          value={status}
          options={Object.values(LEAD_STATUS)}
          onSelect={setStatus}
        />

        {isEditing && (
          <PickerField
            label="Assign to Executive"
            value={executives.find(e => e.id === assignedTo)?.name || ''}
            options={executives.map(e => e.name)}
            onSelect={(name) => {
              const executive = executives.find(e => e.name === name);
              setAssignedTo(executive?.id || '');
            }}
          />
        )}

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Address</Text>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={setAddress}
            placeholder="Enter address"
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Preferred Contact Method</Text>
          <TextInput
            style={styles.input}
            value={preferredContact}
            onChangeText={setPreferredContact}
            placeholder="e.g., Phone, Email, WhatsApp"
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Notes</Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Add any additional notes"
            multiline
          />
        </View>

        <TouchableOpacity
          style={styles.saveButton}
          onPress={handleSave}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>{isEditing ? 'Update Lead' : 'Create Lead'}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </View>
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
    marginBottom: 20,
    textAlign: 'center',
  },
  inputContainer: {
    marginBottom: 15,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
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
  pickerContainer: {
    marginBottom: 15,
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
  pickerArrow: {
    fontSize: 12,
    color: '#666',
  },
  saveButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  saveButtonText: {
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
});

export default AddEditLeadScreen;
