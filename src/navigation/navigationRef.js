import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

// Navigate from outside React components (e.g. a notification tap handler).
export const navigate = (name, params) => {
  if (navigationRef.isReady()) {
    navigationRef.navigate(name, params);
  }
};

// Handle a notification response by routing to the relevant screen.
// Executives are taken to their "My Leads" list of assigned leads.
export const handleNotificationNavigation = (response) => {
  const data = response?.notification?.request?.content?.data || {};
  // Small delay so navigation is mounted after a cold start.
  const go = () => navigate('My Leads');
  if (navigationRef.isReady()) {
    go();
  } else {
    setTimeout(go, 800);
  }
};
