import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Platform, StatusBar, KeyboardAvoidingView, ScrollView } from 'react-native';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db } from '../../../firebaseConfig';
import { doc, setDoc } from 'firebase/firestore';
import { useDialog } from '../../context/DialogContext';

const CPRegistrationScreen = ({ navigation }) => {
  const { alert } = useDialog();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!name || !email || !phone || !company || !reraNumber || !panNumber || !address || !password || !confirmPassword) {
      await alert({ title: 'Error', message: 'Please fill in all fields' });
      return;
    }

    // PAN format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber.trim().toUpperCase())) {
      await alert({ title: 'Error', message: 'Please enter a valid PAN number (e.g. ABCDE1234F)' });
      return;
    }

    if (password !== confirmPassword) {
      await alert({ title: 'Error', message: 'Passwords do not match' });
      return;
    }

    if (password.length < 6) {
      await alert({ title: 'Error', message: 'Password must be at least 6 characters' });
      return;
    }

    if (phone.length < 10) {
      await alert({ title: 'Error', message: 'Please enter a valid phone number' });
      return;
    }

    setLoading(true);
    try {
      // Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const userId = userCredential.user.uid;
      
      console.log('Creating Channel Partner with UID:', userId);

      // Create Channel Partner document with the doc ID == auth UID so that
      // Firestore security rules (which look up channelPartners/{uid}) work.
      await setDoc(doc(db, 'channelPartners', userId), {
        uid: userId,
        name: name,
        email: email,
        phone: phone,
        company: company,
        reraNumber: reraNumber.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        address: address,
        status: 'pending', // Pending admin approval
        createdAt: new Date(),
        totalLeadsSubmitted: 0,
        totalLeadsConverted: 0,
        commissionEarned: 0
      });

      console.log('Channel Partner created successfully');

      // Creating the auth user auto-signed them in, which makes AuthContext try
      // to resolve a role before this channelPartners doc is visible. Sign out so
      // the account is detected cleanly (as a Channel Partner) on the next login,
      // and so the navigator returns to the auth stack where CPLogin still exists.
      await signOut(auth);

      await alert({
        title: 'Registration Successful',
        message: 'Your Channel Partner account has been created. Please log in and wait for admin approval before you can submit leads.',
      });
      navigation.replace('CPLogin');
    } catch (error) {
      console.error('Registration error:', error);
      let message = error.message || 'Something went wrong. Please try again.';
      if (error.code === 'auth/email-already-in-use') {
        message = 'An account with this email already exists. Please log in instead, or use a different email.';
      } else if (error.code === 'auth/invalid-email') {
        message = 'That email address is not valid. Please check and try again.';
      } else if (error.code === 'auth/weak-password') {
        message = 'Password is too weak. Please use at least 6 characters.';
      } else if (error.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your connection and try again.';
      }
      await alert({ title: 'Registration Error', message });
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
            <Text style={styles.title}>Mj Realty</Text>
            <Text style={styles.subtitle}>Channel Partner Registration</Text>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Full Name"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
          <TextInput
            style={styles.input}
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <TextInput
            style={styles.input}
            placeholder="Phone Number"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={15}
          />
          <TextInput
            style={styles.input}
            placeholder="Company Name"
            value={company}
            onChangeText={setCompany}
            autoCapitalize="words"
          />
          <TextInput
            style={styles.input}
            placeholder="RERA Number"
            value={reraNumber}
            onChangeText={setReraNumber}
            autoCapitalize="characters"
          />
          <TextInput
            style={styles.input}
            placeholder="PAN Number"
            value={panNumber}
            onChangeText={(t) => setPanNumber(t.toUpperCase())}
            autoCapitalize="characters"
            maxLength={10}
          />
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Office Address"
            value={address}
            onChangeText={setAddress}
            multiline
            numberOfLines={3}
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
          <TextInput
            style={styles.input}
            placeholder="Confirm Password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
          />

          <TouchableOpacity 
            style={styles.button}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Register as Channel Partner</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.linkButton}
            onPress={() => navigation.navigate('CPLogin')}
          >
            <Text style={styles.linkText}>Already a Channel Partner? Login</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>← Back to Home</Text>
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
    justifyContent: 'center',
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
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
    marginVertical: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 30,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 18,
    color: '#666',
    textAlign: 'center',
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
    height: 80,
    textAlignVertical: 'top',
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
  linkButton: {
    marginTop: 20,
    alignItems: 'center',
  },
  linkText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
  },
  backButton: {
    marginTop: 15,
    alignItems: 'center',
  },
  backButtonText: {
    color: '#666',
    fontSize: 14,
  },
});

export default CPRegistrationScreen;
