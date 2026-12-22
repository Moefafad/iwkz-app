# Laporan Audit CNG, EAS Build & Kesiapan Rilis — `iwkz-app`

**Tanggal Audit:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Stack Terverifikasi:** Expo SDK `58.0.0` (`expo@~58.1.4`), React Native `0.88.2`, React `19.3.0`, TypeScript `~6.0.3`, AGP `9.2.1`, Kotlin `2.2.0`

---

## 1. Audit Konfigurasi & EAS Cloud Build

### 1.1 Perubahan Konfigurasi Milestone 5
- **`app.json`:**
  - Menghapus `"newArchEnabled": true` (tidak lagi valid di skema Expo SDK 58 — satu-satunya temuan gagal pada `expo-doctor` awal `19/20`; sekarang **`20/20 passed`**). New Architecture tetap aktif secara bawaan (`newArchEnabled=true` tetap ditulis oleh CNG ke `android/gradle.properties`).
  - Menambahkan `"infoPlist": { "ITSAppUsesNonExemptEncryption": false }` pada blok `expo.ios` agar build TestFlight / App Store Connect menyatakan tidak memakai enkripsi non-exempt.
  - Seluruh kunci privasi & izin tetap terkunci: `android.allowBackup: false`, 5 izin eksplisit + 2 izin `expo-location`, dan tepat **9 `android.blockedPermissions`** (8 izin awal + `android.permission.FOREGROUND_SERVICE` diblokir pada Fase 3).
  - EAS project tertaut ke **`@moefafad/iwkz-app`** (`extra.eas.projectId: "9c37bcd6-8450-4ed2-ad26-f7500a6b3450"`, `owner: "moefafad"`, commit `f725263`). *(Dapat dipindah ke organisasi Expo milik IWKZ e.V. sebelum rilis publik.)*
- **`eas.json` (baru):**
  - `cli`: `version: ">= 16.0.1"`, `appVersionSource: "remote"`.
  - `development`: internal debug `.apk` (`:app:assembleDebug`) + iOS simulator build.
  - `preview`: internal release-mode `.apk` (`distribution: "internal"`, `android.buildType: "apk"`) — profil utama untuk **QA perangkat fisik offline** & **proxy capture 0-HTTP** tanpa Metro traffic.
  - `production`: Google Play **`.aab`** (`android.buildType: "app-bundle"`, `autoIncrement: true`) + `submit.production`.
  - **Keputusan `expo-dev-client`:** sengaja **tidak** dipasang saat ini karena `SYSTEM_ALERT_WINDOW` diblokir pada `blockedPermissions` dan build `preview` `.apk` langsung memvalidasi bundle produksi offline. Jika kelak dibutuhkan interactive Metro launcher, jalankan `npx.cmd expo install expo-dev-client`, tambahkan `"developmentClient": true` hanya pada profil `development`, dan pastikan manifest `release` tidak memuat izin debug.

### 1.2 Runbook EAS Cloud Build (Windows PowerShell 5.1)
> Status: **Build `preview` Android `.apk` RC2 SUDAH TERBANGUN, DIAUDIT, & TERVERIFIKASI** (commit `14f07f9`, Build ID `b5041812-d95b-40b1-92d7-f86b396d54cc`, `versionCode: 1`, remote cloud keystore `EJ9uZbd3fE`; menggantikan RC1 `1416f38d-2658-4990-beb1-bc9dc4546795` setelah Batch Fixes #1–#4). Build **`production` `.aab`** tetap ditahan sampai Blocker eksternal §3 (1–4) tuntas. Selalu jalankan melalui `npx.cmd --yes eas-cli`.

- **EAS Project:** `@moefafad/iwkz-app` (`9c37bcd6-8450-4ed2-ad26-f7500a6b3450`)
- **Preview `.apk` RC2 Build Page / QR:** `https://expo.dev/accounts/moefafad/projects/iwkz-app/builds/b5041812-d95b-40b1-92d7-f86b396d54cc`
- **Preview `.apk` RC2 Artifact URL (expires `2027-01-05`):** `https://expo.dev/artifacts/eas/6m1PBBJnUUzV5v8WxRW6oZsfTias7PZMMsDsjJ3BMac.apk`
- *(RC1 sebelumnya: `1416f38d-2658-4990-beb1-bc9dc4546795` @ `f725263`)*
- **Toolchain Lokal Windows (User-Space, tanpa UAC):**
  - JDK 17 / `keytool`: `C:\Users\Moe Fafad\AppData\Local\Programs\EclipseAdoptium\jdk-17.0.21.1+2\bin\`
  - `adb` (`37.0.3`): `C:\Users\Moe Fafad\AppData\Local\Android\Sdk\platform-tools\adb.exe`
  - `aapt2` (`2.20-13193326`): `C:\Users\Moe Fafad\AppData\Local\Android\Sdk\build-tools\36.0.0\aapt2.exe`
  - `apkanalyzer`: `C:\Users\MOEFAF~1\AppData\Local\Android\Sdk\cmdline-tools\latest\bin\apkanalyzer.bat` *(gunakan path 8.3 karena spasi pada `Moe Fafad`)*
  - `bundletool` (`1.18.3`): `C:\Users\Moe Fafad\AppData\Local\Android\Sdk\bundletool\bundletool.jar`

```powershell
# 1. Login & tautkan project Expo (membuat extra.eas.projectId di app.json)
Set-Location "C:\Users\Moe Fafad\Production\iwkz-app"
npx.cmd --yes eas-cli login
npx.cmd --yes eas-cli init

# 2. Build Android internal QA APK (utama untuk Suite A–F di QA-CHECKLIST-M5.md)
npx.cmd --yes eas-cli build --profile preview --platform android

# 3. Build Android debug APK (opsional jika perlu inspeksi logcat/debug)
npx.cmd --yes eas-cli build --profile development --platform android

# 4. Build Android production AAB (setelah seluruh Blocker §3 tuntas)
npx.cmd --yes eas-cli build --profile production --platform android

# 5. Kesiapan iOS cloud build (memerlukan Apple Developer Account untuk device fisik / TestFlight)
npx.cmd --yes eas-cli build --profile development --platform ios   # simulator tanpa akun berbayar
npx.cmd --yes eas-cli build --profile production --platform ios    # .ipa setelah Apple Developer Program aktif
```

---

## 2. Laporan Audit CNG Prebuild & Dependency Native

### 2.1 Android CNG Prebuild (`npx.cmd expo prebuild --platform android --clean --no-install`)
> Setelah audit selesai, folder `android/` dihapus agar repo tetap pure CNG dan `package.json` dipulihkan (`prebuild` sempat mengubah script `android`/`ios` dari `expo start --*` menjadi `expo run:*`).

- **`android/app/src/main/AndroidManifest.xml`:**
  - `android:allowBackup="false"` **TERVERIFIKASI**.
  - `tools:node="remove"` hadir untuk **seluruh 9 `blockedPermissions`** (diverifikasi ulang pada binary `.apk` hasil EAS Build Fase 3):
    1. `android.permission.SYSTEM_ALERT_WINDOW`
    2. `android.permission.ACCESS_NOTIFICATION_POLICY`
    3. `android.permission.READ_PHONE_STATE`
    4. `android.permission.ACCESS_BACKGROUND_LOCATION`
    5. `android.permission.USE_EXACT_ALARM`
    6. `android.permission.RECORD_AUDIO`
    7. `android.permission.READ_EXTERNAL_STORAGE`
    8. `android.permission.WRITE_EXTERNAL_STORAGE`
    9. `android.permission.FOREGROUND_SERVICE` *(diblokir di Fase 3; terverifikasi absen di `.apk` `preview`)*
  - Izin deklarasi app manifest: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `SCHEDULE_EXACT_ALARM`, `VIBRATE`, `WAKE_LOCK` + default template `INTERNET`. **`0` izin `USE_EXACT_ALARM` atau `ACCESS_BACKGROUND_LOCATION`.**
- **Resource Adzan & Notifikasi:**
  - `android/app/src/main/res/raw/adhan_short.mp3`: **`16,553` byte**, SHA-256 `7C3E38CC2D57F47A2037D2D789EFC42AC11B926E7EC4CE297B3D03B59FE235DB` (identik byte-per-byte dengan `assets/audio/adhan_short.mp3`).
  - `android/app/src/main/res/raw/keep.xml`: memuat `xmlns:tools="http://schemas.android.com/tools"` dan `tools:keep="@raw/adhan_short"`.
  - `android/app/src/main/res/raw/notifykit_keep.xml`: memuat `tools:keep="@drawable/ic_notification"`.
  - 5 ikon status bar monokrom (`ic_notification.png`): `mdpi` (`342 B`), `hdpi` (`453 B`), `xhdpi` (`579 B`), `xxhdpi` (`866 B`), `xxxhdpi` (`1,163 B`).
- **`android/gradle.properties` & `android/settings.gradle`:**
  - `newArchEnabled=true` (kompatibel dengan cek `rootProject.getProperty("newArchEnabled") == "true"` pada `react-native-mmkv@4.3.2` dan `react-native-nitro-modules@0.37.2`).
  - `hermesEnabled=true`, `edgeToEdgeEnabled=true`, `android.enableMinifyInReleaseBuilds=true`.
  - `android.builtInKotlin=false` & `android.newDsl=false` (menghindari bentrok plugin `org.jetbrains.kotlin.android` di AGP `9.2.1` pada `react-native-notify-kit`, `mmkv`, dan `nitro-modules`).
  - `expo.sqlite.enableFTS=true` (mengaktifkan `-DSQLITE_ENABLE_FTS4=1 -DSQLITE_ENABLE_FTS3_PARENTHESIS=1 -DSQLITE_ENABLE_FTS5=1` di `node_modules/expo-sqlite/android/build.gradle`).
  - `expoAutolinking.useExpoModules()` + `ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)` aktif.

### 2.2 Baseline Izin Merged & Audit AAR Library (`node_modules/**/AndroidManifest.xml`)
- **Baseline merged yang disetujui untuk audit `apkanalyzer` / `bundletool` (Suite F) — TERVERIFIKASI pada `.apk` `preview` RC2 (`b5041812-d95b-40b1-92d7-f86b396d54cc`):**
  - **7 izin app:** `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `VIBRATE`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`.
  - **3 izin network-state library/template:** `INTERNET` (template RN / `expo-file-system` / `notify-kit`), `ACCESS_NETWORK_STATE` (`expo-network` / `notify-kit`), `ACCESS_WIFI_STATE` (`expo-network`). Nol traffic runtime wajib dibuktikan lewat proxy capture fisik (Suite A5).
  - **1 izin internal AndroidX signature (`0x2`):** `de.iwkz.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. *(Catatan Android 17 API 37: OS otomatis menambahkan kompatibilitas `ACCESS_LOCAL_NETWORK` `REVOKE_WHEN_REQUESTED` saat runtime untuk `targetSdk=36` + `INTERNET`.)*
  - **9 izin terblokir (`tools:node="remove"`):** **seluruhnya ABSEN** di `.apk` `preview` RC2 (termasuk `FOREGROUND_SERVICE`). Wajib diverifikasi ulang pada `.aab` produksi via `bundletool dump manifest`.
  - **Ukuran & Aset Binary `preview` `.apk` RC2 (universal 4 ABI: `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`):**
    - File size: **`121,545,727` byte (`115.9 MB`)** | Download size (`apkanalyzer`): **`48,734,690` / `46.5 MB`** (RC2 `46,5 MB`).
    - `raw/adhan_short` (`res/ZR.mp3`): **`16,553` byte**, SHA-256 `7C3E38CC2D57F47A2037D2D789EFC42AC11B926E7EC4CE297B3D03B59FE235DB` (lolos R8 shrinking, identik dengan sumber).
    - `raw/assets_db_quran_v1` (`res/NF.db`): **`7,331,840` byte** (`2,823,618` byte terkompresi), SHA-256 `66588E90ECBEB93EFC00FA71FE1BB60E4F9B937E7C2E398E0A09F472191C074F` (identik dengan sumber).
    - `drawable/ic_notification`: seluruh 5 densitas (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`) hadir.
    - Residual `<service>` manifest AAR (tanpa izin `FOREGROUND_SERVICE`): `app.notifee.core.ForegroundService`, `expo.modules.location.services.LocationTaskService` (`foregroundServiceType="0x8"`), `expo.modules.location.next.locationForegroundService.LocationForegroundService` (`foregroundServiceType="0x8"`), `androidx.work.impl.foreground.SystemForegroundService`. Smoke test runtime emulator (`emulator-5556`, Android 12 `x86_64`): cold launch `2,589 ms`, `0` crash/`SecurityException`, `45` alarm `RTC_WAKEUP` `exactAllowReason=permission` (`2026-12-22 17:38` s.d. `2026-12-27 06:11`, jendela awal ~4.5 hari), `jobscheduler run -f de.iwkz.app 0` lulus idempoten (`45` alarm tetap). WorkManager mengonfirmasi constraint `INTERNET&VALIDATED` + `Minimum latency: +12h`.
- **Sumber AAR yang diaudit:**
  - `react-native-notify-kit@10.11.0`: menyertakan `POST_NOTIFICATIONS`, `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE`, `INTERNET`, `FOREGROUND_SERVICE` *(terhapus saat merge oleh `tools:node="remove"`)*, `SCHEDULE_EXACT_ALARM`, dan `ACCESS_NOTIFICATION_POLICY` *(terhapus saat merge oleh `tools:node="remove"`)*. *(Uji ulang pengiriman notifikasi & alarm di perangkat fisik Suite C setelah `FOREGROUND_SERVICE` diblokir.)*
  - `expo-network@58.0.6`: `ACCESS_WIFI_STATE`, `ACCESS_NETWORK_STATE`.
  - `expo-file-system` (nested di `expo`): `INTERNET`, `READ_EXTERNAL_STORAGE` (maxSdk 32, terblokir), `WRITE_EXTERNAL_STORAGE` (maxSdk 32, terblokir).
  - `expo-location@58.0.24`: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`.
  - `expo-haptics@58.0.8`: `VIBRATE`. `expo-task-manager@58.0.16`: `RECEIVE_BOOT_COMPLETED`.
  - `react-native` (`debug` / `debugOptimized` saja): `SYSTEM_ALERT_WINDOW` (terblokir), `ACCESS_LOCAL_NETWORK`.

### 2.3 iOS CNG Dry-Run (`expo config --type introspect --json`)
> `npx.cmd expo prebuild --platform ios` di-skip secara bawaan di Windows (`requires macOS or Linux`); seluruh properti konfigurasi diaudit via introspect.

- **`ios.infoPlist`:**
  - `ITSAppUsesNonExemptEncryption`: **`false`**
  - `NSLocationWhenInUseUsageDescription`: hadir (foreground only)
  - `UIBackgroundModes`: `["fetch", "processing"]`
  - `BGTaskSchedulerPermittedIdentifiers`: `["com.expo.modules.backgroundtask.processing"]`
  - `UISupportedInterfaceOrientations~ipad`: mendukung 4 orientasi penuh termasuk landscape (siap untuk Kiblat iPad)
  - Tidak ada `NSLocationAlwaysUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, atau `NSMotionUsageDescription`.
- **`podfileProperties`:** `"expo.sqlite.enableFTS": "true"`, `"expo.location.motionActivityEnabled": "false"`.
- **Catatan hardening opsional iOS:** template Expo menyertakan `NSAppTransportSecurity.NSAllowsArbitraryLoads: true`. Dapat diperketat pasca-MVP sebelum submit App Store jika diperlukan.

### 2.4 Autolinking Native & Metro Production Export
- **Autolinking terverifikasi:**
  - Local Expo Module `qibla-sensor` (`1.0.0`): Android `de.iwkz.qiblasensor.QiblaSensorModule`; Apple `QiblaSensorModule` (`QiblaSensor.podspec`, deployment target iOS `16.4`).
  - Expo Modules inti: `expo-background-task@58.0.15`, `expo-location@58.0.24`, `expo-network@58.0.6`, `expo-sqlite@58.0.19`.
  - RN autolinked Android: `react-native-gesture-handler`, `react-native-mmkv`, `react-native-nitro-modules`, `react-native-notify-kit`, `react-native-reanimated`, `react-native-safe-area-context`, `react-native-screens`, `react-native-svg`, `react-native-worklets`.
- **Metro Export (`npx.cmd expo export`):**
  - **Android:** `index-394f739809e08134d57cb0b10a8cf4e2.hbc` (`8.1MB`, `4,288` modul, `56` aset), `quran_v1.db` terbundel utuh (`7,331,840` byte, SHA-256 `66588E90ECBEB93EFC00FA71FE1BB60E4F9B937E7C2E398E0A09F472191C074F`).
  - **iOS:** `index-44e0d8167ac2cc3b8386f74897b9825c.hbc` (`8.1MB`, `4,293` modul, `53` aset), `quran_v1.db` identik (`7,331,840` byte, SHA-256 sama).
- **Temuan optimasi ukuran bundle (Non-Blocker, Pasca-MVP):** `src/shared/theme/typography.ts` mengimpor dari root barrel `@expo-google-fonts/lexend`, `@expo-google-fonts/source-sans-3`, dan `@expo-google-fonts/scheherazade-new`, sehingga **seluruh 29 varian `.ttf`** ikut terbundel. **22 varian tidak terpakai berjumlah `6.011.716` byte (`~5,73 MiB` raw)**; penghematan terkompresi aktual pada `.apk`/`.aab` perlu diukur setelah beralih ke subpath import per-weight.

### 2.5 Delta Platform Notifikasi Offline & Kepatuhan Lisensi Font (SIL OFL 1.1)
- **Delta `expo-background-task` Android (H1):** Dengan konfigurasi default 10 notifikasi/hari melawan 44 slot konten (`MAX_ACTIVE_TRIGGERS = 45`, 1 slot safeguard), jendela awal hanya **~4 hari**. Karena Android WorkManager di `expo-background-task` mensyaratkan `NetworkType.CONNECTED`, replenishment otomatis 14 hari hanya bekerja pada perangkat terkoneksi (diuji di **Suite C6a**). Perangkat **permanen offline** hanya menerima trigger pengaman akhir jendela untuk membuka ulang app (**Suite C6b**). Jika replenishment permanen offline 14 hari wajib dipenuhi di produksi, jadwalkan peningkatan native WorkManager tanpa constraint jaringan pada Fase 3/v1.1.
- **Kepatuhan Lisensi SIL OFL 1.1 (M8):** Blok copyright penuh dari ketiga font (`Lexend`, `Source Sans 3`, `Scheherazade New`) beserta teks utuh verbatim **SIL Open Font License Version 1.1** kini dibundel di `src/shared/theme/fontLicenses.ts` dan dirender langsung di `app/settings.tsx` (`testID="font-ofl-license-notice"`), diverifikasi oleh `SettingsScreen.test.tsx` dan `releaseHygiene.test.ts`.

---

## 3. Daftar Input Eksternal IWKZ Sebelum Rilis Publik

| Prioritas | Item | Status Saat Ini | Pemilik | File / Perintah Pembaruan | Gate Verifikasi |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Blocker 1** | **Data Resmi NocoDB `IWKZ-Dev`** (`normal` 365 hari + `leap` 366 hari basis CET + override Hijriah), **referensi resmi independen DST Oktober (`2026-10-24` CEST & `2026-10-25` CET)**, serta konfirmasi jam **Jumat** (`12:30 CET` / `13:30 CEST`) & metode fallback (`MWL + Shafi'i + SeventhOfTheNight`) | `dataStatus: "verified-sample-bootstrap"`; `build-iwkz-prayer-json.ts` dan `prayerEngine.test.ts` saat ini **belum** punya fixture resmi independen 24–25 Okt (baru mengecek kelancaran interval UTC & membandingkan terhadap tabel input sendiri) | Tim `IWKZ-Dev` & Pengurus Keagamaan | `npx.cmd tsx scripts/build-iwkz-prayer-json.ts --normal normal.csv --leap leap.csv --hijri hijri.json` + tambahkan anchor resmi `24.10` & `25.10` ke `anchors` di `scripts/build-iwkz-prayer-json.ts` dan assertion golden independen di `src/features/prayer/__tests__/prayerEngine.test.ts` | `dataStatus === "official-nocodb"`, golden DST Maret, **Oktober 24–25**, Juni, Des 22, & kabisat 2028 PASS 0 menit terhadap PDF resmi `iwkz.de` |
| **Blocker 2** | **§ 5 DDG Impressum & Hosted Privacy Policy** (`Vorstand`, `Registergericht`, `VR-Nummer`, serta URL `https://iwkz.de/app-privacy` dalam `DE`/`ID`/`EN`) | Nilai di `settings.about.{vorstand,registerCourt,vrNumber}Value` masih `TBD` | Pengurus IWKZ e.V. & Webmaster `iwkz.de` | `src/shared/i18n/{id,en,de}.json` + deploy halaman statis `https://iwkz.de/app-privacy` | Tidak ada string `TBD` tersisa di Layar Settings; URL `https://iwkz.de/app-privacy` HTTP 200 |
| **Blocker 3** | **Audio Adzan Final** (rekaman muadzin Masjid Al-Falah IWKZ atau CC0 terverifikasi, `<= 30 dtk`, `<= 1 MB`, lowercase) | Placeholder project-generated `2.0 dtk` `528 Hz` (`16,553` byte); `withAdhanSound.test.ts` hanya menguji fixture sintetis | Pengurus / Muadzin IWKZ | Timpa `assets/audio/adhan_short.mp3`, perbarui `scripts/SOURCES.md` (termasuk SHA-256 final) dan `settings.about.audioCredits` di `src/shared/i18n/{id,en,de}.json` | Validasi decode & durasi aktual via `ffprobe -v error -show_entries format=duration,size,format_name -of default=noprint_wrappers=1 assets/audio/adhan_short.mp3` (`duration <= 30`, `size <= 1048576`), `withAdhanSound.test.ts` PASS, dan uji putar `prayer-adhan-v1` di perangkat fisik |
| **Blocker 4** | **Aset Ikon & Splash Resmi IWKZ** (termasuk siluet putih solid transparan untuk `android-icon-monochrome.png` → `ic_notification`) | Ikon masih **template default Expo** (chevron biru/abu-abu); **`app.json` plugin `expo-splash-screen` saat ini hanya mengatur `backgroundColor` tanpa properti `image`**, sehingga mengganti file `assets/splash-icon.png` saja **tidak** akan menampilkan logo splash | Desainer / Humas IWKZ | Ganti `assets/icon.png` (`1024×1024`), `assets/android-icon-foreground.png` (`512×512`), `assets/android-icon-background.png` (`512×512`), `assets/android-icon-monochrome.png` (`432×432`), `assets/splash-icon.png` (`1024×1024`), **dan tambahkan `"image": "./assets/splash-icon.png"` (plus `imageWidth` & opsional `dark.image`) di `app.json` plugin `expo-splash-screen`** | `expo prebuild --clean`, rebuild `preview` `.apk`, verifikasi visual cold launch splash release build, launcher icon, dan status bar `ic_notification` Android |
| **Blocker 5** | **Kepemilikan Akun, Kepatuhan Play Store & Resolusi `FOREGROUND_SERVICE`** (Expo/EAS org, Google Play Console — **rekomendasi: Organisasi IWKZ e.V. via D-U-N-S** agar bebas gate 12 tester × 14 hari; alternatif personal + 15–20 jamaah Closed Testing 14 hari; backup upload keystore; form Data Safety; pendaftaran dini `de.iwkz.app` + signing key untuk Android Developer Verification 2027) | **`FOREGROUND_SERVICE` SUDAH diblokir & terverifikasi absen di `.apk` `preview`** (`1416f38d-2658-4990-beb1-bc9dc4546795`, remote cloud keystore dibuat di `@moefafad/iwkz-app`). Masih menunggu: keputusan org Expo/Play Console IWKZ e.V., backup keystore produksi, form Data Safety, & verifikasi ulang `bundletool` pada `.aab` produksi | Pemilik Proyek & Pengurus IWKZ e.V. | `eas.json` / Play Console + audit `bundletool` pada `.aab` produksi | Upload keystore ter-backup aman; Data Safety = 0 data collected/shared; `FOREGROUND_SERVICE` tetap absen di `.aab` produksi & lulus Suite C fisik |
| **Review Legal** | **Redistribusi Terjemahan Tanzil Pihak Ketiga** (`id.indonesian`, `en.sahih`, `de.bubenheim`) | Lisensi non-komersial Tanzil aktif + atribusi penuh `tanzilLicense.ts` sudah terbundel | Pengurus IWKZ e.V. | Dokumentasikan konfirmasi tertulis penerbit (bila diperlukan) di `scripts/SOURCES.md` | Arsip persetujuan / keputusan legal pengurus |
| **Non-Blocker (iOS)** | **Rilis Apple App Store & Audio Adzan iOS** | Kode Swift `QiblaSensorModule.swift` & `Info.plist` siap; `notifyKitScheduler.ts` memakai `ios: { sound: 'default' }` (belum `.caf`/`.aiff`) | Pemilik Proyek (Pasca-Android MVP) | Apple Developer Program ($99/thn), konversi audio Adzan `.caf` (`<= 30 dtk`) & bundling Xcode resource, QA perangkat fisik iPhone/iPad | EAS iOS `.ipa` + TestFlight QA perangkat fisik |
