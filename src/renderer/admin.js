const api = window.megacall;
const $ = (s) => document.querySelector(s);

const RING_TIMEOUT = 60 * 1000;          // ১ মিনিটে উত্তর না দিলে "উত্তর দেয়নি"
const COMING_SHOW = 10 * 60 * 1000;      // "আসছে ✓" ১০ মিনিট দেখাবে
const COLORS = ['#4f46e5', '#0891b2', '#db2777', '#ea580c', '#16a34a', '#7c3aed', '#0d9488', '#be123c'];

let state = { employees: {}, presence: {}, calls: {}, me: null, serverOffset: 0 };
let showRemoved = false;
let editingUid = null;

const serverNow = () => Date.now() + (state.serverOffset || 0);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function colorFor(uid) {
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}
function timeText(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('bn-BD', { hour: 'numeric', minute: '2-digit' });
}
function dateTimeText(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
let toastTimer;
function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3000);
}

function callStatus(call) {
  if (!call || !call.id) return null;
  const age = serverNow() - (call.ts || 0);
  const who = state.me && call.from === state.me.uid ? 'আপনি' : (call.fromName || 'Admin');
  if (call.status === 'ringing') {
    if (age < RING_TIMEOUT) return { cls: 'ringing', text: `${who} ডাকছেন…`, ringing: true };
    if (age < COMING_SHOW) return { cls: 'missed', text: `উত্তর দেয়নি (${timeText(call.ts)})` };
  }
  if (call.status === 'coming' && age < COMING_SHOW) {
    return { cls: 'coming', text: `আসছে ✓ — ${who} ডেকেছিলেন` };
  }
  return null;
}

function render() {
  const grid = $('#grid');
  grid.replaceChildren();
  const q = $('#search').value.trim().toLowerCase();
  const list = Object.entries(state.employees || {})
    .filter(([, e]) => (showRemoved ? e.active === false : e.active === true))
    .filter(([, e]) => !q || (e.name || '').toLowerCase().includes(q) || (e.dept || '').toLowerCase().includes(q))
    .sort((a, b) => {
      const oa = state.presence[a[0]]?.online ? 0 : 1;
      const ob = state.presence[b[0]]?.online ? 0 : 1;
      return oa - ob || (a[1].name || '').localeCompare(b[1].name || '');
    });

  const activeCount = Object.values(state.employees || {}).filter((e) => e.active === true).length;
  const onlineCount = Object.entries(state.employees || {})
    .filter(([uid, e]) => e.active === true && state.presence[uid]?.online).length;
  $('#count').textContent = `মোট ${activeCount} জন · অনলাইন ${onlineCount} জন`;
  $('#btnRemoved').textContent = showRemoved ? '← সবাই' : 'সরানো employee';

  if (!list.length) {
    grid.append(el('div', 'empty', showRemoved
      ? 'কোনো সরানো employee নেই।'
      : (activeCount ? 'কাউকে পাওয়া যায়নি।' : 'এখনো কোনো employee নেই। উপরে "+ Employee যোগ করুন" চাপুন।')));
    return;
  }

  for (const [uid, emp] of list) {
    const p = state.presence[uid] || {};
    const online = p.online === true;
    const st = showRemoved ? null : callStatus(state.calls[uid]);

    const card = el('div', 'card' + (st ? ' ' + st.cls : ''));
    const head = el('div', 'head');
    const av = el('div', 'avatar', (emp.name || '?').trim().charAt(0).toUpperCase());
    av.style.background = colorFor(uid);
    av.append(el('span', 'dot' + (online ? ' on' : '')));
    const info = el('div');
    info.append(el('div', 'name', emp.name || ''));
    const subText = [emp.dept, online ? 'অনলাইন' : (p.lastSeen ? `অফলাইন · ${dateTimeText(p.lastSeen)}` : 'কখনো লগইন করেনি')]
      .filter(Boolean).join(' · ');
    info.append(el('div', 'sub', subText));
    head.append(av, info);
    card.append(head);

    if (st) card.append(el('div', 'pill ' + st.cls, st.text));

    const actions = el('div', 'actions');
    if (showRemoved) {
      const b = el('button', 'btn primary small', 'আবার চালু করুন');
      b.onclick = async () => {
        const r = await api.invoke('admin:setActive', uid, true);
        r.ok ? toast(`${emp.name} আবার চালু হয়েছে`) : toast(r.error, true);
      };
      actions.append(b);
    } else {
      if (st && st.ringing) {
        const b = el('button', 'btn', 'বাতিল করুন');
        b.onclick = async () => {
          const r = await api.invoke('admin:cancel', uid);
          if (!r.ok) toast(r.error, true);
        };
        actions.append(b);
      } else {
        const b = el('button', 'btn primary', online ? 'ডাকুন' : 'ডাকুন (অফলাইন)');
        b.onclick = async () => {
          b.disabled = true;
          const r = await api.invoke('admin:call', uid);
          b.disabled = false;
          if (r.ok) toast(`${emp.name}-কে ডাকা হয়েছে`);
          else toast(r.error, true);
        };
        actions.append(b);
      }
      const edit = el('button', 'btn small', 'এডিট');
      edit.onclick = () => openEdit(uid);
      actions.append(edit);
    }
    card.append(actions);
    grid.append(card);
  }
}

// ---------- Employee যোগ ----------
function openAdd() {
  $('#addForm').reset();
  $('#aErr').textContent = '';
  $('#aDone').replaceChildren();
  $('#aPass').value = Math.random().toString().slice(2, 8);
  $('#aSave').disabled = false;
  $('#addOverlay').classList.add('show');
  $('#aName').focus();
}
$('#btnAdd').onclick = openAdd;
$('#aCancel').onclick = () => $('#addOverlay').classList.remove('show');
$('#aName').addEventListener('input', () => {
  // নাম থেকে ইউজারনেম সাজেস্ট
  const guess = $('#aName').value.trim().toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
  if (!$('#aUser').dataset.touched) $('#aUser').value = guess;
});
$('#aUser').addEventListener('input', () => { $('#aUser').dataset.touched = '1'; });
$('#addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#aErr').textContent = '';
  $('#aSave').disabled = true;
  $('#aSave').textContent = 'সেভ হচ্ছে…';
  const data = {
    name: $('#aName').value, dept: $('#aDept').value,
    username: $('#aUser').value, password: $('#aPass').value
  };
  const r = await api.invoke('admin:add', data);
  $('#aSave').textContent = 'সেভ করুন';
  if (!r.ok) { $('#aErr').textContent = r.error; $('#aSave').disabled = false; return; }
  const box = el('div', 'done-box');
  box.append(el('div', null, `✓ ${data.name} যোগ হয়েছে। এই তথ্য দিয়ে তার PC-তে লগইন করুন:`));
  const u = el('div'); u.append('ইউজারনেম: ', el('code', null, r.data.username)); box.append(u);
  const pw = el('div'); pw.append('পাসওয়ার্ড: ', el('code', null, data.password)); box.append(pw);
  $('#aDone').replaceChildren(box);
  delete $('#aUser').dataset.touched;
});

// ---------- এডিট / সরানো ----------
function openEdit(uid) {
  const emp = state.employees[uid];
  if (!emp) return;
  editingUid = uid;
  $('#eName').value = emp.name || '';
  $('#eDept').value = emp.dept || '';
  $('#eUser').textContent = `ইউজারনেম: ${emp.username || emp.email || ''}`;
  $('#eErr').textContent = '';
  $('#editOverlay').classList.add('show');
}
$('#eCancel').onclick = () => $('#editOverlay').classList.remove('show');
$('#editForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await api.invoke('admin:edit', editingUid, { name: $('#eName').value, dept: $('#eDept').value });
  if (!r.ok) { $('#eErr').textContent = r.error; return; }
  $('#editOverlay').classList.remove('show');
  toast('সেভ হয়েছে');
});
$('#eRemove').onclick = async () => {
  const emp = state.employees[editingUid];
  if (!confirm(`${emp.name}-কে সরিয়ে দেবেন? তার PC-তে অ্যাপ আর কাজ করবে না। পরে "সরানো employee" থেকে আবার চালু করা যাবে।`)) return;
  const r = await api.invoke('admin:setActive', editingUid, false);
  if (!r.ok) { $('#eErr').textContent = r.error; return; }
  $('#editOverlay').classList.remove('show');
  toast(`${emp.name}-কে সরানো হয়েছে`);
};

// ---------- হিস্ট্রি ----------
const STATUS_TEXT = { ringing: 'উত্তর দেয়নি', coming: 'আসছে ✓', cancelled: 'বাতিল' };
$('#btnHistory').onclick = async () => {
  $('#histOverlay').classList.add('show');
  const body = $('#histBody');
  body.replaceChildren();
  const tr0 = el('tr'); const td0 = el('td', 'muted', 'লোড হচ্ছে…'); td0.colSpan = 4; tr0.append(td0); body.append(tr0);
  const r = await api.invoke('admin:history');
  body.replaceChildren();
  if (!r.ok) { const tr = el('tr'); const td = el('td', 'error', r.error); td.colSpan = 4; tr.append(td); body.append(tr); return; }
  if (!r.data.length) { const tr = el('tr'); const td = el('td', 'muted', 'এখনো কোনো কল হয়নি।'); td.colSpan = 4; tr.append(td); body.append(tr); return; }
  for (const h of r.data) {
    const tr = el('tr');
    tr.append(el('td', null, dateTimeText(h.ts)), el('td', null, h.fromName || ''),
      el('td', null, h.toName || ''), el('td', null, STATUS_TEXT[h.status] || h.status || ''));
    body.append(tr);
  }
};
$('#hClose').onclick = () => $('#histOverlay').classList.remove('show');

// ---------- বাকি বাটন ----------
$('#search').addEventListener('input', render);
$('#btnRemoved').onclick = () => { showRemoved = !showRemoved; render(); };
$('#btnLogout').onclick = async () => {
  if (confirm('লগআউট করবেন?')) await api.invoke('auth:logout');
};
$('#btnUpdate').onclick = async () => {
  const r = await api.invoke('admin:pushUpdate');
  r.ok ? toast('সব PC-কে আপডেট চেক করতে বলা হয়েছে') : toast(r.error, true);
};
document.querySelectorAll('.overlay').forEach((o) => {
  o.addEventListener('mousedown', (e) => { if (e.target === o) o.classList.remove('show'); });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.overlay.show').forEach((o) => o.classList.remove('show'));
});

function showUpdate(u) {
  if (!u) return;
  $('#banner').classList.add('show');
  if (u.manual) {
    $('#bannerText').textContent = `নতুন ভার্সন ${u.version} এসেছে।`;
    $('#bannerBtn').textContent = 'ডাউনলোড করুন';
    $('#bannerBtn').onclick = () => api.invoke('app:openReleases');
  } else {
    $('#bannerText').textContent = `নতুন ভার্সন ${u.version} প্রস্তুত।`;
    $('#bannerBtn').textContent = 'রিস্টার্ট করে আপডেট করুন';
    $('#bannerBtn').onclick = () => api.invoke('app:installUpdate');
  }
}

// ---------- শুরু ----------
(async () => {
  const info = await api.invoke('app:info');
  $('#who').textContent = `${info.session ? info.session.name : ''} · ভার্সন ${info.version}`;
  showUpdate(info.update);
  state = await api.invoke('admin:get');
  render();
})();
api.on('admin:state', (s) => { state = s; render(); });
api.on('admin:update', showUpdate);
setInterval(() => {
  // সময়ের সাথে "ডাকছেন…" → "উত্তর দেয়নি" বদলানোর জন্য
  if (!document.querySelector('.overlay.show')) render();
}, 5000);
