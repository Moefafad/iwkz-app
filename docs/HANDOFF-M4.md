# Handoff Milestone 3 → Milestone 4: `iwkz-app`

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Branch / Commit Terverifikasi:** `master` @ `99f2b14` (`feat: complete Milestone 3 high-accuracy Qibla finder`)  
**Status Milestone 3:** Selesai, lolos seluruh mechanical gates + 1× review diff lintas-model (`claudeAgent/claude-opus-5-6`), **19 temuan** (0 Critical, 2 High, 9 Medium, 8 Low) telah diperbaiki dalam 1 batch pass & diverifikasi ulang.

---

## 1. Snapshot Milestone 3 (Terverifikasi)

- **Stack & Dependency Baru (Tambahan M3 di atas M2):**
  - `expo-network@~58.0.6` (`src/lib/network.ts` — cek ketat `isInternetReachable === true`; bukan `isConnected` saja)
  - Dev-only: `geomagnetism@0.2.0` (Apache-2.0, oracle WMM2025 untuk unit test deklinasi Berlin — tidak pernah diimpor di runtime)
  - Local Expo Native Module: `modules/qibla-sensor/` (autolinked Android & Apple):
    - **Android (Kotlin):** `Sensor.TYPE_ROTATION_VECTOR` (`SENSOR_DELAY_GAME`) + display rotation remapping (`ROTATION_0/90/180/270`) + tilt 3D `acos(remapped[8])` + `Sensor.TYPE_MAGNETIC_FIELD` (`SENSOR_DELAY_UI`, `onAccuracyChanged` & `onSensorChanged` + stale expiry `2.500 ms`) + `android.hardware.GeomagneticField` sebagai satu-satunya sumber deklinasi True North.
    - **iOS (Swift):** `CLLocationManager` (`trueHeading >= 0`, `headingAccuracy <= 15°`, `desiredAccuracy = kCLLocationAccuracyKilometer`, `headingOrientation` tersinkron ke `UIWindowScene.interfaceOrientation`) + `CMMotionManager` gravity (`tiltDegrees = nil` / fail-closed bila belum tersedia).
    - `modules/qibla-sensor/index.ts` mengimpor `requireOptionalNativeModule` langsung dari `'expo'`.
- **Domain, State Machine & UI (`src/features/qibla/`, `app/(tabs)/qibla.tsx`):**
  - Bearing Masjid Al-Falah Berlin (`52.5256, 13.3563` → Ka'bah `21.422487, 39.826206`): `136.62° ± 0.05°`, jarak `4.133 ± 5 km`, deklinasi WMM2025 Berlin `2026-12-22`: `+5.2° ± 0.3°`.
  - 9 state prioritas ketat: `ERROR_NO_MAGNETOMETER > NEEDS_PERMISSION > LOCATION_OFF > ACQUIRING_LOCATION > CHECKING > TILT_WARNING > NEEDS_CALIBRATION > LIVE_ALIGNED / LIVE_TRACKING`.
  - Timer `CHECKING` `2,5 dtk` baru mulai setelah izin + fix koordinat tersedia; last-known `< 1 jam` untuk start cepat + `getCurrentPositionAsync` (`mayShowUserSettingsDialog: false`, timeout UI `10 dtk`, fix terlambat tetap diterima).
  - Watchdog sensor stale `2,5 dtk` menurunkan `LIVE_*` saat sensor diam; histeresis alignment `<= 3° / > 5°`, histeresis tilt `> 25° / <= 23°`, hold pemulihan kalibrasi `400 ms`.
  - Kanal heading 60fps `subscribeHeading` langsung menggerakkan `Animated.View` + `useSharedValue` (seed awal `-heading`, unwrap `359°↔0°`, `withTiming` 90ms / instan saat `reducedMotion`) dengan SVG dial `React.memo` dan counter-rotation kartu mata angin & ikon Ka'bah terikat pada shared value yang sama.
  - Tanpa dial/panah statis pada `ERROR_NO_MAGNETOMETER`, `NEEDS_PERMISSION`, `LOCATION_OFF`, `ACQUIRING_LOCATION`, `CHECKING`, maupun saat `headingDeg === null` (mis. `NEEDS_CALIBRATION` timeout).
  - Haptic success `1×` (cooldown `3 dtk`) & `announceForAccessibility` throttled `<= 1×/2 dtk` (dipause saat `CalibrationSheet` terbuka).
  - i18n `id`, `en`, `de`: **241 leaf keys** simetris, 0 string kosong, 0 emoji.
- **Ringkasan Review Lintas-Model (`claudeAgent/claude-opus-5-6`):**
  - 19 temuan diperbaiki: **H1** (tanpa dial statis north-up saat `headingDeg === null`), **H2** (`mayShowUserSettingsDialog: false` cegah loop dialog Android), **M1** (tolak izin pertama tidak langsung lempar ke Settings), **M2** (watchdog stale `2,5 dtk` JS + Android magnetometer), **M3** (listener `AppState` `'focus'` Android untuk toggle GPS Quick Settings), **M4** (seed awal `-heading` + counter-rotation tanpa wobble), **M5** (stream `subscribeHeading` + `React.memo` SVG + quantized React commits), **M6** (tilt hysteresis `25°/23°`, hold kalibrasi `400 ms`, cooldown announce aligned `2 dtk`), **M7** (iOS tilt fail-closed `nil` + JS guard `NaN/null`), **M8** (`headingOrientation` iPad landscape), **M9** (fixture timeout `headingDeg: null` + persisted `useSharedValue` mock + assert rotasi), **L1–L8** (late GPS fix, reset `calibrationRetries`, pill `Kalibrasi` hanya saat `coords !== null`, pisah `hardwareProbeError`, `suppressAnnouncements` + announce warning, catch rejections, `kCLLocationAccuracyKilometer`, import dari `'expo'`).
  - Perbaikan tambahan pasca-review: auto-reset `sheetOpen` inline saat `!canCalibrate` agar `CalibrationSheet` & mute announcement tidak tersangkut.
- **Verification Gates Terakhir:**
  - `npx.cmd tsc --noEmit`: PASS (`0` error)
  - `npm.cmd run lint`: PASS (`0` error, `0` warning)
  - `npm.cmd test -- --ci`: PASS (`13/13` suite, **`203/203` test**) — pasca edit inline reset di `app/(tabs)/qibla.tsx`, `QiblaScreen.test.tsx` diverifikasi ulang **`33/33` test** PASS
  - `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts src/features/qibla/__tests__/qiblaMath.test.ts --ci`: PASS (`2/2` suite, **`33/33` test**)
  - `npx.cmd expo config --type public --json`: PASS (`allowBackup: false`, 7 izin disetujui, 8 `blockedPermissions` utuh tanpa `USE_EXACT_ALARM` / `ACCESS_BACKGROUND_LOCATION`)
  - `npx.cmd expo-modules-autolinking resolve -p android --json` & `-p apple --json`: PASS (`de.iwkz.qiblasensor.QiblaSensorModule` & `QiblaSensor/QiblaSensorModule`)
  - Static hygiene (`index.ts`, `app/`, `src/`, `plugins/`, `modules/`): `reverseGeocodeAsync`, `@react-native-community/netinfo`, `USE_EXACT_ALARM`, `ACCESS_BACKGROUND_LOCATION`, `bypassDnd: true`, `allowBackup: true` = **`0` hit**
- **Catatan Toolchain & Runtime:**
  - Windows PowerShell memblokir `npm.ps1` → **selalu gunakan `npm.cmd` / `npx.cmd`**, pisahkan perintah dengan `;`.
  - `jest.config.js` mengecualikan `\\.d\\.ts$` di `testPathIgnorePatterns` agar `geomagnetism.d.ts` tidak dianggap test suite.
  - `jest.setup.ts` mengganti `react-native-reanimated/mock` bawaan SDK 58 (yang gagal inisialisasi native Worklets / `setCSSEventHandler` di Jest) dengan mock ringan yang mempersist `useSharedValue` via `React.useRef`.
  - Uji perangkat fisik masih wajib untuk: build native Kotlin/Swift (`expo prebuild` / EAS dev build), akurasi sensor & rotasi 60fps UI-thread, layout `DE` `360dp` + font `1.35×`, kontras Light/Dark, iPad landscape, dan offline/online Google Qibla Finder.

---

## 2. Ruang Lingkup Milestone 4 — Al-Qur'an Offline (`expo-sqlite` + FTS5)

Acuan wajib: `docs/PRD.md` (§2.2, §3.3, §5.3, §5.5) dan `docs/DESIGN.md` (§3, §4, §5, §6.3, §6.4, §7).

1. **Dependencies & Config Plugin:**
   - Pasang `expo-sqlite` (`enableFTS: true`) dan `@shopify/flash-list` via `npx.cmd expo install`.
   - Verifikasi `app.json` tetap `android.allowBackup: false` (melindungi `user.db`, Art. 9 DSGVO) dan 8 `blockedPermissions` utuh.
2. **Pipeline Build Data (`scripts/build-quran-db.ts` & `scripts/SOURCES.md`):**
   - Input utama: **Tanzil XML (`quran-uthmani.xml`)** + metadata **`quran-data.xml`** (CC BY 3.0) + 3 terjemahan Tanzil (`id.indonesian`, `en.sahih`, `de.bubenheim`).
   - Catat SHA-256 file mentah & lisensi di `scripts/SOURCES.md`.
   - **Anti-duplikasi Bismillah:** simpan `text_uthmani` verbatim + `bismillah_prefix_len` (menerima tepat 2 varian resmi Tanzil v1.1 termasuk tasydid Surah 95 & 97 bila `.txt` dipakai; `assert(matchedBismillahCount === 112)`).
   - Output **`assets/db/quran_v1.db`** (`PRAGMA journal_mode=DELETE;`, target ukuran `<= 14 MB`, 114 surah / `6.236` ayat, tabel `surahs`, `ayahs`, `ayahs_fts` FTS5 — evaluasi `trigram` vs `unicode61`, `meta`).
3. **Arsitektur Dual SQLite (`src/features/quran/` & `src/lib/db.ts`):**
   - `quran_v1.db` dibuka read-only (`PRAGMA query_only=ON;`), mendukung mekanisme upgrade berversi (`quran_v1.db` → `quran_v2.db`) setelah verifikasi `schema_version` + `COUNT(*) === 6236` lalu hapus file lama.
   - `user.db` terpisah (`PRAGMA journal_mode=WAL;`) menyimpan `bookmarks` dan `reading_progress` (tidak pernah terhapus saat upgrade DB konten).
   - **Sanitasi FTS5:** escape karakter khusus (`"`, `(`, `)`, `*`, `-`, `:`, operator `AND`/`OR`/`NOT`), filter hanya pada kolom terjemahan aktif; target latensi offline `<= 200 ms`.
4. **UI Al-Qur'an (`app/(tabs)/quran.tsx` & `app/quran/[surahId].tsx`):**
   - **Daftar Surah & Bookmark (`app/(tabs)/quran.tsx`):** banner `"Terakhir Dibaca"` (bila ada), search bar `minHeight: 48dp`, segmented control `Surah (114)` | `Bookmark (N)`, `FlashList` baris surah (`minHeight: 68dp`, Arab `ScheherazadeNew_400Regular` `22/44`), empty states ramah, footer atribusi ringkas `Tanzil Project (CC BY 3.0)`.
   - **Reader (`app/quran/[surahId].tsx`):** header sticky (`Back` `48×48dp`, sub ringkas `1 · 7 ayat` / `DE: 1 · 7 Verse`, trigger tunggal `Reading Options` → `BottomSheet` pilihan `ID` / `EN` / `DE` / `Arab saja` & ukuran `S/M/L/XL`), banner Bismillah terpisah untuk 112 surah (Surah 1 tanpa duplikat, Surah 9 tanpa Bismillah).
   - **Kontrak Tipografi Arab Utsmani:** `ScheherazadeNew_400Regular`, `lineHeight` absolut **`52 / 60 / 68 / 80`**, `paddingVertical: 8`, `includeFontPadding: true`, `textAlign: 'right'`, `writingDirection: 'rtl'`, `allowFontScaling={false}`. Natural text wrapping (uji **Al-Baqarah 2:282**), tanpa `numberOfLines` / fixed height / nested `<Text>` per kata.
   - **Footer Reader:** 2 tombol `minHeight: 48dp` (`← Surah Sebelumnya` | `Surah Berikutnya →`), tanpa atribusi di tengah.
   - Pastikan layar `Tentang & Lisensi` (`app/settings.tsx`) tetap memuat **blok copyright penuh Tanzil Project (`tanzil.net`, CC BY 3.0)**.
5. **Testing & Review Milestone 4:**
   - Unit tests: total `6.236` ayat, integritas Surah `1`, `2`, `9`, `27:30`, `95`, `97`, pencarian `"sabar"` / `"patience"` / `"Geduld"` + input karakter khusus FTS5, simulasi upgrade `quran_v1.db` → `quran_v2.db` mempertahankan `bookmarks` & `reading_progress`.
   - RNTL tests: daftar Surah, pencarian & empty states, segmented Bookmark, Reader `Al-Fatihah` / `At-Tawbah` / `Al-Baqarah 2:282`, BottomSheet opsi baca, bookmark & tandai terakhir dibaca, tombol prev/next, ketahanan `DE`.
   - Mechanical gates (`tsc`, `lint` 0 warning, `jest --ci`, `expo config`, static hygiene `0` hit) + 1× review diff lintas-model + batch fix.

---

## 3. Input Eksternal Masih Terbuka (Non-Blocking untuk Dev, Wajib Sebelum Rilis)

1. Ekspor 2 tabel NocoDB `IWKZ-Dev` (`normal` 365 + `leap` 366 + Hijri) & waktu resmi PDF `24.10`/`25.10` (`dataStatus`: `verified-sample-bootstrap`).
2. Konfirmasi pengurus IWKZ atas `FRIDAY_SERVICE_DURATION_MINUTES = 45` (`src/features/prayer/resolveIwkzBerlinDay.ts`).
3. Data § 5 DDG Impressum (`Vorstand`, `Registergericht`, `VR-Nummer` — saat ini `TBD`).
4. Audio `adhan_short.mp3` final (saat ini placeholder tone 2,0 dtk; ganti rekaman muadzin Masjid Al-Falah IWKZ atau CC0 ≤ 30 dtk).
5. Konfirmasi tertulis redistribusi terjemahan pihak ketiga (`id.indonesian`, `en.sahih`, `de.bubenheim`) bila diperlukan di luar lisensi Tanzil.
6. Verifikasi perangkat fisik Android & iOS untuk: headless WorkManager top-up (`adb`), airplane-mode 14 hari, small icon `ic_notification`, audio `prayer-adhan-v1`, build native `modules/qibla-sensor` (akurasi True North, dial 60fps UI-thread, iPad landscape), serta uji `DE` `360dp` + font `1.35×`.
