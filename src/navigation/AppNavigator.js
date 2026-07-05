import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { navigationRef } from './navigationRef';

// Auth Screens
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';

// Admin Screens
import AdminDashboard from '../screens/admin/AdminDashboard';
import LeadManagementScreen from '../screens/admin/LeadManagementScreen';
import AddEditLeadScreen from '../screens/admin/AddEditLeadScreen';
import ExecutivePerformanceScreen from '../screens/admin/ExecutivePerformanceScreen';

// Executive Screens
import ExecutiveDashboard from '../screens/executive/ExecutiveDashboard';
import MyLeadsScreen from '../screens/executive/MyLeadsScreen';
import LeadDetailScreen from '../screens/executive/LeadDetailScreen';
import AddFollowUpScreen from '../screens/executive/AddFollowUpScreen';
import MyPerformanceScreen from '../screens/executive/MyPerformanceScreen';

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
    <Tab.Screen name="Performance" component={MyPerformanceScreen} />
  </Tab.Navigator>
);

const AppNavigator = () => {
  const { user, userRole, loading } = useAuth();

  console.log('AppNavigator - user:', user);
  console.log('AppNavigator - userRole:', userRole);
  console.log('AppNavigator - loading:', loading);

  if (loading) {
    return null; // You could add a loading screen here
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator>
        {!user ? (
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
