'use strict';
const {
  app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, safeStorage, shell
} = require('electron');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const fb = require('./fb');

const isMac = process.platform === 'darwin';
// PC চালুর সময় অটো চালু হলে কোনো উইন্ডো না দেখিয়ে শুধু ট্রে-তে থাকবে
const startedAtLogin = process.argv.includes('--hidden') ||
  (isMac && app.getLoginItemSettings().wasOpenedAtLogin);
let trayHintShown = false;
const ASSETS = path.join(__dirname, '..', 'assets');
const RENDERER = path.join(__dirname, 'renderer');

let tray = null;
let loginWin = null;
let adminWin = null;
let popupWin = null;
let session = null;            // { uid, role, name }
let adminState = null;
let currentCall = null;
let lastShownCallId = null;
let pendingLoginMessage = null;
let updateInfo = null;
let autoUpdater = null;
let retryTimer = null;
let quitting = false;

// একসাথে দুইটা চালু হবে না
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (session && session.role === 'admin') showAdmin();
    else if (!session) createLoginWindow();
  });
  app.whenReady().then(boot);
}

app.setAppUserModelId('com.megacall.desktop');
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* ট্রে-তে চলতে থাকবে */ });
app.on('activate', () => { if (session && session.role === 'admin') showAdmin(); });

// ---------------- সেভ করা লগইন (এনক্রিপ্টেড) ----------------
const credFile = () => path.join(app.getPath('userData'), 'session.bin');

function saveCred(email, password) {
  const data = JSON.stringify({ email, password });
  const enc = safeStorage.isEncryptionAvailable();
  const buf = enc ? safeStorage.encryptString(data) : Buffer.from(data, 'utf8');
  fs.writeFileSync(credFile(), Buffer.concat([Buffer.from(enc ? 'E' : 'P'), buf]));
}
function loadCred() {
  try {
    const raw = fs.readFileSync(credFile());
    const kind = raw.subarray(0, 1).toString();
    const body = raw.subarray(1);
    const s = kind === 'E' ? safeStorage.decryptString(body) : body.toString('utf8');
    return JSON.parse(s);
  } catch (_) { return null; }
}
function clearCred() { try { fs.unlinkSync(credFile()); } catch (_) {} }

// ---------------- শুরু ----------------
async function boot() {
  if (isMac && app.dock) app.dock.setIcon(path.join(ASSETS, 'icon.png'));
  createTray();
  setupAutoLaunch();
  setupUpdater();
  const cred = loadCred();
  if (cred) await startSession(cred.email, cred.password, { silent: true });
  else createLoginWindow();
}

function setupAutoLaunch() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true, args: ['--hidden'] });
}

function isNetworkError(e) {
  const code = (e && e.code) || '';
  return code === 'auth/network-request-failed' || code === 'auth/internal-error' ||
    /network|offline|fetch|ENOTFOUND|ECONN/i.test((e && e.message) || '');
}

async function startSession(email, password, { silent }) {
  clearTimeout(retryTimer);
  try {
    session = await fb.login(email, password);
    saveCred(email, password);
    afterLogin();
    return { ok: true };
  } catch (e) {
    session = null;
    if (silent && isNetworkError(e)) {
      // PC চালুর সময় নেট না থাকলে ১৫ সেকেন্ড পরপর আবার চেষ্টা
      retryTimer = setTimeout(() => startSession(email, password, { silent: true }), 15000);
      return { ok: false };
    }
    if (silent) {
      clearCred();
      pendingLoginMessage = fb.errorText(e);
      createLoginWindow();
    }
    return { ok: false, error: fb.errorText(e) };
  }
}

function afterLogin() {
  fb.startPresence(app.getVersion());
  fb.watchControl(() => checkForUpdates());
  if (loginWin && !loginWin.isDestroyed()) loginWin.close();

  if (session.role === 'admin') {
    fb.watchAdmin((state) => {
      adminState = state;
      sendAdmin('admin:state', stateForRenderer());
    });
    if (startedAtLogin && !justLoggedInManually) {
      setDockVisible(false);           // PC চালুতে — শুধু ট্রে
    } else {
      showAdmin();
    }
    justLoggedInManually = false;
  } else {
    setDockVisible(false);
    fb.watchEmployee(handleIncomingCall, onEmployeeDisabled);
  }
  buildTrayMenu();
}

let justLoggedInManually = false;

// Mac-এ উইন্ডো লুকালে Dock থেকেও সরে যাবে, শুধু menu bar-এ থাকবে
function setDockVisible(visible) {
  if (!isMac || !app.dock) return;
  if (visible) app.dock.show(); else app.dock.hide();
}

function hideToTray(win) {
  win.hide();
  setDockVisible(false);
  if (!trayHintShown && !isMac && tray) {
    trayHintShown = true;
    tray.displayBalloon({
      iconType: 'info', title: 'MegaCall চালু আছে',
      content: 'অ্যাপটি system tray-তে আছে। খুলতে আইকনে ক্লিক করুন।'
    });
  }
}

async function logout(message) {
  clearTimeout(retryTimer);
  await fb.logout();
  clearCred();
  session = null;
  adminState = null;
  closePopup();
  if (adminWin && !adminWin.isDestroyed()) adminWin.destroy();
  adminWin = null;
  pendingLoginMessage = message || null;
  createLoginWindow();
  buildTrayMenu();
}

function onEmployeeDisabled() {
  logout('এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। Admin-এর সাথে যোগাযোগ করুন।');
}

// ---------------- উইন্ডো ----------------
function webPrefs(extra = {}) {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    ...extra
  };
}

function createLoginWindow() {
  if (loginWin && !loginWin.isDestroyed()) { loginWin.show(); loginWin.focus(); return; }
  loginWin = new BrowserWindow({
    width: 420, height: 560, resizable: false, maximizable: false,
    title: 'MegaCall — লগইন', backgroundColor: '#f4f6fb', show: false,
    icon: path.join(ASSETS, 'icon.png'), autoHideMenuBar: true,
    webPreferences: webPrefs()
  });
  loginWin.loadFile(path.join(RENDERER, 'login.html'));
  loginWin.once('ready-to-show', () => loginWin.show());
  loginWin.on('closed', () => { loginWin = null; if (session && session.role !== 'admin') setDockVisible(false); });
  setDockVisible(true);
}

function showAdmin() {
  setDockVisible(true);
  if (adminWin && !adminWin.isDestroyed()) {
    if (adminWin.isMinimized()) adminWin.restore();
    adminWin.show(); adminWin.focus();
    if (isMac) app.focus({ steal: true });
    return;
  }
  adminWin = new BrowserWindow({
    width: 1080, height: 720, minWidth: 760, minHeight: 520,
    title: 'MegaCall', backgroundColor: '#f4f6fb', show: false,
    icon: path.join(ASSETS, 'icon.png'), autoHideMenuBar: true,
    webPreferences: webPrefs()
  });
  adminWin.loadFile(path.join(RENDERER, 'admin.html'));
  adminWin.once('ready-to-show', () => adminWin.show());
  // বন্ধ (×) বা minimize করলে অ্যাপ বন্ধ হবে না — system tray-তে চলে যাবে
  adminWin.on('close', (e) => {
    if (!quitting) { e.preventDefault(); hideToTray(adminWin); }
  });
  adminWin.on('minimize', (e) => {
    e.preventDefault();
    hideToTray(adminWin);
  });
  adminWin.on('closed', () => { adminWin = null; });
}

function sendAdmin(channel, data) {
  if (adminWin && !adminWin.isDestroyed()) adminWin.webContents.send(channel, data);
}

function stateForRenderer() {
  return {
    me: session ? { uid: session.uid, name: session.name } : null,
    employees: (adminState && adminState.employees) || {},
    presence: (adminState && adminState.presence) || {},
    calls: (adminState && adminState.calls) || {},
    serverOffset: fb.getServerOffset()
  };
}

// ---------------- পপআপ (employee-এর স্ক্রিনে) ----------------
function handleIncomingCall(call) {
  if (!call || !call.id) { closePopup(); return; }
  if (call.status === 'ringing') {
    const age = fb.serverNow() - (call.ts || 0);
    if (age > 2 * 60 * 1000) return;          // PC বন্ধ থাকাকালীন পুরনো কল — দেখাবো না
    if (call.id === lastShownCallId) return;
    lastShownCallId = call.id;
    showPopup(call);
  } else if (call.status === 'cancelled' && currentCall && currentCall.id === call.id) {
    if (popupWin && !popupWin.isDestroyed()) popupWin.webContents.send('popup:end', { reason: 'cancelled' });
  }
}

function popupPayload(call) {
  const admin = config.admins[call.from] || {};
  return {
    id: call.id,
    fromName: admin.name || call.fromName || 'Admin',
    title: admin.title || '',
    photo: admin.photo || call.photo || '',
    ts: call.ts || fb.serverNow(),
    serverOffset: fb.getServerOffset()
  };
}

function bringToFront(win) {
  win.setAlwaysOnTop(true, 'screen-saver');
  win.show();
  win.moveTop();
  win.focus();
  win.flashFrame(true);
}

function showPopup(call) {
  currentCall = call;
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.webContents.send('popup:update', popupPayload(call));
    bringToFront(popupWin);
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  const w = 460, h = 600;
  popupWin = new BrowserWindow({
    width: w, height: h,
    x: Math.round(workArea.x + (workArea.width - w) / 2),
    y: Math.round(workArea.y + (workArea.height - h) / 2),
    frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, show: false, backgroundColor: '#0f172a', title: 'MegaCall',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: webPrefs({ autoplayPolicy: 'no-user-gesture-required' })
  });
  popupWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  popupWin.loadFile(path.join(RENDERER, 'popup.html'));
  popupWin.once('ready-to-show', () => bringToFront(popupWin));
  popupWin.on('closed', () => { popupWin = null; currentCall = null; });
}

function closePopup() {
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
}

// ---------------- ট্রে ----------------
function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, isMac ? 'tray-mac.png' : 'tray.png'));
  tray = new Tray(img);
  const open = () => {
    if (session && session.role === 'admin') showAdmin();
    else if (!session) createLoginWindow();
  };
  tray.on('click', open);
  tray.on('double-click', open);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  const items = [
    { label: session ? `MegaCall — ${session.name}` : 'MegaCall', enabled: false },
    { label: `ভার্সন ${app.getVersion()}`, enabled: false }
  ];
  if (!session) {
    items.push({ type: 'separator' }, { label: 'লগইন', click: createLoginWindow });
  } else if (session.role === 'admin') {
    items.push(
      { type: 'separator' },
      { label: 'খুলুন', click: showAdmin },
      { label: 'লগআউট', click: () => logout() },
      { type: 'separator' },
      { label: 'বন্ধ করুন', click: () => { quitting = true; app.quit(); } }
    );
  } else {
    items.push({ label: 'চালু আছে — কল এলে স্ক্রিনে দেখাবে', enabled: false });
  }
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(session ? `MegaCall — ${session.name}` : 'MegaCall');
}

// ---------------- অটো আপডেট ----------------
function setupUpdater() {
  if (!app.isPackaged) return;
  ({ autoUpdater } = require('electron-updater'));
  // Mac-এ sign না করা অ্যাপ নিজে আপডেট হতে পারে না — শুধু জানাবে
  autoUpdater.autoDownload = !isMac;
  autoUpdater.autoInstallOnAppQuit = !isMac;
  autoUpdater.on('error', (e) => console.error('[updater]', e && e.message));
  autoUpdater.on('update-available', (info) => {
    if (isMac) {
      updateInfo = { version: info.version, manual: true };
      sendAdmin('admin:update', updateInfo);
    }
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateInfo = { version: info.version, manual: false };
    if (session && session.role === 'admin') sendAdmin('admin:update', updateInfo);
    else installWhenIdle();
  });
  setTimeout(checkForUpdates, 20 * 1000);
  setInterval(checkForUpdates, 3 * 60 * 60 * 1000);
}

function checkForUpdates() {
  if (!autoUpdater) return;
  autoUpdater.checkForUpdates().catch((e) => console.error('[updater]', e && e.message));
}

function installWhenIdle() {
  if (popupWin) { setTimeout(installWhenIdle, 60 * 1000); return; }   // কল চলাকালীন আপডেট না
  quitting = true;
  autoUpdater.quitAndInstall(true, true);   // চুপচাপ ইনস্টল করে আবার চালু হবে
}

// ---------------- IPC ----------------
async function wrap(fn) {
  try { return { ok: true, data: await fn() }; }
  catch (e) { return { ok: false, error: fb.errorText(e) }; }
}
function requireAdmin() {
  if (!session || session.role !== 'admin') throw new Error('শুধু admin এটা করতে পারবে');
}

ipcMain.handle('auth:login', (_e, { username, password }) => {
  justLoggedInManually = true;
  return startSession(fb.toEmail(username), String(password || ''), { silent: false });
});
ipcMain.handle('auth:message', () => { const m = pendingLoginMessage; pendingLoginMessage = null; return m; });
ipcMain.handle('auth:logout', () => wrap(async () => { requireAdmin(); await logout(); }));

ipcMain.handle('app:info', () => ({
  version: app.getVersion(), platform: process.platform,
  session: session ? { name: session.name, role: session.role } : null,
  update: updateInfo
}));
ipcMain.handle('app:installUpdate', () => {
  if (updateInfo && !updateInfo.manual && autoUpdater) { quitting = true; autoUpdater.quitAndInstall(false, true); }
});
ipcMain.handle('app:openReleases', () => shell.openExternal(config.releasesUrl));

ipcMain.handle('admin:get', () => { requireAdmin(); return stateForRenderer(); });
ipcMain.handle('admin:call', (_e, uid) => wrap(() => { requireAdmin(); return fb.callEmployee(uid); }));
ipcMain.handle('admin:cancel', (_e, uid) => wrap(() => { requireAdmin(); return fb.cancelCall(uid); }));
ipcMain.handle('admin:add', (_e, data) => wrap(() => { requireAdmin(); return fb.addEmployee(data); }));
ipcMain.handle('admin:edit', (_e, uid, data) => wrap(() => { requireAdmin(); return fb.updateEmployee(uid, data); }));
ipcMain.handle('admin:setActive', (_e, uid, active) => wrap(() => { requireAdmin(); return fb.setEmployeeActive(uid, active); }));
ipcMain.handle('admin:history', () => wrap(() => { requireAdmin(); return fb.getHistory(); }));
ipcMain.handle('admin:pushUpdate', () => wrap(async () => {
  requireAdmin();
  await fb.triggerUpdate();
  checkForUpdates();
}));

ipcMain.handle('popup:data', () => (currentCall ? popupPayload(currentCall) : null));
ipcMain.handle('popup:coming', (_e, id) => wrap(() => fb.respondComing(id)));
ipcMain.handle('popup:close', () => closePopup());
