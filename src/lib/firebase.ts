import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBLFBe0fTI2z0064Y2EQGjMCJP-Eib-1bU',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'knoz-tip.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'knoz-tip',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'knoz-tip.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '223571770601',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:223571770601:web:cb3f158e05fcc151168478',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-CHBX0Y7Y78',
};
export const firebaseEnabled = Object.values(config).every(Boolean);
export const firebaseApp = firebaseEnabled ? (getApps()[0] ?? initializeApp(config)) : null;
export const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const db = firebaseApp ? getFirestore(firebaseApp) : null;
export const storage = firebaseApp ? getStorage(firebaseApp) : null;
