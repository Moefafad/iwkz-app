# Handoff Fase 1 → Fase 2: IWKZ Berlin Native Mobile App (`iwkz-app`)

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Status Fase 1:** Selesai & terverifikasi 1× cross-review paralel (`claude-opus-5-6` arsitektur/PRD + `claude-sonnet-5-6` UX/UI & mockup). Nol kode produksi ditulis di Fase 1 (sesuai STOP condition).

---

## 1. Checklist Penyelesaian Fase 1 & Ringkasan Hasil Cross-Review

- [x] Brainstorming mendalam selesai & seluruh keputusan MVP v1 terkunci.
- [x] `docs/PRD.md` (v1.1) — seluruh 16 temuan Critical/High + Medium dari `claude-opus-5-6` telah diterapkan.
- [x] `docs/DESIGN.md` (v1.1) — seluruh temuan WCAG AA, kontrak `lineHeight` absolut RN, rotating-dial Kiblat, touch target 48dp, dan layout `DE` 360dp dari `claude-sonnet-5-6` telah diterapkan.
- [x] `docs/mockups/iwkz-mvp-screens.html` — 4 layar kunci (2 Light + 2 Dark, rotating-dial Kiblat, Reader Dark Mode, dan real Offline Error state) diperbarui & lolos verifikasi visual `html_preview`.
- [x] `design-system/iwkz-berlin/` — baseline `ui-ux-pro-max` tersimpan (override resmi ke IWKZ Emerald tercatat di `docs/DESIGN.md`).

**Peningkatan Kritis dari Cross-Review Claude yang Sudah Dikunci di Dokumen:**
1. **Data jadwal IWKZ:** Memakai model aktual backend `IWKZ-Dev` (2 tabel perpetual CET `normal` + `leap` + konversi `Europe/Berlin` CET/CEST tunggal + golden tests `2026-03-28`/`2026-03-29`/Oktober/`2028-02-29` + Sholat Jumat `12:30` CET / `13:30` CEST).
2. **Notifikasi modern & anti-mati:** Mengganti `@notifee/react-native` (diarsipkan 2026-04-07) ke **`react-native-notify-kit`** di balik `NotificationScheduler` + `expo-background-task` harian + budget ≤ 45 trigger + pengingat akhir jendela + penanganan Android 14+ `SCHEDULE_EXACT_ALARM` denied state.
3. **Kiblat akurasi tinggi sejati:** Memakai **local Expo native module (`modules/qibla-sensor`)** (`TYPE_ROTATION_VECTOR` + akurasi magnetometer terpisah + `GeomagneticField`), bearing tepat Berlin **`136.62°` (4.133 km)**, histeresis `enter <= 3° / exit > 5°`, dan model visual **single rotating-dial + phone-fixed top index**.
4. **Al-Qur'an bebas bug:** Tanzil XML (`bismillah` terpisah) + pertahanan 2 varian Surah 95 & 97 (`بِّسْمِ`), `quran_v1.db` berversi terpisah dari `user.db`, FTS5 dengan sanitasi query, `lineHeight` absolut RN (`24/52`, `28/60`, `32/68`, `38/80`), dan kontrak ayat panjang (Al-Baqarah 2:282).
5. **DSGVO & zero-telemetry nyata:** `android.allowBackup: false`, `android.blockedPermissions`, larangan `reverseGeocodeAsync` & `NetInfo` (ganti `expo-network` `isInternetReachable`), Impressum § 5 DDG, dan URL `iwkz.de/app-privacy`.

---

## 2. Manifest File Fase 1

- `C:\Users\Moe Fafad\Production\iwkz-app\docs\PRD.md`
- `C:\Users\Moe Fafad\Production\iwkz-app\docs\DESIGN.md`
- `C:\Users\Moe Fafad\Production\iwkz-app\docs\HANDOFF-FASE-2.md`
- `C:\Users\Moe Fafad\Production\iwkz-app\docs\mockups\iwkz-mvp-screens.html`
- `C:\Users\Moe Fafad\Production\iwkz-app\design-system\iwkz-berlin\MASTER.md`
- `C:\Users\Moe Fafad\Production\iwkz-app\design-system\iwkz-berlin\tokens.json`

---

## 3. Aksi Operasional Pemilik Proyek Sebelum / Paralel Awal Fase 2

1. **Minta data jadwal dari `IWKZ-Dev`:** Ekspor 2 tabel NocoDB perpetual CET (`normal` + `leap`) + jadwal Hijriah + konfirmasi jam Jumat (`12:30` CET / `13:30` CEST). *(Selama menunggu, Fase 2 bisa membangun engine & tests dengan sampel terverifikasi dari `iwkz.de/prayer-times`).*
2. **Konfirmasi pengurus IWKZ:** (a) Metode fallback luar Berlin default `MWL + Shafi'i + SeventhOfTheNight`; (b) Data § 5 DDG Impressum (`Vorstand`, `Registergericht`, `VR-Nummer`); (c) Akun Google Play Console (**rekomendasi: akun Organisasi IWKZ e.V.** via D-U-N-S agar bebas 12-tester gate vs akun personal $25 dengan 15–20 jamaah closed testers 14 hari).
3. **Siapkan akun gratis Expo/EAS (`expo.dev`):** Dibutuhkan saat mengompilasi `.apk` Development Build / Beta di cloud dari Windows tanpa perlu setup Android Studio lokal.
4. **Audio Adzan pendek (≤ 30 dtk):** Siapkan rekaman muadzin Masjid Al-Falah sendiri (terbaik secara lisensi & identitas!) atau audio CC0 terverifikasi.

---

## 4. Prompt Siap Tempel untuk Thread Baru — Fase 2 (Setup & Implementasi)

```text
Kita masuk **Fase 2 (Setup & Implementasi Milestone 1–4)** untuk proyek **IWKZ Berlin Native Mobile App (`iwkz-app`)**.

### Lokasi & Dokumen Wajib Baca Dulu
- Direktori proyek: `C:\Users\Moe Fafad\Production\iwkz-app`
- Wajib baca tuntas sebelum menulis kode:
  1. `C:\Users\Moe Fafad\Production\iwkz-app\docs\PRD.md` (v1.1)
  2. `C:\Users\Moe Fafad\Production\iwkz-app\docs\DESIGN.md` (v1.1)
  3. `C:\Users\Moe Fafad\Production\iwkz-app\docs\HANDOFF-FASE-2.md`

### Keputusan Terkunci (Jangan Ubah Tanpa Persetujuan)
- **Stack:** React Native + Expo SDK stabil terbaru (New Architecture, TypeScript strict), Expo Router, NativeWind, `expo-sqlite` (`enableFTS: true`, dual DB `quran_v1.db` + `user.db`), `react-native-mmkv` v4, Zustand, `i18next` (`id`/`en`/`de`), `react-native-notify-kit` di balik `NotificationScheduler` + `expo-background-task`, `adhan`, `expo-network`, `@shopify/flash-list`, `react-native-reanimated`, `lucide-react-native`, local Expo module `modules/qibla-sensor` (`TYPE_ROTATION_VECTOR` + `GeomagneticField`).
- **Starter:** Bootstrap bersih dengan `create-expo-app` lalu susun struktur *feature-first* terinspirasi Obytes (sesuai §5.1 PRD). Jangan clone boilerplate enterprise penuh.
- **Privasi & Manifest:** Zero-telemetry v1.0, `android.allowBackup: false`, `android.blockedPermissions`, larangan `reverseGeocodeAsync` dan `NetInfo`.
- **Kiblat ketat:** Tidak ada kompas statis/palsu; bearing Berlin `136.62°` (4.133 km); model visual rotating-dial + fixed top phone index.
- **Al-Qur'an:** Tanzil XML (`bismillah` terpisah + test Surah 1, 2, 9, 27:30, 95, 97), `lineHeight` absolut RN (`24/52`, `28/60`, `32/68`, `38/80`), `includeFontPadding: true`.

### Cara Kerja, Efisiensi & Model Routing
- Gunakan prinsip `caveman` untuk komunikasi ringkas & padat.
- Gunakan `superpowers:writing-plans` dulu untuk memecah Milestone 1 secara presisi sebelum scaffold.
- Ikuti `delegation-routing.md`: delegasikan boilerplate/i18n/tests ringan ke `antigravity_2` / `antigravity_antigravity3`, logika bisnis & unit tests ke `codex` (`gpt-6.2-sol`), craft UI React Native/NativeWind ke `claudeAgent` (`claude-sonnet-5-6`), dan 1× review diff akhir ke `gpt-6.3-astra` atau `claude-opus-5-6`.
- Jalankan mechanical gates lokal (`npx tsc --noEmit`, lint, Jest unit tests) sebelum review LLM.

### Mulai Sekarang dengan Milestone 1:
1. Susun rencana eksekusi Milestone 1: scaffold Expo + NativeWind + fonts (`Lexend`, `Source Sans 3`, `Scheherazade New`) + `i18n` (`id`/`en`/`de`) + semantic tokens Light/Dark + shell 3-tab (`Jadwal | Kiblat | Al-Qur'an`) + layar `Settings` + engine jadwal sholat Berlin (`resolveIwkzBerlinDay`, DST/kabisat golden tests, `adhan` fallback + hysteresis 25/30 km).
2. Minta konfirmasi singkat jika ada input yang perlu saya lengkapi (mis. status file tabel NocoDB `IWKZ-Dev`), lalu langsung kerjakan Milestone 1 sampai semua test hijau.
```
