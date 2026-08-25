import React from 'react';
import { Platform, View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { navigationRef } from './navigationRef';

// Auth Screens
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import LandingScreen from '../screens/LandingScreen';

// Channel Partner Screens
import CPLoginScreen from '../screens/channelPartner/CPLoginScreen';
import CPRegistrationScreen from '../screens/channelPartner/CPRegistrationScreen';
import CPDashboardScreen from '../screens/channelPartner/CPDashboardScreen';
import CPLeadSubmissionScreen from '../screens/channelPartner/CPLeadSubmissionScreen';
import CPAllLeadsScreen from '../screens/channelPartner/CPAllLeadsScreen';
import CPWebOnlyScreen from '../screens/channelPartner/CPWebOnlyScreen';

// Admin Screens
import AdminDashboard from '../screens/admin/AdminDashboard';
import LeadManagementScreen from '../screens/admin/LeadManagementScreen';
import AddEditLeadScreen from '../screens/admin/AddEditLeadScreen';
import ExecutivePerformanceScreen from '../screens/admin/ExecutivePerformanceScreen';
import CPManagementScreen from '../screens/admin/CPManagementScreen';
import CPLeadsScreen from '../screens/admin/CPLeadsScreen';
import AttendanceScreen from '../screens/admin/AttendanceScreen';

// Executive Screens
import ExecutiveDashboard from '../screens/executive/ExecutiveDashboard';
import MyLeadsScreen from '../screens/executive/MyLeadsScreen';
import LeadDetailScreen from '../screens/executive/LeadDetailScreen';
import AddFollowUpScreen from '../screens/executive/AddFollowUpScreen';
import MyPerformanceScreen from '../screens/executive/MyPerformanceScreen';

// Shared Screens
import AllVillasScreen from '../screens/shared/AllVillasScreen';
import PaymentScheduleScreen from '../screens/shared/PaymentScheduleScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const AdminTabs = () => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      tabBarIcon: ({ focused, color, size }) => {
        let iconName;
        if (route.name === 'Dashboard') {
          iconName = focused ? 'home' : 'home-outline';
        } else if (route.name === 'Leads') {
          iconName = focused ? 'people' : 'people-outline';
        } else if (route.name === 'Villas') {
          iconName = focused ? 'business' : 'business-outline';
        } else if (route.name === 'Performance') {
          iconName = focused ? 'trending-up' : 'trending-up-outline';
        }
        return <Ionicons name={iconName} size={size} color={color} />;
      },
      tabBarActiveTintColor: '#007AFF',
      tabBarInactiveTintColor: 'gray',
      headerShown: false
    })}
  >
    <Tab.Screen name="Dashboard" component={AdminDashboard} />
    <Tab.Screen name="Leads" component={LeadManagementScreen} />
    <Tab.Screen name="Villas" component={AllVillasScreen} />
    <Tab.Screen name="Performance" component={ExecutivePerformanceScreen} />
  </Tab.Navigator>
);

const ExecutiveTabs = () => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      tabBarIcon: ({ focused, color, size }) => {
        let iconName;
        if (route.name === 'Dashboard') {
          iconName = focused ? 'home' : 'home-outline';
        } else if (route.name === 'My Leads') {
          iconName = focused ? 'list' : 'list-outline';
        } else if (route.name === 'Villas') {
          iconName = focused ? 'business' : 'business-outline';
        } else if (route.name === 'Performance') {
          iconName = focused ? 'trending-up' : 'trending-up-outline';
        }
        return <Ionicons name={iconName} size={size} color={color} />;
      },
      tabBarActiveTintColor: '#007AFF',
      tabBarInactiveTintColor: 'gray',
      headerShown: false
    })}
  >
    <Tab.Screen name="Dashboard" component={ExecutiveDashboard} />
    <Tab.Screen name="My Leads" component={MyLeadsScreen} />
    <Tab.Screen name="Villas" component={AllVillasScreen} />
    <Tab.Screen name="Performance" component={MyPerformanceScreen} />
  </Tab.Navigator>
);

const CPTabs = () => (
  <Tab.Navigator
    screenOptions={({ route }) => ({
      tabBarIcon: ({ focused, color, size }) => {
        let iconName;
        if (route.name === 'Dashboard') {
          iconName = focused ? 'home' : 'home-outline';
        } else if (route.name === 'Submit Lead') {
          iconName = focused ? 'add-circle' : 'add-circle-outline';
        }
        return <Ionicons name={iconName} size={size} color={color} />;
      },
      tabBarActiveTintColor: '#007AFF',
      tabBarInactiveTintColor: 'gray',
      headerShown: false
    })}
  >
    <Tab.Screen name="Dashboard" component={CPDashboardScreen} />
    <Tab.Screen name="Submit Lead" component={CPLeadSubmissionScreen} />
  </Tab.Navigator>
);

const AppNavigator = () => {
  const { user, userRole, loading, logout } = useAuth();

  console.log('AppNavigator - user:', user);
  console.log('AppNavigator - userRole:', userRole);
  console.log('AppNavigator - loading:', loading);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5' }}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  // Signed in but no role resolved — the account exists in Firebase Auth but has
  // no users/{uid} or channelPartners/{uid} record (e.g. a Channel Partner still
  // awaiting its doc, or an account created outside the registration flows). Show
  // a neutral state with a way out instead of defaulting into any dashboard.
  if (user && !userRole) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5', padding: 24 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', color: '#333', textAlign: 'center', marginBottom: 8 }}>
          Account not set up
        </Text>
        <Text style={{ fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 24 }}>
          Your account isn't provisioned yet. Please log in again, or contact an administrator if this continues.
        </Text>
        <TouchableOpacity
          onPress={logout}
          style={{ backgroundColor: '#007AFF', paddingVertical: 12, paddingHorizontal: 32, borderRadius: 10 }}
        >
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>Log Out</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator>
        {!user ? (
          Platform.OS === 'web' ? (
            // Web: landing page with logins for everyone (Admin/Executive + CP).
            <>
              <Stack.Screen
                name="Landing"
                component={LandingScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="Login"
                component={LoginScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="Register"
                component={RegisterScreen}
                options={{ headerShown: false }}
              />
              {/* Channel Partner Auth Screens - web only */}
              <Stack.Screen
                name="CPLogin"
                component={CPLoginScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="CPRegistration"
                component={CPRegistrationScreen}
                options={{ headerShown: false }}
              />
            </>
          ) : (
            // Mobile: internal team only. No landing page, no Channel Partner access.
            <>
              <Stack.Screen
                name="Login"
                component={LoginScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="Register"
                component={RegisterScreen}
                options={{ headerShown: false }}
              />
            </>
          )
        ) : userRole === 'Admin' ? (
          <>
            <Stack.Screen 
              name="AdminTabs" 
              component={AdminTabs} 
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="ExecutiveLeads"
              component={LeadManagementScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="CPManagement"
              component={CPManagementScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="CPLeads"
              component={CPLeadsScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Attendance"
              component={AttendanceScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="PaymentSchedule"
              component={PaymentScheduleScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="AddEditLead"
              component={AddEditLeadScreen}
              options={{ title: 'Manage Lead' }}
            />
            <Stack.Screen
              name="LeadDetail"
              component={LeadDetailScreen}
              options={{ title: 'Lead Details' }}
            />
            <Stack.Screen
              name="AddFollowUp"
              component={AddFollowUpScreen}
              options={{ title: 'Add Follow-up' }}
            />
          </>
        ) : userRole === 'ChannelPartner' ? (
          <>
            {Platform.OS === 'web' ? (
              <Stack.Screen
                name="CPTabs"
                component={CPTabs}
                options={{ headerShown: false }}
              />
            ) : (
              // Channel Partners are restricted to the web portal on mobile.
              <Stack.Screen
                name="CPWebOnly"
                component={CPWebOnlyScreen}
                options={{ headerShown: false }}
              />
            )}
            <Stack.Screen
              name="CPAllLeads"
              component={CPAllLeadsScreen}
              options={{ headerShown: false }}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="ExecutiveTabs"
              component={ExecutiveTabs}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="FilteredLeads"
              component={MyLeadsScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="PaymentSchedule"
              component={PaymentScheduleScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="LeadDetail"
              component={LeadDetailScreen}
              options={{ title: 'Lead Details' }}
            />
            <Stack.Screen
              name="AddFollowUp"
              component={AddFollowUpScreen}
              options={{ title: 'Add Follow-up' }}
            />
            <Stack.Screen
              name="AddEditLead"
              component={AddEditLeadScreen}
              options={{ title: 'Manage Lead' }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default AppNavigator;
