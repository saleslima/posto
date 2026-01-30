import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyB04WV7-w3bnv7lDyudZ9jEwMkfhovnw0U",
  authDomain: "posto-67bc8.firebaseapp.com",
  databaseURL: "https://posto-67bc8-default-rtdb.firebaseio.com",
  projectId: "posto-67bc8",
  storageBucket: "posto-67bc8.firebasestorage.app",
  messagingSenderId: "417123564431",
  appId: "1:417123564431:web:9d8860768dfdd915aea9fa",
  measurementId: "G-6Q97T2N0V0"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

export { db };