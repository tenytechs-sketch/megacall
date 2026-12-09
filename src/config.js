// ============================================================
//  MegaCall — সেটিংস
//  নাম/ছবি বদলাতে চাইলে শুধু এই ফাইলটা এডিট করুন।
// ============================================================

module.exports = {
  // Firebase Console থেকে পাওয়া config (এটা গোপন কিছু না)
  firebaseConfig: {
    apiKey: 'AIzaSyA7qe6EKVqU1amplVTt7hEYFYjxa44m3Qk',
    authDomain: 'megacall-78fa6.firebaseapp.com',
    databaseURL: 'https://megacall-78fa6-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'megacall-78fa6',
    storageBucket: 'megacall-78fa6.firebasestorage.app',
    messagingSenderId: '163384847848',
    appId: '1:163384847848:web:f4b5e6f58edc683198c85d'
  },

  // Employee-দের লগইন ইমেইলের শেষ অংশ। "rakib" লিখলে হবে rakib@megacall.app
  emailDomain: 'megacall.app',

  // যারা কল করতে পারবে (admin)। এখানে UID → নাম আর ছবি।
  // ছবিগুলো assets/callers/ ফোল্ডারে আছে।
  // ⚠️ নতুন admin যোগ করলে firebase/database.rules.json-এও UID যোগ করতে হবে।
  admins: {
    'oOYS29ryENhewQ2wtpLmXg8BBgl1': { name: 'Md Kamrul Islam', title: 'Additional Director', photo: 'kamrul.jpg' },
    'oXJHZmkrXmcvV02NGPx6IICZykw2': { name: 'Md. Mamun Molla', title: 'CEO & Founder', photo: 'mamun.jpg' }
  },

  // Mac-এ (sign করা না থাকলে) আপডেট হাতে নামাতে হয় — এই পেজ খুলবে।
  // YOUR_GITHUB_USERNAME বদলে আপনার GitHub ইউজারনেম দিন (package.json-এও)।
  releasesUrl: 'https://github.com/tenytechs-sketch/megacall/releases/latest'
};
