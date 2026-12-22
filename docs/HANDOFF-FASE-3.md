# Handoff Fase 2 → Fase 3: `iwkz-app`

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Status Fase 2 (Milestone 1–5):** Seluruh implementasi kode (Jadwal Berlin + Notifikasi, Kiblat Native, Al-Qur'an Offline SQLite FTS5, i18n ID/EN/DE + Settings/DSGVO + lisensi OFL 1.1 penuh) serta audit QA/CNG Prebuild/EAS selesai. **Binary EAS Cloud (`.apk`/`.aab`/`.ipa`) belum dikompilasi** — masuk lingkup Fase 3. Workspace tetap pure CNG (`android/` dan `ios/` tidak di-commit).

---

## 1. Rekap Milestone Fase 2

- **M1:** Scaffold Expo SDK 58 + NativeWind v4 + font per-weight (`Lexend`, `Source Sans 3`, `Scheherazade New`) + i18n `id`/`en`/`de` + semantic tokens Light/Dark + 3-tab shell + Settings + engine jadwal Berlin perpetual CET/CEST (`resolveIwkzBerlinDay`, DST/kabisat golden tests, `adhan` fallback + histeresis 25/30 km).
- **M2:** Notifikasi offline `react-native-notify-kit@10.11.0` di balik `NotificationScheduler` + `expo-background-task` harian + budget `<= 45` trigger + safeguard akhir jendela + `plugins/with-adhan-sound.ts` + Auto GPS controller + penanganan `SCHEDULE_EXACT_ALARM` denied.
- **M3:** Kiblat akurasi tinggi via local Expo module `modules/qibla-sensor` (Kotlin `TYPE_ROTATION_VECTOR` + `GeomagneticField`, Swift `CLLocationManager`) + state machine ketat + histeresis `3°/5°` + rotating dial Reanimated 60fps + `expo-network` `isInternetReachable`.
- **M4:** Al-Qur'an offline `assets/db/quran_v1.db` (`6.99 MiB`, `114` surah, `6,236` ayat, FTS5 `unicode61 remove_diacritics 2`, Tanzil SHA-256 terpin, anti-duplikasi Bismillah 112 surah) + `user.db` terpisah (`WAL`) + `FlashList` v2 + kontrak Arab absolut `52/60/68/80` + lisensi penuh Tanzil verbatim.
- **M5:**
  - `app.json`: menghapus `newArchEnabled` (usang di skema SDK 58) & menambah `ios.infoPlist.ITSAppUsesNonExemptEncryption: false` → `expo-doctor` **`20/20 passed`**.
  - `eas.json`: profil `development` (debug `.apk` + iOS simulator), `preview` (release `.apk` offline QA), `production` (Play `.aab` `autoIncrement: true`).
  - Audit CNG prebuild Android (`allowBackup="false"`, 8 `tools:node="remove"`, `res/raw/adhan_short.mp3` SHA-256 cocok, `keep.xml`, `notifykit_keep.xml`, 5× `ic_notification.png`, `newArchEnabled=true`, `android.builtInKotlin=false`, `android.newDsl=false`, `expo.sqlite.enableFTS=true`, autolinking `qibla-sensor` Android & Apple) + iOS introspect + Metro `expo export` Android & iOS (`8.1MB` Hermes `.hbc` + `quran_v1.db` `7,331,840` byte identik).
  - Bundel lisensi SIL OFL 1.1 penuh verbatim (`src/shared/theme/fontLicenses.ts` → `app/settings.tsx` `testID="font-ofl-license-notice"`).
  - Test regresi `src/__tests__/releaseHygiene.test.ts` (TypeScript AST scanner + Kotlin/Swift native network check + set izin & flag `expo-location` + EAS lock + rasio kontras WCAG 2.1 `>= 4.5:1` + cek OFL 1.1 + self-test positif/negatif).
  - 1× cross-model review (`codex/gpt-6.3-astra`, `reasoningEffort: high`): **12 temuan** (0 Critical, 3 High, 6 Medium, 3 Low) seluruhnya diselesaikan dalam 1 batch pass.

---

## 2. Daftar Dokumen Kunci

- [PRD.md](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/docs/PRD.md)
- [DESIGN.md](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/docs/DESIGN.md)
- [QA-CHECKLIST-M5.md](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/docs/QA-CHECKLIST-M5.md)
- [RELEASE-READINESS.md](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/docs/RELEASE-READINESS.md)
- [SOURCES.md](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/scripts/SOURCES.md)
- [app.json](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/app.json)
- [eas.json](file:///C:/Users/Moe%20Fafad/Production/iwkz-app/eas.json)

---

## 3. Blocker Eksternal Sebelum Rilis Publik (Ringkas)

1. Ekspor resmi 2 tabel NocoDB `IWKZ-Dev` (`normal` + `leap` CET + `hijri`), **referensi resmi independen DST Oktober (`2026-10-24` & `2026-10-25`)**, + konfirmasi jam Jumat & fallback luar Berlin.
2. Data Impressum § 5 DDG (`Vorstand`, `Registergericht`, `VR-Nummer`) + publikasi `https://iwkz.de/app-privacy` (`DE`/`ID`/`EN`).
3. Audio final `assets/audio/adhan_short.mp3` (muadzin Masjid Al-Falah IWKZ / CC0 `<= 30 dtk`, validasi `ffprobe` + SHA-256).
4. Ikon & splash resmi IWKZ menggantikan ikon template Expo default (termasuk `android-icon-monochrome.png` siluet putih transparan **serta** menambahkan properti `image` di plugin `expo-splash-screen` pada `app.json`).
5. Kepemilikan akun Expo/EAS, Google Play Console (rekomendasi Organisasi IWKZ e.V. via D-U-N-S), backup upload keystore, resolusi `FOREGROUND_SERVICE` (`react-native-notify-kit`), keputusan delta replenishment offline 14 hari Android, & tinjauan legal redistribusi terjemahan Tanzil.

*(Rincian lengkap dan perintah pembaruan ada di `docs/RELEASE-READINESS.md` §3.)*

---

## 4. Verification Gates Terakhir

| Gate | Hasil Final |
| :--- | :--- |
| `npx.cmd --yes expo-doctor --verbose` | **20/20 checks passed** |
| `npx.cmd tsc --noEmit` | **PASS** (`0` error) |
| `npm.cmd run lint` | **PASS** (`0` error, `0` warning) |
| `npm.cmd test -- --ci` | **PASS** (`19/19` suite, `241/241` test) |
| `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts src/features/qibla/__tests__/qiblaMath.test.ts --ci` | **2/2 suite, 33/33 test PASS** |
| CNG prebuild Android & Metro export Android/iOS | **PASS** (audit lokal selesai; **EAS cloud `.apk`/`.aab`/`.ipa` belum dibangun**) |
| Catatan warning yang diketahui | `1` warning `act(...)` intermiten bawaan pada `VirtualizedList._updateCellsToRender` di `QuranReaderScreen.test.tsx` (terlihat pada run awal M5; tidak muncul di run final; non-fatal, diwarisi dari M4) |

---

## 5. Prompt Siap Tempel untuk Thread Baru — Fase 3 (EAS Build, Uji Perangkat Fisik & Rilis)

```text
Kita masuk **Fase 3 (EAS Cloud Build, QA Perangkat Fisik & Finalisasi Rilis)** untuk **IWKZ Berlin Native Mobile App (`iwkz-app`)**.

### Lokasi & Dokumen Wajib Baca Dulu
- Direktori proyek: `C:\Users\Moe Fafad\Production\iwkz-app`
- Wajib baca:
  1. `C:\Users\Moe Fafad\Production\iwkz-app\docs\HANDOFF-FASE-3.md`
  2. `C:\Users\Moe Fafad\Production\iwkz-app\docs\RELEASE-READINESS.md`
  3. `C:\Users\Moe Fafad\Production\iwkz-app\docs\QA-CHECKLIST-M5.md`

### Aturan Terkunci
- Shell Windows PowerShell 5.1: wajib `npm.cmd` / `npx.cmd` (`npx.cmd --yes eas-cli`), pisahkan perintah dengan `;`.
- Pertahankan `android.allowBackup: false`, 8 `blockedPermissions`, `expo-sqlite` `enableFTS: true`, dan 0 banned APIs (terjaga oleh `src/__tests__/releaseHygiene.test.ts`).
- Jangan commit folder generated `/android`, `/ios`, atau `dist*`.

### Target Fase 3
1. Jika input eksternal IWKZ sudah tersedia (NocoDB `normal`/`leap`/`hijri` + anchor independen DST 24–25 Okt, data Impressum § 5 DDG, `adhan_short.mp3` final + cek `ffprobe`, ikon & splash resmi IWKZ + properti `image` di `expo-splash-screen`), integrasikan terlebih dahulu dan jalankan ulang `expo-doctor`, `tsc`, `lint`, `jest --ci`, `TZ=Asia/Jakarta`.
2. Jalankan `npx.cmd --yes eas-cli login` -> `init` -> `build --profile preview --platform android` untuk menghasilkan `.apk` QA internal.
3. Audit manifest & izin final pada `.apk` (`apkanalyzer manifest print`) dan `.aab` produksi (`bundletool dump manifest`), selesaikan `FOREGROUND_SERVICE` dari `react-native-notify-kit`, lalu eksekusi Suite A–F pada perangkat fisik sesuai `docs/QA-CHECKLIST-M5.md` (termasuk C6a connected 14-day replenishment vs C6b offline exhaustion + proxy capture A5).
4. Perbaiki temuan QA bila ada dalam batch pass, bangun `production` `.aab`, dan selesaikan checklist Google Play Console (Data Safety, Organisasi/Closed Testing 14 hari, backup keystore).
```
