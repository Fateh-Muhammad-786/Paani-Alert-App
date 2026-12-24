import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import { getStorage } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyC3f2Gn5mCMXEQ3fjfsFpMa2fpRpT9wU7E",
  authDomain: "paani-alert-c2bd9.firebaseapp.com",
  projectId: "paani-alert-c2bd9",
  storageBucket: "paani-alert-c2bd9.firebasestorage.app",
  messagingSenderId: "519628538786",
  appId: "1:519628538786:web:290cc79539ff0db06328fb"
};

const app = initializeApp(firebaseConfig);

const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

export { app, db, storage, auth };