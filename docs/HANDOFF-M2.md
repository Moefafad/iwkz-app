# Handoff Milestone 1 → Milestone 2: `iwkz-app`

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Branch / Commit Terverifikasi:** `master` @ `1299b8b` (`feat: complete Milestone 1 scaffold, theme/i18n, settings, and Berlin prayer engine`)  
**Status Milestone 1:** Selesai, lolos seluruh mechanical gates + 1× review diff lintas-model (`codex/gpt-6.3-astra`), 0 Critical, 14 temuan High/Med/Low telah diperbaiki & diverifikasi ulang.

---

## 1. Snapshot Milestone 1 (Terverifikasi)

- **Stack & Versi Terpasang:**
  - Expo SDK `58.1.4` (`react-native@0.88.2`, `react@19.3.0`, `react-dom@19.3.0` pinned)
  - `expo-router@~58.1.1` (routes di `app/` sesuai PRD §5.1)
  - `nativewind@4.2.7` + `tailwindcss@3.4.19` + `global.css` (`:root` / `.dark` tokens)
  - `react-native-mmkv@4.3.2` + `react-native-nitro-modules@0.37.2` + `zustand@5.1.1`
  - `i18next@27.2.16` (`createInstance()`, tanpa `compatibilityJSON`) + `react-i18next@18.0.4` (`id`, `en`, `de`, 148 leaf keys simetris)
  - `adhan@4.4.6`, `zod@4.6.7`, `lucide-react-native@1.95.0`
  - Dev/Test: `jest@30.5.2`, `jest-expo@58.0.17`, `@testing-library/react-native@14.1.1`, `babel-preset-expo@~58.0.31`, `eslint-config-expo@58.0.4`, `typescript@~6.0.3`, `tsx@4.23.16`
- **Verification Gates Terakhir:**
  - `npx.cmd tsc --noEmit`: PASS (0 error)
  - `npm.cmd run lint`: PASS (0 error, 0 warning)
  - `npm.cmd test -- --ci`: PASS (4 suite, 38/38 test)
  - `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts --ci`: PASS (22/22)
  - Static hygiene: `reverseGeocodeAsync`/`netinfo` = 0 hit, `android.allowBackup: false`, 8 `blockedPermissions`
- **Catatan Penting Toolchain & Pitfalls:**
  - Windows PowerShell memblokir `npm.ps1` → **selalu gunakan `npm.cmd` / `npx.cmd`**.
  - `lucide-react-native` di Jest dipetakan ke CJS build via `jest.config.js` `moduleNameMapper`.
  - `react-dom@19.3.0` di-pin agar cocok dengan `react@19.3.0` (menghindari ERESOLVE `@radix-ui/*` di `expo-router`).
  - `zod@4.6.7`: gunakan `z.record(z.string(), Schema)` (2 argumen).
  - `react-native-mmkv` v4: API `.remove(key)` (bukan `.delete(key)`), mock di `__mocks__/react-native-mmkv.ts`.
  - `app/(tabs)/index.tsx`: `resolveAdhanFallbackDay(...)` mengembalikan `ResolvedPrayerDay | null` (guard lintang kutub seperti Tromsø 69.65°N). `sourceLabel` diturunkan dari `today.source` aktual. Highlight baris dibandingkan via `epochMs`.
  - `src/features/settings/store.ts`: `sanitizePersistedSettings` terpasang di `persist.merge` (mengamankan `terbit` agar tidak pernah `'adhan'`, membulatkan koordinat 2 desimal).

---

## 2. Ruang Lingkup Milestone 2 — Notifikasi Offline & Auto GPS

1. **Abstraksi Notifikasi (`NotificationScheduler`) & `react-native-notify-kit`:**
   - Pasang & verifikasi `react-native-notify-kit` (pin versi eksak, cek kompatibilitas Expo SDK 58 + New Architecture) dan `expo-background-task` (plus `expo-task-manager` jika diperlukan oleh Expo 58).
   - Bungkus seluruh API library di balik satu interface `NotificationScheduler` (`src/features/prayer/notifications/`).
   - 4 channel Android berversi (tidak berubah setelah dibuat):
     - `prayer-adhan-v1` (Importance `HIGH`, `sound: 'adhan_short'`)
     - `prayer-standard-v1` (Importance `HIGH`, default system sound)
     - `prayer-silent-v1` (Importance `LOW`/`DEFAULT`, tanpa suara)
     - `prayer-reminder-v1` (Importance `DEFAULT`, pengingat `10`/`15` menit sebelum waktu sholat)
   - Trigger budget **`<= 45` pending triggers** (di bawah limit 50): hitung jumlah hari jendela dinamis sesuai slot aktif + selalu jadwalkan **1 trigger pengaman di akhir jendela** (*"Buka IWKZ App untuk melanjutkan notifikasi Adzan"*).
   - Top-up otomatis harian via **`expo-background-task`** + re-sync saat app kembali ke `AppState === 'active'`, ganti jadwal/alert/pre-reminder/lokasi, atau ganti bahasa.
   - Hormati mode Silent / Do Not Disturb OS (v1 tidak pernah mem-bypass DND).
2. **Alur Izin & Android 14+ Denied State:**
   - Minta `POST_NOTIFICATIONS` (Android 13+) & cek `SCHEDULE_EXACT_ALARM` (Android 12+/14+ default denied pada instalasi baru) pada aktivasi **pertama** alert apa pun (`Adzan`, `Standar`, maupun pre-reminder).
   - Jika `SCHEDULE_EXACT_ALARM` ditolak/dicabut → degradasi aman ke inexact alarm + tampilkan banner persisten di tab `Jadwal` dengan tombol pintasan ke Settings izin OS; cek ulang izin setiap kembali ke foreground.
   - Hubungkan baris status izin (`Izin Notifikasi`, `Alarm Tepat Waktu`, `Optimalisasi Baterai`) dan tombol `"Tes Notifikasi"` di `app/settings.tsx`.
3. **Audio Adzan & Config Plugin (`plugins/with-adhan-sound.ts`):**
   - Local Expo `withDangerousMod` config plugin untuk menyalin `assets/audio/adhan_short.mp3` (≤ 30 dtk, lowercase) → `android/app/src/main/res/raw/adhan_short.mp3` + menambahkan `res/raw/keep.xml` bila resource shrinking aktif.
   - Daftarkan plugin di `app.json` + izin manifest `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `VIBRATE` (DILARANG keras `USE_EXACT_ALARM` dan `ACCESS_BACKGROUND_LOCATION`).
   - Pastikan `scripts/SOURCES.md` mencatat status lisensi audio placeholder sementara jika file rekaman IWKZ/CC0 belum tersedia.
4. **Auto GPS Foreground (`expo-location`) + Histeresis 25/30 km:**
   - Pasang `expo-location` (foreground only; **`reverseGeocodeAsync` DILARANG keras**).
   - Hubungkan `resolveEffectivePrayerSource` (`> 30 km` keluar Berlin, `< 25 km` kembali ke Berlin) + `findNearestOfflineCity` (`src/lib/cities-dach.json`) + penyimpanan koordinat terbulatkan 2 desimal via `setLastKnownLocation`.
   - Refresh lokasi saat pengguna memilih `Auto GPS` dan saat app kembali ke foreground; tangani izin ditolak / lokasi OS mati / timeout / polar-day (`null`).
   - Aktifkan kembali chip `Auto GPS` di `app/settings.tsx` (hilangkan `disabled={mode === 'auto'}` setelah wiring selesai) dan perbarui string status `"Milestone 2"` yang sudah hidup.
5. **Testing & Review Milestone 2:**
   - Unit tests: trigger window planner (`<= 45` cap + end-of-window safeguard + Syuruq `terbit` tidak pernah memakai channel `prayer-adhan-v1` + rollover `Isya → Subuh` + DST transition `2026-03-28`/`29` & `2026-10-24`/`25` + `TZ=Asia/Jakarta`), permission denied-state degradation, dan foreground Auto GPS controller (histeresis 25/30 km + city lookup + error paths).
   - RNTL tests: banner `SCHEDULE_EXACT_ALARM` denied di tab `Jadwal`, tombol `"Tes Notifikasi"` & status izin aktual di `Settings`, toggle `Auto GPS` end-to-end.
   - Mechanical gates (`tsc`, `lint` 0 warning, `jest --ci`, `TZ=Asia/Jakarta`, static hygiene tidak ada `reverseGeocodeAsync`/`netinfo`/`USE_EXACT_ALARM`) + 1× review diff lintas-model (`codex/gpt-6.3-astra` atau `claudeAgent/claude-opus-5-6`) + batch fix.

---

## 3. Input Eksternal Masih Terbuka (Non-Blocking untuk Dev, Wajib Sebelum Rilis)

1. Ekspor 2 tabel NocoDB `IWKZ-Dev` (`normal` 365 + `leap` 366 + Hijri) & waktu resmi PDF `24.10`/`25.10` (`dataStatus` saat ini: `verified-sample-bootstrap`).
2. Konfirmasi pengurus IWKZ atas `FRIDAY_SERVICE_DURATION_MINUTES = 45` (`src/features/prayer/resolveIwkzBerlinDay.ts`).
3. Data § 5 DDG Impressum (`Vorstand`, `Registergericht`, `VR-Nummer` — saat ini `TBD`).
4. Audio `adhan_short.mp3` final (rekaman muadzin Masjid Al-Falah IWKZ atau CC0 ≤ 30 dtk).
