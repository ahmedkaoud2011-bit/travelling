// Firebase configuration and initialization
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: "AIzaSyClRE0rN-xXZf4rL-0H0rGO3SMiB6DyNTc",
  authDomain: "aiva-8d6cc.firebaseapp.com",
  projectId: "aiva-8d6cc",
  storageBucket: "aiva-8d6cc.firebasestorage.app",
  messagingSenderId: "641958874803",
  appId: "1:641958874803:web:25063abf77b9b5efc8aac6"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;

