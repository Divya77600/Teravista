import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const LandingScreen = ({ navigation }) => {
  const isWeb = Platform.OS === 'web';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={[styles.content, isWeb && styles.webContent]}>
        <View style={styles.header}>
          <Text style={styles.title}>Terra Vista</Text>
          <Text style={styles.subtitle}>Real Estate CRM</Text>
        </View>

        <View style={styles.cardContainer}>
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('Login')}
          >
            <Ionicons name="business-outline" size={48} color="#007AFF" />
            <Text style={styles.cardTitle}>Admin / Executive</Text>
            <Text style={styles.cardDescription}>Internal team login</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('CPLogin')}
          >
            <Ionicons name="people-outline" size={48} color="#34C759" />
            <Text style={styles.cardTitle}>Channel Partner</Text>
            <Text style={styles.cardDescription}>Partner registration & login</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>© 2024 Terra Vista CRM</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  webContent: {
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 50,
  },
  title: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 20,
    color: '#666',
  },
  cardContainer: {
    gap: 20,
  },
  card: {
    backgroundColor: '#fff',
    padding: 30,
    borderRadius: 15,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 15,
  },
  cardDescription: {
    fontSize: 14,
    color: '#666',
    marginTop: 5,
  },
  footer: {
    alignItems: 'center',
    marginTop: 50,
  },
  footerText: {
    fontSize: 12,
    color: '#999',
  },
});

export default LandingScreen;
