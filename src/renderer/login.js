const form = document.getElementById('form');
const err = document.getElementById('err');
const btn = document.getElementById('btn');

window.megacall.invoke('auth:message').then((m) => { if (m) err.textContent = m; });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  btn.disabled = true;
  btn.textContent = 'লগইন হচ্ছে…';
  const res = await window.megacall.invoke('auth:login', {
    username: document.getElementById('u').value,
    password: document.getElementById('p').value
  });
  if (!res || !res.ok) {
    err.textContent = (res && res.error) || 'লগইন হয়নি';
    btn.disabled = false;
    btn.textContent = 'লগইন';
  }
  // সফল হলে main process এই উইন্ডো বন্ধ করে দেবে
});
