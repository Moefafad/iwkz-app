# Checklist QA End-to-End — Milestone 5 (`iwkz-app`)

**Tanggal Audit:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Base Commit:** `master` @ `b05ac81` (`docs: add Milestone 4 to Milestone 5 handoff`; kode M4: `a71f978`)  
**Target Stack:** Expo SDK `58.0.0` (`expo@~58.1.4`), React Native `0.88.2`, React `19.3.0`, AGP `9.2.1`, Kotlin `2.2.0`

---

## 1. Ringkasan Gate Otomatis & Audit Prebuild CNG (Mesin Dev)

| Gate | Perintah / Artefak | Hasil Terverifikasi |
| :--- | :--- | :--- |
| **Expo Doctor** | `npx.cmd --yes expo-doctor --verbose` | **20/20 checks passed** (setelah `newArchEnabled` dihapus dari `app.json`) |
| **Expo Public Config** | `npx.cmd expo config --type public --json` | `allowBackup: false`, 7 izin Android disetujui (5 di `app.json` + 2 dari `expo-location`), **9 `blockedPermissions`** (termasuk `FOREGROUND_SERVICE`), `expo-sqlite` `enableFTS: true`, `ios.infoPlist.ITSAppUsesNonExemptEncryption: false`, `extra.eas.projectId: 9c37bcd6-8450-4ed2-ad26-f7500a6b3450` |
| **EAS Cloud Preview APK (Fase 3)** | Build ID `1416f38d-2658-4990-beb1-bc9dc4546795` (`preview`, commit `f725263`) | **FINISHED** (`versionCode: 1`, `115.9 MB` universal raw / `46.5 MB` download size); `apkanalyzer` + `aapt2` lulus: `allowBackup=false`, 0 dari 9 `blockedPermissions`, `raw/adhan_short` (`16,553` B) & `raw/assets_db_quran_v1` (`7,331,840` B) SHA-256 cocok, `ic_notification` (5 densitas). Smoke test emulator Android 12 (`emulator-5556`): cold launch `2,589 ms`, `0` crash/`SecurityException`, `45` alarm `RTC_WAKEUP`, WorkManager `run -f` lulus idempoten. **QA perangkat fisik Suite A–E masih menunggu.** |
| **CNG Prebuild Android** | `npx.cmd expo prebuild --platform android --clean --no-install` | PASS (`exit 0`); manifest, `res/raw/adhan_short.mp3`, `keep.xml`, `notifykit_keep.xml`, 5× `ic_notification.png`, `gradle.properties`, `settings.gradle` teraudit (folder `android/` dibersihkan & `package.json` dipulihkan) |
| **CNG Prebuild iOS (Dry-Run)** | `expo prebuild --platform ios --clean --no-install` + `expo config --type introspect --json` | Prebuild iOS di-skip di Windows (butuh macOS/Linux/EAS). Introspect PASS: `ITSAppUsesNonExemptEncryption: false`, `NSLocationWhenInUseUsageDescription`, `UIBackgroundModes: ["fetch","processing"]`, `BGTaskSchedulerPermittedIdentifiers`, `expo.sqlite.enableFTS: "true"`, `expo.location.motionActivityEnabled: "false"`, tanpa izin Always/Motion |
| **Autolinking Native** | `expo-modules-autolinking resolve` (Android & Apple) + `react-native-config` | `qibla-sensor` v1.0.0 resolve di Android (`de.iwkz.qiblasensor.QiblaSensorModule`) & Apple (`QiblaSensorModule` / `QiblaSensor.podspec`); 9 paket RN native (`notify-kit`, `mmkv`, `nitro-modules`, `reanimated`, `worklets`, dll.) terdeteksi |
| **Metro Export Android** | `npx.cmd expo export --platform android --output-dir dist-qa-android` | PASS (`exit 0`): `index-394f739809e08134d57cb0b10a8cf4e2.hbc` (`8.1MB`, `4,288` modul, `56` aset), `quran_v1.db` cocok **`7,331,840` byte** (`66588E90...`) |
| **Metro Export iOS** | `npx.cmd expo export --platform ios --output-dir dist-qa-ios` | PASS (`exit 0`): `index-44e0d8167ac2cc3b8386f74897b9825c.hbc` (`8.1MB`, `4,293` modul, `53` aset), `quran_v1.db` cocok **`7,331,840` byte** (`66588E90...`) |
| **Typecheck (`tsc`)** | `npx.cmd tsc --noEmit` | **PASS** (`0` error) |
| **Lint (`eslint`)** | `npm.cmd run lint` | **PASS** (`0` error, `0` warning) |
| **Jest CI** | `npm.cmd test -- --ci` | **PASS** (`19/19` suite, `241/241` test; `1` warning `act(...)` intermiten bawaan pada `VirtualizedList._updateCellsToRender` di `QuranReaderScreen.test.tsx` terlihat pada run awal M5, tidak muncul pada run final) |
| **Timezone `Asia/Jakarta`** | `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts src/features/qibla/__tests__/qiblaMath.test.ts --ci` | **PASS** (`2/2` suite, `33/33` test) |

> **Penting:** Build **EAS Cloud `preview` `.apk` (`1416f38d-2658-4990-beb1-bc9dc4546795`) sudah dikompilasi, diaudit via `apkanalyzer`, dan lulus smoke test emulator Android 12 (`emulator-5556`)**. Build **`production` `.aab`** dan `.ipa` belum dikompilasi (menunggu Blocker eksternal 1–4). **QA perangkat fisik (Suite A–E) termasuk proxy capture A5** tetap menjadi gate otoritatif sebelum rilis publik.

---

## 2. Audit Pre-Delivery UI/UX (`docs/DESIGN.md` §7)

| # | Kriteria §7 | Status Kode | Bukti Kode / Verifikasi | Tindak Lanjut Perangkat Fisik |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Zero emoji sebagai ikon UI (`lucide-react-native`, `strokeWidth={1.75}`) | **PASS (Otomatis)** | `src/__tests__/releaseHygiene.test.ts` AST literal/JSX check (mendeteksi flag & emoji, mengecualikan `©®™` dan komentar) + `i18n.test.ts` (0 emoji di `id`/`en`/`de`); `strokeWidth={1.75}` seragam pada komponen UI (garis SVG dial di `QiblaCompassDial.tsx` dikecualikan) | Cek visual tidak ada fallback glyph kotak/emoji |
| 2 | Touch target `>= 48dp` Android / `>= 44pt` iOS, celah `>= 8dp`, tombol `minHeight: 48` fleksibel | **PASS (Kode)** | `ActionButton.tsx` (`minHeight: 48`, `minWidth: 48`, tanpa fixed height), `IconButton.tsx` (`48×48`), `PrayerRow.tsx` (`minHeight: 56`), `SurahRow.tsx` (`minHeight: 68`), `AyahCard.tsx` (`48×48` Bookmark & `minHeight: 48` Tandai), `quran.tsx` (`minHeight: 48` search & segment), `[surahId].tsx` (`minWidth: 48`, `minHeight: 48` options), `settings.tsx` (`minHeight: 56` permission rows) | Uji ketuk satu tangan di `360×640dp` + TalkBack touch bounds |
| 3 | Kontras teks normal `>= 4.5:1` di Light & Dark (termasuk `disabledBg/Text`, `errorText`, `primaryPressed`) | **PASS (Otomatis)** | `src/__tests__/releaseHygiene.test.ts` menghitung **rasio luminance relatif WCAG 2.1 sebenarnya (`>= 4.5:1`)** untuk seluruh pasangan token `LIGHT_TOKENS`, `DARK_TOKENS`, `HERO_TOKENS.light`, dan `HERO_TOKENS.dark` | Inspeksi visual Light & Dark mode di layar OLED/LCD outdoor |
| 4 | Minimum font `12sp`; custom font per-weight eksplisit & splash ditahan sampai loaded | **PASS (Kode)** | `MIN_FONT_SIZE = 12` & AST check `fontSize` / `<AppText size={...}>` (mendukung spasi/newline/parentheses) = 0 `< 12`; `app/_layout.tsx` memanggil `SplashScreen.preventAutoHideAsync()` lalu `hideAsync()` setelah `fontsLoaded \|\| fontError`; `FONT_FAMILIES` memakai nama per-weight eksplisit | Verifikasi tidak ada flash font sistem (FOUT) & `tabular-nums` Lexend lurus |
| 5 | Arab Utsmani `lineHeight` absolut (`52/60/68/80`), `includeFontPadding: true`, `paddingVertical: 8`; lolos Surah 1, 2:282, 9, 95, 97 | **PASS (Otomatis)** | `ARABIC_PRESETS` & `ARABIC_TEXT_BASE_STYLE` dikunci di `releaseHygiene.test.ts`; `allowFontScaling={false}`; diuji di `bismillah.test.ts`, `quranDatabase.test.ts`, `QuranReaderScreen.test.tsx` | Verifikasi visual harakat atas/bawah (`S`/`M`/`L`/`XL`) & scroll alami Al-Baqarah `2:282` |
| 6 | Jadwal memakai `ScrollView` & `react-native-safe-area-context` (`paddingBottom: 16` tab standar) | **PASS (Kode)** | `app/(tabs)/index.tsx` memakai `SafeAreaView` dari `react-native-safe-area-context` + `ScrollView` dengan `paddingBottom: 16`; AST scanner menolak impor/require/namespace `SafeAreaView` dari `react-native` | Uji gesture navigation bar & notch/cutout di Android 14/15 + iPhone |
| 7 | Uji `360×640dp`, bahasa **`DE`**, skala font **`1.35×`**, dan `reduced-motion` aktif | **Menunggu Perangkat** | `MAX_FONT_SIZE_MULTIPLIER = 1.35`, `numberOfLines={2}` pada judul Reader (`Al-Munaafiqoon`), `flexWrap: 'wrap'` pada badge/chips, dan `useReducedMotion()` pada `QiblaCompassDial.tsx` | Jalankan **Suite E** pada perangkat fisik / emulator `360×640dp` |
| 8 | Kompas single rotating-dial + phone-fixed top index + `announceForAccessibility` throttled `<= 1/2s` | **PASS (Dengan Pengecualian)** | `QiblaCompassDial.tsx` memakai 1 dial berputar `-heading` + indeks atas tetap + `Upright` counter-rotation; `useQiblaController.ts` menerapkan throttle **`2000 ms`** untuk pengumuman `LIVE_TRACKING` & `LIVE_ALIGNED`, sementara peringatan transisi keselamatan `TILT_WARNING` dan `NEEDS_CALIBRATION` diumumkan langsung saat `stateChanged` (pengecualian desain agar pengguna segera tahu arah tidak valid) | Jalankan **Suite D & E5**; pantau apakah osilasi cepat sekitar kemiringan `25°` terasa mengganggu di TalkBack/VoiceOver |
| 9 | Semua tombol ikon-only punya `accessibilityLabel` & `accessibilityState`; warna bukan satu-satunya penanda | **PARTIAL (Kode) / Verifikasi Perangkat** | Kontrol stateful (`ActionButton.tsx`, `AyahCard.tsx`, `quran.tsx`) menetapkan `accessibilityState`; **`IconButton.tsx` saat ini stateless** dan menetapkan `accessibilityRole="button"` + `accessibilityLabel` tanpa `accessibilityState` (bila state `disabled` ditambahkan kelak, wajib pasang `accessibilityState={{ disabled }}`) | Verifikasi pembacaan TalkBack (Android) & VoiceOver (iOS) di **Suite E** |

---

## 3. Checklist Uji Perangkat Fisik (Android Utama + Paritas iOS)

> Gunakan build **`preview` `.apk`** (release-mode JS bundle, tanpa koneksi Metro) untuk Suite A–F agar hasil jaringan, performa 60fps, dan R8/resource shrinking mencerminkan kondisi rilis sesungguhnya.

### Log QA Perangkat Fisik — Google Pixel 6 (`18251FDF600DKP`, Android 17 / API 37, `arm64-v8a`)
Diujikan terhadap binary `preview` `.apk` (`1416f38d-2658-4990-beb1-bc9dc4546795`, commit `f725263`, `1080×2400 @ 420dpi`, `Europe/Berlin`, `MMC56X3X Magnetometer` + `Rotation Vector Sensor`):
- **Lulus di perangkat fisik:** Clean install & cold launch (`WaitTime: 3,049 ms`, cold relaunch pasca `force-stop`: `419 ms`), **`0` crash / `0` `SecurityException`** dengan `FOREGROUND_SERVICE` diblokir; `dumpsys package` (`appId=10334`, `targetSdk=36`, `minSdk=24`, `flags=[ HAS_CODE ALLOW_CLEAR_USER_DATA ]`, tanpa `ALLOW_BACKUP`); `dumpsys netstats` UID `10334` = **`0` byte** *(bukan pengganti proxy capture A5)*; 4 notification channel (`prayer-{adhan,standard,silent,reminder}-v1`) semua `mBypassDnd=false`, `prayer-adhan-v1` → `android.resource://de.iwkz.app/raw/adhan_short`; `45` alarm `RTC_WAKEUP` unik (`2026-12-22 17:38:00` – `2026-12-27 06:11:00`, `0` duplikat, `reason=permission`); **C4** `BackgroundTaskWork` (`INTERNET&TRUSTED&VALIDATED`, latency `+12h`) forced run via `cmd jobscheduler run -f -n androidx.work.systemjobscheduler de.iwkz.app 0` lulus idempoten (`45` unik, `0` error); **A6** `am force-stop` persistensi (`Terakhir Dibaca: Al-Baqara · Ayat 1` + `Bookmark (1)`); **B5 (parsial)** FTS5 `"sabar"` = `Ayat (ID) · 41` instan; **B1/B3 (parsial)** Surah `2:1`–`2:2` `Scheherazade New` & Bismillah terpisah bersih tanpa clipping; **D6** `dumpsys sensorservice` kedua sensor terdaftar `17:03:49 (+)` dan **langsung berhenti `17:03:53 (-)`** saat keluar dari Tab Kiblat; Layar Jadwal, Kiblat (`NEEDS_CALIBRATION` indoor `136,8° SE · 4.126 km`), dan Settings + SIL OFL 1.1 tampil bersih.
- **Temuan bug & batch fix di source (menunggu 1× rebuild EAS `preview` `.apk` untuk re-verifikasi di perangkat):**
  1. **Bug #1 (`SurahRow.tsx`, committed `7f10d31`):** `Pressable` function-valued `style={({ pressed }) => ...}` diabaikan oleh NativeWind v4 / RN 0.88 Fabric sehingga baris surah bertumpuk vertikal tanpa border/background/padding → diganti plain style object (`useState` + `onPressIn`/`onPressOut`) + static AST regression guard di `src/__tests__/releaseHygiene.test.ts`.
  2. **Bug #2 (`app/quran/[surahId].tsx`):** Deep-link `iwkz://quran/27?ayah=30` overscroll ke `27:47`–`27:48` (reproduced 2× di Pixel 6) karena `FlashList` v2 `scrollToIndex` dijalankan sebelum tinggi kartu Arab diukur → ditambah `key={surah.id}`, hapus `initialScrollIndex`, tambah `onScrollBeginDrag` guard + Pass 2/3 re-center pasca-`onLoad` (`+120 ms`).
  3. **Bug #3 (`PrayerRow.tsx` & `app/quran/[surahId].tsx`):** Pada `360×640dp DE 1.35×` (`emulator-5556`), `Sonnenaufgang` terpotong `Sonnenaufgan/g` dan header `Al-Munaafiqoon` menyisakan orphan `n` → `gap: 8`, `minWidth: 0`, `PrayerRow` `15/20` & jam `17/22`, Reader header `paddingHorizontal: 12` & judul `16/22`.
  4. **Bug #4 (`app/(tabs)/_layout.tsx`, `app/settings.tsx`, `app/quran/[surahId].tsx`):** Pada `1.35×` + navigasi 3-tombol Android 12 (`emulator-5556`), label tab `Gebet`/`Qibla`/`Koran` terpotong bawah dan konten scroll masuk ke belakang nav bar 3-tombol terang pada Dark Mode → TabBar `height: 64 + insets.bottom`, `paddingTop: 6`, `paddingBottom: Math.max(insets.bottom, 8)`, `TabLabel lineHeight={20}`, serta `SafeAreaView edges={['top', 'bottom']}` pada `settings.tsx` dan `[surahId].tsx`.
- **Observasi OS Android 17 (`API 37`):** OS otomatis menambahkan izin kompatibilitas `android.permission.ACCESS_LOCAL_NETWORK` (`REVOKE_WHEN_REQUESTED`, `granted=true`) untuk app `targetSdk=36` dengan izin `INTERNET` dari library.
- **Catatan non-blocker:** warning logcat `ImageBackground is deprecated` (bukan dari `app/` atau `src/`), `hard line-wrap` bawaan pada teks verbatim SIL OFL 1.1 di Settings, dan pencarian `"Allah"` mencocokkan Surah `92`/`111` karena normalisasi `h` akhir (`Al-Fatihah` ↔ `Al-Faatiha`).

### Suite A — Mode Pesawat (Offline Penuh) & Proxy Capture Zero-Telemetry
- [ ] **A1.** Instal `.apk` `preview` secara bersih pada perangkat Android dalam **Airplane Mode** (Wi-Fi & seluler mati sejak sebelum first launch).
- [ ] **A2.** Buka **Jadwal** → verifikasi jadwal Berlin tampil, countdown berjalan tiap detik, dan kartu Jumat benar.
- [ ] **A3.** Buka **Kiblat** → tanpa magnetometer menampilkan `ERROR_NO_MAGNETOMETER` dengan tombol Google Qibla Finder **disabled** + teks `"Memerlukan koneksi internet"`; dengan magnetometer + izin + GPS fix menampilkan dial aktif.
- [ ] **A4.** Buka **Al-Qur'an** → muat 114 surah, buka Surah 1, 2, 9, 27, 95, 97, cari `sabar` / `patience` / `Geduld`, simpan bookmark, tandai "Terakhir Dibaca".
- [ ] **A5.** Konfigurasi proxy capture (**Charles / mitmproxy**) pada Wi-Fi lokal (tanpa membuka tautan eksternal Google Qibla Finder / `iwkz.de` / `tanzil.net`): jalankan cold boot + seluruh alur Jadwal, Kiblat, Al-Qur'an, Settings selama 3 menit → konfirmasi **`0` request HTTP/HTTPS** dari `de.iwkz.app`. *(Ini adalah gate otoritatif zero-network.)*
- [x] **A6.** Tutup paksa app dan buka ulang → seluruh pengaturan MMKV (bahasa, tema, ukuran Arab, mode alert) dan `user.db` (bookmark + `reading_progress`) tetap utuh. *(Diverifikasi di Pixel 6 Android 17: `Terakhir Dibaca: Al-Baqara · Ayat 1` + `Bookmark (1)` bertahan pasca `am force-stop`, relaunch `419 ms`.)*

### Suite B — Al-Qur'an Native (`expo-sqlite` FTS5 + `FlashList` v2)
- [ ] **B1.** Verifikasi `ScheherazadeNew_400Regular` ter-render tanpa clipping harakat atas/bawah pada preset **`S` (24/52)**, **`M` (28/60)**, **`L` (32/68)**, dan **`XL` (38/80)**. *(Parsial Pixel 6: preset default `M` bersih tanpa clipping di Surah `2:1`–`2:2`; cek ulang `S`/`L`/`XL` + layout `SurahRow` pasca rebuild.)*
- [x] **B2.** Buka **Al-Baqarah `2:282`** (ayat terpanjang) pada ukuran `XL` di `360dp`: verifikasi natural wrap penuh tanpa teks terpotong atau overlap kartu. *(Diverifikasi di Pixel 6 ukuran `XL` `38/80` dan `emulator-5556` `360×640dp DE 1.35×`: wrap alami penuh, harakat tajam tanpa clipping.)*
- [ ] **B3.** Verifikasi Bismillah: Surah **`1`** (7 ayat, Bismillah = Ayat 1, tanpa banner duplikat), Surah **`2:1`** (banner terpisah + `الٓمٓ`), Surah **`9`** (tanpa banner), Surah **`27:30`** (Bismillah tengah ayat utuh), Surah **`95`** & **`97`** (tanpa Bismillah ganda). *(Surah `1`, `2`, `9`, `95`, `97` terverifikasi di Pixel 6; `27:30` terdampak Bug #2 overscroll → diperbaiki di source, re-verifikasi pasca rebuild.)*
- [ ] **B4.** Uji jump **"Terakhir Dibaca"** dari banner Tab Al-Qur'an ke ayat awal (`2:1`), tengah (`2:255`), dan terakhir pendek (mis. `2:286`, `114:6`) — pastikan kartu target terlihat jelas di atas lipatan layar dan tombol footer tidak terpotong gesture bar. *(Menunggu re-verifikasi Bug #2 pasca rebuild.)*
- [x] **B5.** Uji FTS5 offline: `"sabar"` (ID, 41 hasil), `"patience"` (EN, 18 hasil), `"Geduld"` (DE, 14 hasil), `"Allah"` (paginasi `"Muat Lebih Banyak"`), umlaut `"Gute"` vs `"Güte"`, alias `"Al-Kahfi"` / `"At-Taubah"`, serta input khusus `"sabar (test"` / `OR -` → latensi terasa **`<= 200 ms`** tanpa crash. *(Diverifikasi di Pixel 6 `arm64-v8a`: `"sabar"` ID = **`41`**, `"patience"` EN = **`18`**, `"Geduld"` DE = **`14`**, `"Gute"` DE = **`50 dari 203`**, `"Allah"` ID = **`50 dari 2136`**, `"Al-Kahfi"` = Surah `18`, `"sabar (test"` = empty state bersih `0` crash.)*
- [ ] **B6.** Scroll cepat Surah 2 (286 ayat) dengan `FlashList` v2 → verifikasi kelancaran mendekati 60fps tanpa layar putih/flicker berlebihan.
- [x] **B7.** Tap bookmark beruntun sangat cepat pada 1 ayat & beberapa ayat → tidak ada banner error `saveFailed` / `UNIQUE constraint failed`; restart app → status bookmark konsisten di tab Bookmark & Reader. *(Diverifikasi di Pixel 6: tap 6× cepat pada `2:282` → `0` error SQLite/`UNIQUE`, `0` error UI.)*

### Suite C — Waktu Sholat, Notifikasi & Headless Background Task
- [x] **C1.** Uji **Test Notification** di Settings → notifikasi muncul menggunakan **small icon monokrom `ic_notification`** (bukan kotak putih solid!) dan channel `prayer-adhan-v1` memutar `adhan_short.mp3` (atau `default` bila semua alert non-adzan). *(Diverifikasi di Pixel 6 via `dumpsys notification`: `channel=prayer-adhan-v1`, `icon=0x7f0700b3` `drawable/ic_notification`, `mSound=android.resource://de.iwkz.app/raw/adhan_short`, `mBypassDnd=false`; audio `adhan_short.mp3` dikonfirmasi terdengar oleh pengguna setelah DND/`Transit` dimatikan.)*
- [x] **C2.** Uji **Silent / DND OS**: aktifkan mode Silent atau Do Not Disturb lalu kirim Tes Notifikasi → aplikasi **menghormati** Silent/DND (tidak mem-bypass). *(Diverifikasi di Pixel 6 Android 17: saat mode **`Transit`** / `zen_mode=1` `ZEN_MODE_IMPORTANT_INTERRUPTIONS` aktif, notifikasi `prayer-adhan-v1` `mBypassDnd=false` dicegat tanpa suara; setelah `Transit` dimatikan, suara langsung terdengar.)*
- [x] **C3.** Uji **Android 14+ `SCHEDULE_EXACT_ALARM` denied**: cabut izin *Alarms & Reminders* dari Settings OS → kembali ke app → pastikan banner peringatan persisten tampil, status di Settings berubah `"Ditolak"`, dan sync tetap menjadwalkan fallback inexact tanpa crash. Berikan izin kembali → banner hilang. *(Diverifikasi di Pixel 6 Android 17 via `cmd appops set --uid`: saat `ignore` → banner amber tampil, Settings `Ditolak`, **`45` alarm inexact** `win=+15m..+1h`, `0` crash; saat dikembalikan `allow` → banner hilang, **`45` alarm exact** `win=0, reason=permission`.)*
- [x] **C4.** Uji **Headless WorkManager Top-Up (`expo-background-task`)**:
  ```powershell
  adb shell dumpsys jobscheduler | Select-String -Pattern "de.iwkz.app" -Context 0,5
  adb shell dumpsys alarm | Select-String -Pattern "de.iwkz.app|notifee" -Context 0,3
  ```
  Picu paksa job WorkManager (ganti `<JOB_ID>` dari output `dumpsys`):
  ```powershell
  adb shell cmd jobscheduler run -f de.iwkz.app <JOB_ID>
  ```
  Verifikasi pending trigger tetap `<= 45` dan trigger pengaman (`iwkz-prayer:safeguard`) terpasang. *(Diverifikasi di Pixel 6 Android 17: `cmd jobscheduler run -f -n androidx.work.systemjobscheduler de.iwkz.app 0` lulus, `45` alarm unik `2026-12-22 17:38` – `2026-12-27 06:11` termasuk safeguard, `0` error.)*
- [ ] **C5.** Uji **`BOOT_COMPLETED`**: jadwalkan notifikasi aktif, reboot perangkat fisik, cek ulang `dumpsys alarm` → trigger notifikasi aktif kembali pasca reboot.
- [ ] **C6a — Replenishment 14 Hari (Terkoneksi):** Dengan default 10 notifikasi/hari (5 wajib + 5 pra-sholat) terhadap 44 slot konten (`45 - 1 safeguard`), jendela awal hanya mencakup **~4 hari**. Biarkan perangkat **terkoneksi internet** (memenuhi constraint `NetworkType.CONNECTED` milik `expo-background-task` Android) tanpa membuka app selama > 4 hari hingga 14 hari (atau majukan jam bertahap + picu WorkManager): **wajib** buktikan lewat `adb shell dumpsys alarm` munculnya **timestamp trigger BARU di luar jendela awal** (bukan sekadar trigger lama).
- [ ] **C6b — Exhaustion Permanen Offline & Safeguard:** Dalam **Airplane Mode penuh** selama > 5 hari tanpa pernah online, pastikan trigger pengaman (`iwkz-prayer:safeguard`) berbunyi tepat di akhir jendela awal (~hari ke-4), dan membuka app langsung mengisi ulang jendela berikutnya. *Delta PRD §3.1 yang wajib diputuskan sebelum rilis:* karena `expo-background-task` Android mensyaratkan koneksi, perangkat permanen offline **tidak** melakukan replenishment otomatis tanpa membuka app.
- [ ] **C7.** Uji **Timezone Perangkat `Asia/Jakarta`**: ubah timezone OS ke `Asia/Jakarta` dalam mode `IWKZ Berlin` → pastikan jam & countdown tetap mengikuti `Europe/Berlin`.
- [ ] **C8.** Uji **Auto GPS & Histeresis 25/30 km**: mock GPS di Munich (`48.14, 11.58`) → badge berubah `Auto · Munich` (sumber `adhan-fallback`); mock kembali ke Berlin (`< 25 km`) → kembali ke `Berlin · IWKZ Al-Falah`.

### Suite D — Kiblat Native (`modules/qibla-sensor`)
- [x] **D1.** Kalibrasi & akurasi True North di luar ruangan (jauh dari mobil/besi): bandingkan bearing Berlin (`136,6° SE/SO`) terhadap kompas referensi / Google Qibla Finder (deviasi target `<= 5°`). *(Dikonfirmasi lulus oleh pengguna di perangkat fisik Pixel 6 Android 17.)*
- [x] **D2.** Rotasi dial 60fps di UI thread + uji putaran melewati Utara (`359° ↔ 0°`): dial tidak boleh berputar balik `358°`. *(Dikonfirmasi lulus oleh pengguna di Pixel 6.)*
- [x] **D3.** Uji kemiringan `> 25°` → dial meredup + banner amber `"Letakkan ponsel mendatar"`; kembalikan datar → dial kembali aktif. *(Dikonfirmasi lulus oleh pengguna di Pixel 6.)*
- [x] **D4.** Uji interferensi magnet (dekatkan magnet/casing magsafe/laptop) → masuk `NEEDS_CALIBRATION` (medan di luar `25–75 µT`); jauhkan lalu lakukan gerakan angka-8 + `"Cek Lagi"`. Verifikasi: pemulihan ke **`LIVE_TRACKING` tidak bergetar**, sedangkan **1× haptic success** hanya berbunyi saat masuk **`LIVE_ALIGNED`** (dengan cooldown 3 detik). *(Dikonfirmasi lulus oleh pengguna di Pixel 6.)*
- [ ] **D5.** Uji perangkat tanpa magnetometer (atau emulator tanpa sensor): pastikan tampil `ERROR_NO_MAGNETOMETER` tanpa dial/panah; toggle Wi-Fi on/off → tombol Google Qibla Finder aktif hanya saat `isInternetReachable === true`.
- [x] **D6.** Uji berpindah tab / kunci layar → sensor langsung berhenti (`stop()`) tanpa drain baterai di latar belakang. *(Diverifikasi di Pixel 6 Android 17 via `dumpsys sensorservice`: `MMC56X3X Magnetometer` + `Rotation Vector Sensor` aktif `17:03:49 (+)` dan langsung dilepas `17:03:53 (-)` saat kembali ke Jadwal.)*
- [ ] **D7.** **(iOS / iPad):** uji `CLLocationManager` heading & rotasi orientasi **iPad Landscape** (`headingOrientation`).

### Suite E — Layout `360×640dp`, Bahasa `DE` `1.35×` & Aksesibilitas
- [ ] **E1.** Set lebar layar ke **`360×640dp`** (atau `adb shell wm size 720x1280` + `adb shell wm density 320`), bahasa app **`Deutsch` (`DE`)**, skala font sistem **`1.35×`**.
- [ ] **E2.** Cek **semua 5 layar** + seluruh BottomSheet (`PrayerAlertSheet`, `CalibrationSheet`, `ReadingOptionsSheet`):
  - **Jadwal (`Gebet`):** header badge wrapping, hero `MEZ/MESZ`, 6 baris jadwal, kartu Jumat 2 baris, banner exact alarm.
  - **Kiblat (`Qibla`):** badge `Geografisch Nord · Hoch`, pill `Kalibrieren`, readout 2 baris, CTA error `Google Qibla Finder öffnen (Online)` tanpa clipping.
  - **Daftar Surah (`Koran`):** `Suren (114)` | `Lesezeichen (N)`, banner `Zuletzt gelesen`, tombol `Mehr laden`.
  - **Reader:** header `Al-Munaafiqoon` (`numberOfLines={2}`), sub `63 · 11 Verse`, tombol `← Vorherige` | `Nächste →`.
  - **Settings (`Einstellungen`):** 4 opsi `Nur Arabisch`, baris izin + badge `status`, Impressum, notice Tanzil penuh, **dan notice SIL OFL 1.1 lengkap (`font-ofl-license-notice`)**.
- [ ] **E3.** Ulangi spot-check pada **Dark Mode** dan **Light Mode** (termasuk `disabledBg/Text` tombol Google Qibla offline).
- [ ] **E4.** Aktifkan **Reduced Motion** OS → putaran dial Kiblat langsung mengikuti target tanpa timing animation berlebihan.
- [ ] **E5.** Aktifkan **TalkBack** (Android) / **VoiceOver** (iOS) → pastikan urutan fokus logis, label tombol lonceng/bookmark/tandai jelas, pengumuman `LIVE_TRACKING`/`LIVE_ALIGNED` throttled `<= 1/2 dtk`, dan evaluasi kenyamanan peringatan langsung `TILT_WARNING` saat ponsel sedikit goyang di dekat `25°`.

### Suite F — Audit Manifest & Izin Final dari Binary Release (`.apk` & `.aab`)
Jalankan terhadap **kedua** artefak hasil EAS Build sebelum rilis publik (`apkanalyzer` dan `aapt2` dari Android SDK, `bundletool` untuk `.aab` produksi):
```powershell
# 1. APK QA internal: baca seluruh AndroidManifest.xml (termasuk allowBackup & merged uses-permission)
apkanalyzer manifest print .\iwkz-app-preview.apk
# Alternatif jika hanya aapt2 tersedia:
aapt2 dump xmltree .\iwkz-app-preview.apk --file AndroidManifest.xml
aapt2 dump permissions .\iwkz-app-preview.apk

# 2. WAJIB sebelum upload Play Store — AAB produksi:
java -jar .\bundletool.jar dump manifest --bundle=.\iwkz-app-production.aab | Select-String -Pattern "uses-permission|allowBackup"
```
**Set izin merged yang disetujui (eksak):**
- **7 izin deklarasi app:** `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `VIBRATE`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`.
- **3 izin network-state library/template yang diketahui:** `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` (0 traffic runtime dibuktikan di **Suite A5**).
- **1 izin internal AndroidX signature (`0x2`):** `de.iwkz.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`.
- **9 izin terblokir (WAJIB tidak hadir):** `SYSTEM_ALERT_WINDOW`, `ACCESS_NOTIFICATION_POLICY`, `READ_PHONE_STATE`, `ACCESS_BACKGROUND_LOCATION`, `USE_EXACT_ALARM`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `FOREGROUND_SERVICE`.

Kriteria wajib lulus:
- [x] **(`.apk` `preview` `1416f38d-2658-4990-beb1-bc9dc4546795`)** `android:allowBackup="false"` hadir di `<application>` *(wajib ulangi pada `.aab` produksi)*.
- [x] **(`.apk` `preview`)** Merged `<uses-permission>` cocok dengan set yang disetujui di atas (7 app + 3 network-state library + 1 AndroidX signature; `0` dari 9 blockedPermissions) *(wajib ulangi pada `.aab` produksi)*.
- [x] **Resolusi `android.permission.FOREGROUND_SERVICE` (build & emulator smoke-test):** sudah ditambahkan ke `blockedPermissions` di `app.json` + `releaseHygiene.test.ts` (`f725263`), terverifikasi absen di `.apk` `preview`, dan smoke test `emulator-5556` lulus (`0` crash/`SecurityException`, `45` alarm terjadwal). *(Tetap uji pengiriman alarm/notifikasi fisik di **Suite C** dan ulangi cek `bundletool` pada `.aab` produksi.)*
- [ ] **(`.aab` produksi)** Verifikasi ulang `allowBackup="false"`, izin merged, dan ketiadaan `FOREGROUND_SERVICE` via `bundletool dump manifest`.
- [ ] Kembalikan ukuran/densitas layar emulator bila diubah di E1 (`adb shell wm size reset; adb shell wm density reset`).
