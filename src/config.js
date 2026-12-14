const e = import.meta.env;
// Defaults are the shared NeksusTeam project. For a client with their own Firebase project,
// set the VITE_FIREBASE_* variables (see README) and a different VITE_BUSINESS_ID.
export const firebaseConfig = {
  apiKey: e.VITE_FIREBASE_API_KEY || "AIzaSyCGPYg0oKJ6gOEAJOq7rsiXNNX01YvSiXk",
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN || "neksus-booking-system.firebaseapp.com",
  projectId: e.VITE_FIREBASE_PROJECT_ID || "neksus-booking-system",
  storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET || "neksus-booking-system.firebasestorage.app",
  messagingSenderId: e.VITE_FIREBASE_SENDER_ID || "160770634257",
  appId: e.VITE_FIREBASE_APP_ID || "1:160770634257:web:bd11d917779b292a2cb7b0",
};
export const BUSINESS_ID = e.VITE_BUSINESS_ID || "main";
export const RECAPTCHA_KEY = e.VITE_RECAPTCHA_SITE_KEY || ""; // App Check: reCAPTCHA v3 site key
export const DEMO = e.VITE_DEMO === "true"; // true = local demo data, no login
