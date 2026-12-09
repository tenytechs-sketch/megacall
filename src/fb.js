'use strict';
// Firebase-এর সব কাজ এখানে (main process-এ চলে)

const { initializeApp, deleteApp } = require('firebase/app');
const {
  getAuth, signInWithEmailAndPassword, signOut, createUserWithEmailAndPassword
} = require('firebase/auth');
const {
  getDatabase, ref, onValue, set, update, push, get, remove,
  onDisconnect, serverTimestamp, query, orderByChild, limitToLast
} = require('firebase/database');
const { firebaseConfig, admins, emailDomain } = require('./config');

const fbApp = initializeApp(firebaseConfig);
const auth = getAuth(fbApp);
const db = getDatabase(fbApp);

let me = null;            // { uid, role, name, email }
let unsubs = [];
let serverOffset = 0;
const syncedHistory = new Set();

onValue(ref(db, '.info/serverTimeOffset'), (s) => { serverOffset = s.val() || 0; });

const serverNow = () => Date.now() + serverOffset;
const getServerOffset = () => serverOffset;
const track = (u) => unsubs.push(u);

function toEmail(username) {
  const u = String(username || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${emailDomain}`;
}

function errorText(e) {
  const code = (e && e.code) || '';
  const msg = (e && e.message) || String(e);
  const map = {
    'auth/invalid-credential': 'ইউজারনেম বা পাসওয়ার্ড ভুল।',
    'auth/wrong-password': 'ইউজারনেম বা পাসওয়ার্ড ভুল।',
    'auth/user-not-found': 'ইউজারনেম বা পাসওয়ার্ড ভুল।',
    'auth/invalid-email': 'ইউজারনেম ঠিক নেই।',
    'auth/network-request-failed': 'ইন্টারনেট সংযোগ নেই।',
    'auth/too-many-requests': 'অনেকবার ভুল চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।',
    'auth/email-already-in-use': 'এই ইউজারনেম আগে ব্যবহার হয়েছে। অন্য ইউজারনেম দিন (যেমন rakib2), অথবা "সরানো employee" থেকে আবার চালু করুন।',
    'auth/weak-password': 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
    'auth/operation-not-allowed': 'Firebase-এ Email/Password লগইন চালু করা নেই।',
    'megacall/inactive': 'এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। Admin-এর সাথে যোগাযোগ করুন।',
    'megacall/bad-username': 'ইউজারনেম ৩–৩০ অক্ষরের হবে, শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, . _ -',
    'megacall/no-name': 'নাম লিখুন।'
  };
  if (map[code]) return map[code];
  if (/permission.denied/i.test(code + ' ' + msg)) {
    return 'অনুমতি নেই — Firebase-এ Rules ঠিকমতো Publish করা হয়েছে কিনা দেখুন।';
  }
  return 'সমস্যা হয়েছে: ' + msg;
}

function err(code) { const e = new Error(code); e.code = code; return e; }

// ---------------- লগইন / লগআউট ----------------

async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;
  if (admins[uid]) {
    me = { uid, role: 'admin', name: admins[uid].name, photo: admins[uid].photo, email };
    return me;
  }
  const emp = (await get(ref(db, `employees/${uid}`))).val();
  if (!emp || emp.active !== true) {
    await signOut(auth);
    throw err('megacall/inactive');
  }
  me = { uid, role: 'employee', name: emp.name, email };
  return me;
}

async function logout() {
  const uid = me && me.uid;
  unsubs.forEach((u) => { try { u(); } catch (_) {} });
  unsubs = [];
  if (uid) {
    try { await set(ref(db, `presence/${uid}`), { online: false, lastSeen: serverTimestamp() }); } catch (_) {}
  }
  me = null;
  try { await signOut(auth); } catch (_) {}
}

// ---------------- Online / Offline ----------------

function startPresence(version) {
  const pRef = ref(db, `presence/${me.uid}`);
  track(onValue(ref(db, '.info/connected'), async (s) => {
    if (s.val() !== true || !me) return;
    try {
      await onDisconnect(pRef).set({ online: false, lastSeen: serverTimestamp() });
      await set(pRef, { online: true, lastSeen: serverTimestamp(), platform: process.platform, version });
    } catch (e) { console.error('[presence]', e.message); }
  }));
}

// Admin "সবাইকে আপডেট" চাপলে এটা ফায়ার হয় (প্রথমবারের পুরনো মান বাদ)
function watchControl(onUpdateRequest) {
  let first = true;
  track(onValue(ref(db, 'control/update'), () => {
    if (first) { first = false; return; }
    onUpdateRequest();
  }, () => {}));
}

// ---------------- Admin ----------------

function watchAdmin(onChange) {
  const state = { employees: {}, presence: {}, calls: {} };
  const emit = () => onChange(state);
  track(onValue(ref(db, 'employees'), (s) => { state.employees = s.val() || {}; emit(); }, (e) => console.error(e.message)));
  track(onValue(ref(db, 'presence'), (s) => { state.presence = s.val() || {}; emit(); }, (e) => console.error(e.message)));
  track(onValue(ref(db, 'calls'), (s) => {
    state.calls = s.val() || {};
    emit();
    // employee "আসছি" চাপলে হিস্ট্রিতে লিখে রাখি (যে admin ডেকেছে সে-ই লিখবে)
    for (const c of Object.values(state.calls)) {
      if (c && c.id && c.from === me.uid && c.status === 'coming' && !syncedHistory.has(c.id)) {
        syncedHistory.add(c.id);
        update(ref(db, `history/${c.id}`), { status: 'coming', respondedAt: c.respondedAt || null }).catch(() => {});
      }
    }
  }, (e) => console.error(e.message)));
}

async function callEmployee(uid) {
  const emp = (await get(ref(db, `employees/${uid}`))).val();
  if (!emp || emp.active !== true) throw err('megacall/inactive');
  const id = push(ref(db, 'history')).key;
  await set(ref(db, `calls/${uid}`), {
    id, from: me.uid, fromName: me.name, photo: me.photo || '', ts: serverTimestamp(), status: 'ringing'
  });
  await set(ref(db, `history/${id}`), {
    to: uid, toName: emp.name, from: me.uid, fromName: me.name, ts: serverTimestamp(), status: 'ringing'
  });
  return id;
}

async function cancelCall(uid) {
  const c = (await get(ref(db, `calls/${uid}`))).val();
  if (!c || c.status !== 'ringing') return;
  await update(ref(db, `calls/${uid}`), { status: 'cancelled' });
  await update(ref(db, `history/${c.id}`), { status: 'cancelled' }).catch(() => {});
}

async function addEmployee({ name, dept, username, password }) {
  name = String(name || '').trim();
  username = String(username || '').trim().toLowerCase();
  if (!name) throw err('megacall/no-name');
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw err('megacall/bad-username');
  const email = toEmail(username);

  // আলাদা Firebase instance — নাহলে admin নিজেই লগআউট হয়ে যেত
  const sec = initializeApp(firebaseConfig, 'add-' + Date.now());
  let uid;
  try {
    const secAuth = getAuth(sec);
    const c = await createUserWithEmailAndPassword(secAuth, email, password);
    uid = c.user.uid;
    await signOut(secAuth);
  } finally {
    await deleteApp(sec).catch(() => {});
  }
  await set(ref(db, `employees/${uid}`), {
    name, dept: String(dept || '').trim(), username, email, active: true, createdAt: serverTimestamp()
  });
  return { uid, username, email };
}

async function updateEmployee(uid, { name, dept }) {
  const patch = {};
  if (name !== undefined) patch.name = String(name).trim();
  if (dept !== undefined) patch.dept = String(dept).trim();
  await update(ref(db, `employees/${uid}`), patch);
}

async function setEmployeeActive(uid, active) {
  await update(ref(db, `employees/${uid}`), { active: !!active, changedAt: serverTimestamp() });
  if (!active) await remove(ref(db, `calls/${uid}`)).catch(() => {});
}

async function getHistory(limit = 60) {
  const snap = await get(query(ref(db, 'history'), orderByChild('ts'), limitToLast(limit)));
  const rows = [];
  snap.forEach((c) => { rows.push({ id: c.key, ...c.val() }); });
  return rows.reverse();
}

async function triggerUpdate() {
  await set(ref(db, 'control/update'), serverTimestamp());
}

// ---------------- Employee ----------------

function watchEmployee(onCall, onDisabled) {
  track(onValue(ref(db, `calls/${me.uid}`), (s) => onCall(s.val()), (e) => console.error('[calls]', e.message)));
  track(onValue(ref(db, `employees/${me.uid}/active`), (s) => {
    if (s.val() !== true) onDisabled();
  }, () => {}));
}

async function respondComing(callId) {
  const c = (await get(ref(db, `calls/${me.uid}`))).val();
  if (!c || c.id !== callId || c.status !== 'ringing') return;
  await update(ref(db, `calls/${me.uid}`), { status: 'coming', respondedAt: serverTimestamp() });
}

module.exports = {
  toEmail, errorText, serverNow, getServerOffset,
  login, logout, startPresence, watchControl,
  watchAdmin, callEmployee, cancelCall, addEmployee, updateEmployee, setEmployeeActive, getHistory, triggerUpdate,
  watchEmployee, respondComing,
  get me() { return me; }
};
