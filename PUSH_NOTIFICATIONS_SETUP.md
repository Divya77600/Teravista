# Push Notifications — Setup

New leads assigned to an executive trigger a push notification ("New Lead Assigned").
Tapping it opens their **My Leads** list. Works in foreground, background, and killed
states (the remote push is delivered by FCM/APNs).

## Architecture (no backend / no Blaze plan needed)
- **Registration** (`src/services/notifications.js`): each executive's Expo push token is
  saved to their Firestore `users` doc (`expoPushToken`) on login.
- **Sending** (`src/services/pushSender.js`): when a lead is assigned, the app looks up the
  executive's token and POSTs to the Expo push service directly. This happens in:
  - `createLead` — covers admin manual add, Google Sheet import, round-robin assignment.
  - `assignLeadToExecutive` — admin reassigning a lead.
- **Tap handling** (`App.js` + `src/navigation/navigationRef.js`): routes the executive to
  My Leads from foreground, background, or a cold start (killed).

> The push is sent from whichever device performs the assignment (always the admin/importer,
> who is actively using the app). Delivery to the recipient in background/killed state is
> handled by the OS push transport (FCM/APNs) — no server required.

## One-time setup (required — code alone is not enough)

### 1. Push credentials (Expo/EAS)
Remote push needs FCM (Android) and APNs (iOS) credentials tied to your Expo project.
> **Expo Go cannot receive remote push** (SDK 53+). Use a **dev build or standalone APK/IPA**.

- **Android (FCM V1):**
  1. Firebase Console → Project settings → **Service accounts** → *Generate new private key* (JSON).
  2. Upload to Expo: `eas credentials` → Android → *Google Service Account* → *Push Notifications (FCM V1)* (or via https://expo.dev → project → Credentials).
- **iOS (APNs):** `eas credentials` → iOS → *Push Notifications* → let EAS manage an APNs key.

### 2. Rebuild the app
`expo-notifications` is a native module and `app.json` gained its plugin, so build a **new**
app (the current APK won't have it):
```
eas build --platform android --profile preview --local
```

That's it — no `firebase deploy`, no Blaze plan.

## Testing
1. Log in as an executive on a real device → confirm `expoPushToken` appears on their `users` doc.
2. As admin (on another device/emulator), create/import a lead or reassign one to that executive.
3. The executive's device shows "New Lead Assigned". Tap → opens My Leads.
4. Test with the app foregrounded, backgrounded, and fully killed.

### Quick manual push test (no assignment needed)
Grab a token from a user doc and:
```
curl -H "Content-Type: application/json" -X POST https://exp.host/--/api/v2/push/send -d '{
  "to": "ExponentPushToken[xxxxxxxx]",
  "title": "New Lead Assigned",
  "body": "Test lead assigned to you.",
  "channelId": "default"
}'
```
