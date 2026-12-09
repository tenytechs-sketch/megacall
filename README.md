# MegaCall: সেটআপ গাইড

অফিসের জন্য desktop অ্যাপ। Admin নামে ক্লিক করলে employee-এর স্ক্রিনে admin-এর ছবিসহ পপআপ ওঠে, আর employee "আসছি ✓" চাপলে admin সেটা দেখতে পান।

- **Admin (কল করতে পারবেন):** Md Kamrul Islam (Windows), Md. Mamun Molla (Mac)
- **ট্রে:** PC চালু হলে অ্যাপ নিজে ব্যাকগ্রাউন্ডে চালু হয়ে system tray-তে (Mac-এ menu bar-এ) থাকে। Admin উইন্ডো minimize বা বন্ধ (×) করলেও ট্রে-তে চলে যায়, আইকনে ক্লিক করলে আবার খোলে। পুরো বন্ধ করতে ট্রে আইকনে রাইট-ক্লিক করে "বন্ধ করুন" চাপুন।
- **ফন্ট:** Hind Siliguri (অ্যাপের ভেতরেই আছে)
- **Employee:** সবাই Windows

---

## ধাপ ১: Firebase Rules বসান (একবারই)

1. Firebase Console খুলুন, তারপর **Realtime Database**-এর **Rules** ট্যাবে যান
2. সেখানে যা লেখা আছে সব মুছে দিন
3. এই প্রজেক্টের `firebase/database.rules.json` ফাইলের পুরো লেখা কপি করে পেস্ট করুন
4. **Publish** চাপুন

> এই rules ঠিক করে দেয় যে শুধু Kamrul আর Mamun কল দিতে ও employee যোগ করতে পারবেন।

## ধাপ ২: আপনার PC-তে প্রস্তুতি (একবারই)

1. **Node.js (LTS)** ইনস্টল করুন: https://nodejs.org
2. প্রজেক্ট ফোল্ডারে টার্মিনাল (CMD/PowerShell) খুলে চালান:
   ```
   npm install
   ```

## ধাপ ৩: টেস্ট করুন

```
npm start
```
আপনার admin ইমেইল আর পাসওয়ার্ড দিয়ে লগইন করুন। তারপর **+ Employee যোগ করুন** দিয়ে একজন টেস্ট employee বানান।

টেস্টের জন্য অন্য একটা PC-তে `npm start` চালিয়ে ওই employee-এর ইউজারনেম দিয়ে লগইন করুন। এরপর আপনার অ্যাপ থেকে "ডাকুন" চাপুন, পপআপ আসবে।

## ধাপ ৪: Windows ইনস্টলার বানান

```
npm run dist:win
```
`dist` ফোল্ডারে `MegaCall Setup 1.0.0.exe` তৈরি হবে। প্রতিটা employee-এর PC-তে এটা একবার চালিয়ে লগইন করুন। ব্যস, এরপর PC চালু হলেই অ্যাপ নিজে চালু হবে।

> প্রথমবার Windows "Windows protected your PC" দেখাতে পারে। তখন **More info**, তারপর **Run anyway** চাপুন।

---

## ধাপ ৫: অটো আপডেট চালু করুন (GitHub দিয়ে, ফ্রি)

1. https://github.com-এ অ্যাকাউন্ট খুলে **megacall** নামে একটা **Public** repository বানান
2. দুই জায়গায় `YOUR_GITHUB_USERNAME`-এর জায়গায় আপনার GitHub ইউজারনেম বসান:
   - `package.json`-এর `publish` অংশে
   - `src/config.js`-এর `releasesUrl`-এ
3. প্রজেক্টটা ওই repo-তে push করুন:
   ```
   git init
   git add .
   git commit -m "MegaCall v1.0.0"
   git branch -M main
   git remote add origin https://github.com/YOUR_GITHUB_USERNAME/megacall.git
   git push -u origin main
   git tag v1.0.0
   git push origin v1.0.0
   ```
4. GitHub-এর **Actions** ট্যাবে দেখবেন বিল্ড চলছে (১০–১৫ মিনিট)। শেষ হলে **Releases**-এ Windows `.exe` আর Mac `.dmg` দুটোই পাবেন। Mac অ্যাপের জন্য আপনার Mac লাগবে না, GitHub নিজেই বানিয়ে দেয়।

> **প্রথম ইনস্টলটা Releases থেকে নামানো `.exe` দিয়ে করবেন।** তাহলে পরের আপডেটগুলো ঠিকমতো আসবে।

### প্রতিবার নতুন আপডেট দিতে

1. কোড বদলান
2. `package.json`-এ `"version"` বাড়ান, যেমন `1.0.0` থেকে `1.0.1`
3. চালান:
   ```
   git add .
   git commit -m "v1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```
4. Actions বিল্ড শেষ হলে আপনার অ্যাপে **সবাইকে আপডেট** বাটন চাপুন

Employee-দের অ্যাপ চুপচাপ নতুন ভার্সন নামিয়ে, ইনস্টল করে, আবার চালু হবে। বাটন না চাপলেও প্রতি ৩ ঘণ্টায় আর প্রতিবার PC চালুর সময় অ্যাপ নিজে আপডেট চেক করে।

---

## বসের Mac-এ ইনস্টল

1. Releases থেকে `.dmg` নামান। Apple Silicon (M1/M2/M3/M4) Mac হলে `arm64` লেখা ফাইলটা নিন।
2. খুলে MegaCall অ্যাপটা **Applications**-এ টেনে আনুন
3. প্রথমবার "damaged" বা "can't be opened" দেখালে Terminal-এ একবার চালান:
   ```
   xattr -cr /Applications/MegaCall.app
   ```
4. খুলে Mamun-এর admin ইমেইল দিয়ে লগইন করুন

> Mac অ্যাপ sign করা নেই, তাই নিজে নিজে আপডেট হবে না। নতুন ভার্সন এলে অ্যাপের উপরে **ডাউনলোড করুন** বাটন দেখাবে, সেখান থেকে নামিয়ে আবার Applications-এ বসালেই হবে। Mac-এ পুরোপুরি অটো আপডেট চাইলে Apple Developer অ্যাকাউন্ট ($99/বছর) লাগবে।

---

## দরকারি তথ্য

| কাজ | কোথায় |
|---|---|
| Admin-এর নাম বা ছবি বদলানো | `src/config.js` আর `assets/callers/` |
| নতুন admin যোগ | `src/config.js` + `firebase/database.rules.json` (দুই জায়গায় UID) |
| Employee যোগ, এডিট বা সরানো | অ্যাপের ভেতর থেকেই (আপডেট লাগে না) |
| সরানো employee ফেরত আনা | "সরানো employee" থেকে "আবার চালু করুন" |

- Employee-কে সরালে তার PC-তে অ্যাপ সাথে সাথে লগআউট হয়ে যায়।
- এক মিনিটে "আসছি" না চাপলে admin-এর স্ক্রিনে "উত্তর দেয়নি" দেখায়। Employee-এর পপআপ ৩ মিনিট পর্যন্ত থাকে।
- PC বন্ধ থাকাকালীন যে কল এসেছিল, PC পরে চালু হলে সেটা আর দেখায় না (২ মিনিটের বেশি পুরনো হলে)।
- Employee-এর পাসওয়ার্ড অ্যাপ থেকে বদলানো যায় না। দরকার হলে তাকে সরিয়ে নতুন ইউজারনেম দিয়ে আবার যোগ করুন, অথবা Firebase Console-এর Authentication থেকে ইউজার মুছে দিন।
