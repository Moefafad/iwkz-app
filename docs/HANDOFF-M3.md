# Handoff Milestone 2 → Milestone 3: `iwkz-app`

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Branch / Commit Terverifikasi:** `master` @ `23adff7` (`feat: complete Milestone 2 offline notifications and foreground Auto GPS`)  
**Status Milestone 2:** Selesai, lolos seluruh mechanical gates + 1× review diff lintas-model (`claudeAgent/claude-opus-5-6`), 13 temuan (1 Critical, 3 High, 4 Medium, 5 Low) telah diperbaiki & diverifikasi ulang.

---

## 1. Snapshot Milestone 2 (Terverifikasi)

- **Stack & Versi Terpasang (Tambahan M2 di atas M1):**
  - Expo SDK `58.1.4` (`react-native@0.88.2`, `react@19.3.0`, `react-dom@^19.3.0`)
  - `react-native-notify-kit@10.11.0` (pinned eksak, New Architecture `NotifeeSpec`)
  - `expo-background-task@~58.0.15` + `expo-task-manager@~58.0.16`
  - `expo-location@~58.0.24` (foreground only)
  - Bundle entry dipindahkan ke `index.ts` → `src/features/prayer/notifications/registerHeadless.ts` → `expo-router/entry` agar registrasi headless berjalan sebelum route tree lazy di-mount.
  - Plugin lokal `plugins/with-adhan-sound.ts` (`withDangerousMod` → `res/raw/adhan_short.mp3` + merge idempoten `res/raw/keep.xml`).
  - Plugin `react-native-notify-kit` mengonfigurasi `android.icons` (`ic_notification` dari `./assets/android-icon-monochrome.png`, `type: 'small'`).
  - i18n `id`, `en`, `de`: **186 leaf keys** simetris, 0 string kosong, 0 emoji.
- **Verification Gates Terakhir:**
  - `npx.cmd tsc --noEmit`: PASS (0 error)
  - `npm.cmd run lint`: PASS (0 error, 0 warning)
  - `npm.cmd test -- --ci`: PASS (9/9 suite, **102/102 test**)
  - `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts src/features/prayer/notifications/__tests__/planner.test.ts src/features/prayer/notifications/__tests__/schedulerController.test.ts --ci`: PASS (3/3 suite, **48/48 test**)
  - `npx.cmd expo config --type public --json`: PASS (`allowBackup: false`, 7 izin disetujui, 8 `blockedPermissions` termasuk `ACCESS_NOTIFICATION_POLICY`, `ACCESS_BACKGROUND_LOCATION`, `USE_EXACT_ALARM`)
  - Static hygiene (`index.ts`, `app/`, `src/`, `plugins/`): `reverseGeocodeAsync`, `@react-native-community/netinfo`, `USE_EXACT_ALARM`, `ACCESS_BACKGROUND_LOCATION`, `bypassDnd: true`, `allowBackup: true` = **0 hit**
- **Catatan Penting Toolchain & Perilaku Runtime:**
  - Windows PowerShell memblokir `npm.ps1` → **selalu gunakan `npm.cmd` / `npx.cmd`**.
  - `expo-background-task` (Android WorkManager) menetapkan `NetworkType.CONNECTED` di library; perangkat yang terus-menerus offline mengandalkan safeguard trigger `iwkz-prayer:safeguard` di akhir jendela (tambahkan skenario offline pada uji perangkat fisik 14 hari).
  - Jest berjalan sebagai `Platform.OS = 'ios'` secara default; test perilaku Android (`exactAlarm`, `batteryOptimizationEnabled`) perlu override `Platform.OS = 'android'` dan mengembalikannya di `afterEach`.
  - `__mocks__/react-native-notify-kit.ts` dipakai (bukan `jest-mock` bawaan library karena tidak menyediakan `openAlarmPermissionSettings` dan memakai sintaks ESM).
  - `getDeviceTimeZone()` berada di `src/features/prayer/berlinTime.ts`; mode `iwkz-berlin` tetap mengabaikannya agar aman di `TZ=Asia/Jakarta`, sementara mode `adhan-fallback` dan pengecekan polar GPS memakainya.

---

## 2. Ruang Lingkup Milestone 3 — Kiblat Finder (Strict High-Accuracy Only)

Acuan wajib: `docs/PRD.md` (§2.2, §3.2) dan `docs/DESIGN.md` (§6.2, §7).

1. **Dependency & Deteksi Konektivitas Jujur:**
   - Pasang `expo-network` (via `npx.cmd expo install expo-network`) dan cek `getNetworkStateAsync().isInternetReachable === true`.
   - **`@react-native-community/netinfo` DILARANG keras** (default reachability ping `clients3.google.com/generate_204`).
   - **`reverseGeocodeAsync` dan `ACCESS_BACKGROUND_LOCATION` tetap DILARANG.**
2. **Local Expo Native Module (`modules/qibla-sensor`):**
   - **Android (Kotlin):** `Sensor.TYPE_ROTATION_VECTOR` (`getRotationMatrixFromVector` + `getOrientation` → azimuth terkompensasi kemiringan + `headingAccuracy`), listener `Sensor.TYPE_MAGNETIC_FIELD` terpisah khusus `SENSOR_STATUS_ACCURACY_*` dan magnitudo medan magnet (`µT`), serta `android.hardware.GeomagneticField` sebagai **satu-satunya sumber deklinasi True North** (tanpa koreksi deklinasi ganda!).
   - **Gerbang numerik Android:** `magAccuracy >= SENSOR_STATUS_ACCURACY_MEDIUM (2)` (ideal `HIGH = 3`), medan magnet `25–75 µT` (Berlin `~50 µT`), kemiringan dari bidang datar `<= 25°`.
   - **iOS (Swift, siap porting):** `CLLocationManager` heading dengan `trueHeading >= 0` dan `headingAccuracy <= 15°`.
   - Hentikan seluruh sensor segera saat pengguna pindah tab (`useFocusEffect`/blur) atau app masuk background (`AppState`).
3. **Matematika Bearing, Jarak & Deklinasi (`src/features/qibla/`):**
   - Target Ka'bah: `21.422487° N, 39.826206° E`.
   - Masjid Al-Falah Berlin (`52.5256° N, 13.3563° E`) → bearing **`136.62° ± 0.05°`** (`ID: 136,6° SE`, `EN: 136.6° SE`, `DE: 136,6° SO`), jarak **`4.133 ± 5 km`**.
   - Validasi deklinasi offline Berlin (`2026-12-22`) terhadap WMM2025: **`+5.2° ± 0.3°`** (single declination source).
4. **State Machine Prioritas Ketat (9 State):**
   - Urutan evaluasi: `ERROR_NO_MAGNETOMETER > NEEDS_PERMISSION > LOCATION_OFF > ACQUIRING_LOCATION > CHECKING > TILT_WARNING > NEEDS_CALIBRATION > LIVE_ALIGNED / LIVE_TRACKING`.
   - Timer `CHECKING` **2,5 detik** baru dimulai setelah izin & fix koordinat tersedia (timeout lokasi **10 dtk**, boleh pakai last-known fix `< 1 jam` untuk start cepat sambil memperbarui).
   - **Histeresis alignment:** masuk `LIVE_ALIGNED` pada `<= 3°`, keluar pada `> 5°`; haptic success **1×** saat masuk + cooldown 3 detik.
   - **Dilarang keras** menampilkan panah kompas statis, arah manual, atau status hijau saat hardware/izin/lokasi/kemiringan/akurasi tidak valid.
   - Fallback tombol `"Buka Google Qibla Finder (Online)"` (`https://qiblafinder.withgoogle.com`, tangani error browser) aktif **hanya** saat `isInternetReachable === true`; saat offline disabled memakai token `disabledBg`/`disabledText` + catatan `"Memerlukan koneksi internet"`.
5. **UI Tab Kiblat (`app/(tabs)/qibla.tsx`) & Aksesibilitas:**
   - **Model mental tunggal:** indeks segitiga atas tetap pada ponsel (`12 o'clock`) + **dial melingkar berputar penuh** mengikuti `-heading` (Reanimated UI thread 60fps, transisi `359°↔0°` tanpa putar balik 358°) membawa label mata angin lokal (`ID: U/T/S/B`, `EN: N/E/S/W`, `DE: N/O/S/W`) dan ikon Ka'bah tertanam pada sudut bearing Kiblat.
   - Instruksi dinamis (`"Putar ke kanan X°"` / `"Putar ke kiri X°"`) + `AccessibilityInfo.announceForAccessibility` throttled maksimal **1× / 2 detik** + 1× saat tepat.
   - Label readout eksplisit (`"Bearing Kiblat: 136,6° SE"`), tombol pill `"Kalibrasi"` (`minHeight: 48dp`), footer `Info` netral saat sehat, ketahanan `DE` lebar `360dp` + font scale `1.35×`.
6. **Testing & Review Milestone 3:**
   - Unit tests: bearing & distance Berlin (`136.62°`, `4,133 km`), WMM declination (`+5.2° ± 0.3°`), `0°` Utara magnetik valid, shortest-angle wraparound `359°↔1°`, histeresis `<= 3° / > 5°`, seluruh prioritas state machine + `CHECKING` 2,5 dtk + `expo-network` offline gate.
   - RNTL tests: matrix state error/loading/calibration/tilt/live/aligned (memastikan dial absen pada state error/permission/location-off, tombol online disabled saat offline, sensor pause saat blur/background).
   - Mechanical gates (`tsc`, `lint` 0 warning, `jest --ci`, `expo config`, static hygiene termasuk 0 `netinfo`/`reverseGeocodeAsync`/`USE_EXACT_ALARM`) + 1× review diff lintas-model (`codex/gpt-6.3-astra` atau `claudeAgent/claude-opus-5-6`) + batch fix.

---

## 3. Input Eksternal Masih Terbuka (Non-Blocking untuk Dev, Wajib Sebelum Rilis)

1. Ekspor 2 tabel NocoDB `IWKZ-Dev` (`normal` 365 + `leap` 366 + Hijri) & waktu resmi PDF `24.10`/`25.10` (`dataStatus` saat ini: `verified-sample-bootstrap`).
2. Konfirmasi pengurus IWKZ atas `FRIDAY_SERVICE_DURATION_MINUTES = 45` (`src/features/prayer/resolveIwkzBerlinDay.ts`).
3. Data § 5 DDG Impressum (`Vorstand`, `Registergericht`, `VR-Nummer` — saat ini `TBD`).
4. Audio `adhan_short.mp3` final (saat ini memakai placeholder tone lembut 2,0 dtk — dikonfirmasi pengguna untuk dipakai sampai pra-rilis; ganti dengan rekaman muadzin Masjid Al-Falah IWKZ atau CC0 ≤ 30 dtk).
5. Verifikasi perangkat fisik Android untuk: headless WorkManager top-up (`adb`), airplane-mode 14 hari, small icon `ic_notification`, dan suara Adzan channel `prayer-adhan-v1`.
