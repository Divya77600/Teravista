# Tera Vista Lead Management CRM

A comprehensive React Native CRM application for managing real estate leads, built with Expo and Firebase.

## Features

### Admin Features
- **Lead Management**: Add, edit, delete, and assign leads to executives
- **Dashboard**: View comprehensive statistics and lead status overview
- **Reports**: Detailed analytics with export functionality
- **Executive Performance**: Track team performance and conversion rates
- **Role-based Access**: Full control over all system features

### Executive Features
- **Assigned Leads**: View and manage only assigned leads
- **Follow-up Management**: Add follow-ups with scheduling
- **Status Updates**: Update lead status through the sales funnel
- **Document Upload**: Upload and manage lead documents
- **Performance Tracking**: View personal performance metrics

## Tech Stack

- **Frontend**: React Native with Expo
- **Backend**: Firebase (Authentication, Firestore, Storage)
- **Navigation**: React Navigation (Stack & Bottom Tabs)
- **State Management**: React Context API
- **UI Components**: React Native Paper, Expo Vector Icons

## Installation

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn
- Expo CLI
- Firebase account

### Setup Steps

1. **Clone the repository**
   ```bash
   cd TeraVistaCRM
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Firebase Configuration**
   
   Create a Firebase project at https://console.firebase.google.com/
   
   Enable the following services:
   - Authentication (Email/Password)
   - Firestore Database
   - Storage
   
   Update `firebaseConfig.js` with your Firebase credentials:
   ```javascript
   const firebaseConfig = {
     apiKey: "YOUR_API_KEY",
     authDomain: "YOUR_AUTH_DOMAIN",
     projectId: "YOUR_PROJECT_ID",
     storageBucket: "YOUR_STORAGE_BUCKET",
     messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
     appId: "YOUR_APP_ID"
   };
   ```

4. **Firestore Security Rules**
   
   Set up appropriate security rules in Firebase Console:
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId} {
         allow read, write: if request.auth != null;
       }
       match /leads/{leadId} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

5. **Run the application**
   ```bash
   npm start
   ```
   
   Choose your platform:
   - Press `a` for Android
   - Press `i` for iOS
   - Press `w` for web

## User Roles

### Admin
- Full access to all leads
- Can add, edit, delete leads
- Can assign leads to executives
- Can view reports and analytics
- Can export data

### Executive
- Can only view assigned leads
- Can add follow-ups
- Can update lead status
- Can upload documents
- Can view personal performance

## Database Schema

### Users Collection
```javascript
{
  uid: string,
  name: string,
  email: string,
  role: 'Admin' | 'Executive',
  phone: string,
  createdAt: timestamp,
  totalLeadsAssigned: number,
  leadsClosed: number,
  leadsWon: number,
  leadsLost: number
}
```

### Leads Collection
```javascript
{
  name: string,
  email: string,
  phone: string,
  villaType: string,
  budget: string,
  source: string,
  status: 'New' | 'Contacted' | 'Qualified' | 'Proposal' | 'Won' | 'Lost',
  assignedTo: string (userId),
  address: string,
  preferredContact: string,
  notes: string,
  followUpHistory: array,
  documents: array,
  createdAt: timestamp,
  updatedAt: timestamp,
  lastFollowUp: timestamp,
  nextFollowUp: timestamp
}
```

## Lead Status Flow

1. **New** - Initial lead creation
2. **Contacted** - First contact made
3. **Qualified** - Lead qualified as potential customer
4. **Proposal** - Proposal sent to customer
5. **Won** - Deal closed successfully
6. **Lost** - Deal lost

## Project Structure

```
TeraVistaCRM/
├── src/
│   ├── context/
│   │   └── AuthContext.js          # Authentication context
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── LoginScreen.js      # Login screen
│   │   │   └── RegisterScreen.js  # Registration screen
│   │   ├── admin/
│   │   │   ├── AdminDashboard.js           # Admin dashboard
│   │   │   ├── LeadManagementScreen.js     # Lead management
│   │   │   ├── AddEditLeadScreen.js       # Add/Edit lead
│   │   │   ├── ReportsScreen.js            # Reports & analytics
│   │   │   └── ExecutivePerformanceScreen.js # Team performance
│   │   └── executive/
│   │       ├── ExecutiveDashboard.js       # Executive dashboard
│   │       ├── MyLeadsScreen.js           # Assigned leads
│   │       ├── LeadDetailScreen.js        # Lead details
│   │       ├── AddFollowUpScreen.js       # Add follow-up
│   │       └── MyPerformanceScreen.js     # Personal performance
│   ├── navigation/
│   │   └── AppNavigator.js        # Navigation structure
│   ├── services/
│   │   └── firestoreService.js    # Firebase operations
│   └── constants/
│       └── constants.js            # App constants
├── firebaseConfig.js              # Firebase configuration
├── App.js                         # Main app component
└── package.json                   # Dependencies
```

## Usage

### First Time Setup

1. **Register as Admin**
   - Open the app
   - Click "Register"
   - Select "Admin" role
   - Fill in details and register

2. **Register Executives**
   - Log out as Admin
   - Register new users with "Executive" role
   - Or use Firebase Console to create users directly

3. **Add Leads**
   - Log in as Admin
   - Go to "Leads" tab
   - Click "+" button to add new lead
   - Fill in lead details and assign to executive

### Executive Workflow

1. **View Assigned Leads**
   - Log in as Executive
   - Go to "My Leads" tab
   - View all assigned leads

2. **Add Follow-up**
   - Click on a lead
   - Click "Add Follow-up"
   - Fill in follow-up details
   - Schedule next follow-up

3. **Update Status**
   - On lead detail screen
   - Select new status from status options
   - Status will be updated automatically

4. **Upload Documents**
   - On lead detail screen
   - Click upload button
   - Select document from device
   - Document will be uploaded to Firebase Storage

## Troubleshooting

### Firebase Connection Issues
- Verify Firebase configuration in `firebaseConfig.js`
- Check Firebase Console for enabled services
- Ensure internet connection is stable

### Authentication Errors
- Verify Email/Password authentication is enabled in Firebase
- Check user roles in Firestore database
- Ensure proper security rules are set

### Build Errors
- Clear cache: `npm start -- --clear`
- Reinstall dependencies: `rm -rf node_modules && npm install`
- Check Expo CLI version: `npm install -g expo-cli`

## Development

### Adding New Features

1. **New Screen**: Create screen in appropriate folder (admin/executive)
2. **Navigation**: Add screen to `AppNavigator.js`
3. **Services**: Add Firebase operations to `firestoreService.js`
4. **Constants**: Add new constants to `constants.js`

### Testing

Test the application on different platforms:
- iOS Simulator
- Android Emulator
- Web browser
- Physical device (via Expo Go app)

## License

This project is proprietary to Tera Vista Real Estate Company.

## Support

For technical support, contact the development team.
