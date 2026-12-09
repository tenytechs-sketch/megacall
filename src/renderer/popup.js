const api = window.megacall;
const $ = (s) => document.querySelector(s);

let call = null;
let soundTimer = null;
let autoCloseTimer = null;
let audioCtx = null;

// ডিং-ডং শব্দ (কোনো অডিও ফাইল লাগে না)
function dingDong() {
  try {
    audioCtx = audioCtx || new AudioContext();
    const now = audioCtx.currentTime;
    [[880, 0], [660, 0.35]].forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.5, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.9);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 1);
    });
  } catch (_) {}
}
function startSound() {
  stopSound();
  dingDong();
  soundTimer = setInterval(dingDong, 2500);
  setTimeout(stopSound, 45 * 1000);   // ৪৫ সেকেন্ড পর শব্দ বন্ধ, পপআপ থাকবে
}
function stopSound() { clearInterval(soundTimer); soundTimer = null; }

function show(data) {
  if (!data) return;
  call = data;
  $('#photo').src = data.photo ? `../../assets/callers/${data.photo}` : '../../assets/icon.png';
  $('#name').textContent = data.fromName;
  $('#title').textContent = data.title || '';
  $('#msg').textContent = 'আপনাকে তার রুমে ডেকেছেন';
  $('#time').textContent = new Date(data.ts).toLocaleTimeString('bn-BD', { hour: 'numeric', minute: '2-digit' });
  $('#go').disabled = false;
  $('#go').textContent = 'আসছি ✓';
  $('#note').textContent = '';
  startSound();
  clearTimeout(autoCloseTimer);
  autoCloseTimer = setTimeout(() => api.invoke('popup:close'), 3 * 60 * 1000);
}

$('#go').onclick = async () => {
  if (!call) return;
  stopSound();
  $('#go').disabled = true;
  $('#go').textContent = 'জানানো হচ্ছে…';
  const r = await api.invoke('popup:coming', call.id);
  if (r && r.ok) {
    $('#go').textContent = 'জানানো হয়েছে ✓';
    setTimeout(() => api.invoke('popup:close'), 1200);
  } else {
    $('#go').disabled = false;
    $('#go').textContent = 'আসছি ✓';
    $('#note').textContent = (r && r.error) || 'পাঠানো যায়নি, আবার চাপুন';
  }
};

api.on('popup:update', show);
api.on('popup:end', () => {
  stopSound();
  $('#go').disabled = true;
  $('#note').textContent = 'কলটি বাতিল করা হয়েছে';
  setTimeout(() => api.invoke('popup:close'), 2500);
});

api.invoke('popup:data').then(show);
