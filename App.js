import React from 'react';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import * as Notifications from 'expo-notifications';
import { AuthProvider } from './src/context/AuthContext';
import { DialogProvider } from './src/context/DialogContext';
import AppNavigator from './src/navigation/AppNavigator';
import { handleNotificationNavigation } from './src/navigation/navigationRef';

export default function App() {
  React.useEffect(() => {
    async function updateApp() {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (error) {
        console.log('Error checking for updates:', error);
      }
    }
    updateApp();
  }, []);

  // Route the user when they tap a push notification (background / killed / foreground).
  React.useEffect(() => {
    // Cold start: app was launched by tapping a notification while killed.
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleNotificationNavigation(response);
    });

    // Taps while the app is running (background or foreground).
    const sub = Notifications.addNotificationResponseReceivedListener(
      handleNotificationNavigation
    );
    return () => sub.remove();
  }, []);

  return (
    <AuthProvider>
      <DialogProvider>
        <AppNavigator />
        <StatusBar style="auto" />
      </DialogProvider>
    </AuthProvider>
  );
}
