import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, Platform, StatusBar, KeyboardAvoidingView, ScrollView } from 'react-native';
import { db } from '../../../firebaseConfig';
import { collection, addDoc, doc, updateDoc, increment } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { leadExistsByPhone, upsertLeadIndex } from '../../services/firestoreService';

const CPLeadSubmissionScreen = ({ navigation }) => {
  const { userData } = useAuth();
  const { confirm, alert } = useDialog();
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [projectInterest, setProjectInterest] = useState('');
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!leadName || !leadPhone) {
      Alert.alert('Error', 'Please fill in at least Lead Name and Phone Number');
      return;
    }

    if (leadPhone.length < 10) {
      Alert.alert('Error', 'Please enter a valid phone number');
      return;
    }

    if (userData?.status !== 'approved') {
      Alert.alert('Account Not Approved', 'Your Channel Partner account is pending approval. Please wait for admin approval.');
      return;
    }

    setLoading(true);
    try {
      // Block duplicates: a lead with this phone already exists anywhere in the
      // system (main leads, sheet imports, or any CP's submissions).
      if (await leadExistsByPhone(leadPhone)) {
        await alert({
          title: 'Already Registered',
          message: 'This Lead is already registered with Terra Vista.',
        });
        return;
      }

      // Create CP Lead document in Firestore
      const leadRef = await addDoc(collection(db, 'cpLeads'), {
        channelPartnerId: userData.uid,
        channelPartnerName: userData.name,
        channelPartnerCompany: userData.company || '',
        leadName: leadName,
        leadPhone: leadPhone,
        leadEmail: leadEmail || '',
        projectInterest: projectInterest || '',
        budget: budget || '',
        status: 'new',
        assignedTo: null, // No auto-assignment, admin will assign
        assignedAt: null,
        createdAt: new Date(),
        notes: notes || '',
        followUpDate: null,
        lastUpdated: new Date()
      });

      console.log('Lead submitted successfully with ID:', leadRef.id);

      // Register the phone in the dedup index so it can't be submitted again.
      upsertLeadIndex({ phone: leadPhone, name: leadName, email: leadEmail, source: 'cpLead' });

      // Keep the CP's submitted-lead counter in sync (used by admin CP management).
      // Fire-and-forget: don't fail the submission if this update is rejected.
      updateDoc(doc(db, 'channelPartners', userData.uid), {
        totalLeadsSubmitted: increment(1)
      }).catch((e) => console.log('Failed to increment totalLeadsSubmitted:', e?.message));

      // Clear form
      setLeadName('');
      setLeadPhone('');
      setLeadEmail('');
      setProjectInterest('');
      setBudget('');
      setNotes('');

      const viewLeads = await confirm({
        title: 'Lead Submitted Successfully',
        message: `Lead ID: ${leadRef.id}\n\nYour lead has been submitted and will be reviewed by the admin.`,
        confirmText: 'View My Leads',
        cancelText: 'Submit Another Lead',
      });
      if (viewLeads) navigation.navigate('Dashboard');
    } catch (error) {
      console.error('Lead submission error:', error);
      Alert.alert('Submission Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  const isWeb = Platform.OS === 'web';

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle="dark-content" />
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.form, isWeb && styles.webForm]}>
          <View style={styles.header}>
            <Text style={styles.title}>Submit New Lead</Text>
            <Text style={styles.subtitle}>Channel Partner: {userData?.name}</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Lead Information</Text>
            <Text style={styles.required}>* Required fields</Text>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Lead Name *"
            value={leadName}
            onChangeText={setLeadName}
            autoCapitalize="words"
          />
          <TextInput
            style={styles.input}
            placeholder="Lead Phone Number *"
            value={leadPhone}
            onChangeText={setLeadPhone}
            keyboardType="phone-pad"
            maxLength={15}
          />
          <TextInput
            style={styles.input}
            placeholder="Lead Email"
            value={leadEmail}
            onChangeText={setLeadEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Lead Details</Text>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Project Interest"
            value={projectInterest}
            onChangeText={setProjectInterest}
            autoCapitalize="words"
          />
          <TextInput
            style={styles.input}
            placeholder="Budget Range"
            value={budget}
            onChangeText={setBudget}
            autoCapitalize="words"
          />
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Additional Notes"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
          />

          <TouchableOpacity 
            style={styles.button}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Submit Lead</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.secondaryButton}
            onPress={() => navigation.navigate('Dashboard')}
          >
            <Text style={styles.secondaryButtonText}>View My Leads</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 20,
  },
  form: {
    backgroundColor: '#fff',
    padding: 25,
    borderRadius: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  webForm: {
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
    marginVertical: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 25,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  section: {
    marginBottom: 15,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 5,
  },
  required: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 15,
    marginBottom: 15,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  textArea: {
    height: 100,
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#007AFF',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 15,
  },
  secondaryButtonText: {
    color: '#007AFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default CPLeadSubmissionScreen;
