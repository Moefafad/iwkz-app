# Handoff Milestone 4 → Milestone 5: `iwkz-app`

**Tanggal:** 2026-12-22  
**Direktori Proyek:** `C:\Users\Moe Fafad\Production\iwkz-app`  
**Branch / Commit Terverifikasi:** `master` @ `a71f978` (`feat: complete Milestone 4 offline Quran with expo-sqlite and FTS5`)  
**Status Milestone 4:** Selesai, lolos seluruh mechanical gates + 1× review diff lintas-model (`codex/gpt-6.3-astra`, `reasoningEffort: high`), **13 temuan** (0 Critical, 2 High, 6 Medium, 5 Low) telah diperbaiki dalam 1 batch pass & diverifikasi ulang.

---

## 1. Snapshot Milestone 4 (Terverifikasi)

- **Stack & Dependency Baru (Tambahan M4 di atas M3):**
  - `expo-sqlite@~58.0.19` (config plugin `["expo-sqlite", { "enableFTS": true }]` di `app.json`)
  - `@shopify/flash-list@~2.3.2` (FlashList v2 — tanpa `estimatedItemSize`, `keyExtractor` & `FlashListRef` bertipe)
  - `metro.config.js`: `'db'` ditambahkan ke `config.resolver.assetExts`
  - `.gitignore`: `.cache/` diabaikan agar file mentah Tanzil tidak ikut ter-commit
  - `__mocks__/@shopify/flash-list.ts`: manual mock `FlatList` + ref imperative (`scrollToIndex`, `scrollToOffset`, `scrollToTop`, `scrollToEnd`) untuk RNTL (menghindari transform NativeWind Babel di `jest.mock`)
- **Pipeline Data & Database Offline (`scripts/build-quran-db.ts`, `scripts/data/surah-names-localized.ts`, `scripts/SOURCES.md`):**
  - Sumber resmi Tanzil XML (`quran-uthmani.xml` v1.1 + `quran-data.xml` CC BY 3.0) + 3 terjemahan (`id.indonesian`, `en.sahih`, `de.bubenheim`).
  - **Verifikasi SHA-256 terpin:** `EXPECTED_TANZIL_SHA256` menolak mismatch sebelum kompilasi (`--allow-unverified-sources` hanya untuk pembaruan sumber resmi secara eksplisit).
  - **Output `assets/db/quran_v1.db`:** **`7.331.840` byte (`6,99 MiB`, jauh di bawah batas `14 MiB`)**, SHA-256 **`66588e90ecbeb93efc00fa71fe1bb60e4f9b937e7c2e398e0a09f472191c074f`**, `PRAGMA journal_mode=DELETE`, `PRAGMA integrity_check=ok`, `114` surah, `6.236` ayat, `30` juz, `604` halaman.
  - **Anti-duplikasi Bismillah:** `matchedBismillahCount === 112` (110 varian standar `بِسْمِ...` + 2 varian tasydid `بِّسْمِ...` khusus Surah `95` At-Tin & `97` Al-Qadr); validasi ketat menolak varian salah per surah maupun Bismillah duplikat pada teks ayat XML; Surah `1` (7 ayat, Bismillah = Ayat 1), Surah `2:1` (`الٓمٓ`), Surah `9` (tanpa Bismillah), Surah `27:30` (Bismillah tengah ayat utuh). Parser defensif `.txt` mempertahankan payload verbatim tanpa memotong whitespace akhir.
  - **Evaluasi Tokenizer FTS5:** `trigram` = `19,24 MiB` (`detail=column` = `15,13 MiB`, mematahkan phrase query) → melebihi target `14 MiB`. Dipilih **`unicode61 remove_diacritics 2`**: ukuran akhir **`6,99 MiB`**, query `< 200 ms`, mendukung prefix `*`, lipatan diakritik/umlaut (`Gute` / `Güte` / NFD `Gu\u0308te`), serta token 1–2 huruf. Sample hits: `sabar` (`id`) = `41`, `patience` (`en`) = `18`, `Geduld` (`de`) = `14`.
  - Default `--out` di `scripts/build-quran-db.ts` diturunkan dari `--schema-version` (`assets/db/quran_v${schemaVersion}.db`).
- **Arsitektur Dual SQLite (`src/lib/db.ts`, `src/lib/quranAsset.ts`, `src/features/quran/`):**
  - `BUNDLED_QURAN_DB_FILENAME` diverifikasi identik dengan `QURAN_DB_FILENAME` saat startup modul.
  - `quran_v1.db` diimpor via `importDatabaseFromAssetAsync` (`expo-sqlite@58`), dibuka dengan `PRAGMA query_only=ON;`, divalidasi (`meta.schema_version`, `114` surah, `6.236` ayat), retry 1× dengan `forceOverwrite: true` bila korup, dan menghapus file lama `quran_v*.db` **hanya** setelah DB baru lolos validasi.
  - `user.db` terpisah (`PRAGMA journal_mode=WAL;`) menyimpan `bookmarks` dan `reading_progress` — tahan upgrade `quran_v1.db` → `quran_v2.db`.
  - Mutasi `user.db` diserialisasi per handle (`WeakMap` queue di `userQuranRepository.ts` + `mutationChain` di `useQuranStore.ts`) sehingga tap bookmark cepat konkuren tidak pernah memicu `UNIQUE constraint failed`; kegagalan diekspos via `mutationError` banner.
  - `ftsSanitizer.ts`: normalisasi Unicode `NFC` sebelum tokenisasi + quote setiap token + scope ketat kolom bahasa aktif (`trans_id` / `trans_en` / `trans_de`) + prefix `*` (kebal karakter khusus `"`, `(`, `)`, `*`, `-`, `:`, dan operator `AND`/`OR`/`NOT`/`NEAR`).
  - `quranRepository.ts`: `searchAyahsFtsPage` berpaginasi deterministik (`LIMIT`/`OFFSET` + `totalCount` + `hasMore`) + `SURAH_SEARCH_ALIASES` (`Al-Kahfi`, `At-Taubah`, `Al-Kautsar`, `Al-Mukminun`, dll.) + batch `getAyahsByKeys` (chunk 200).
- **UI, Tipografi Arab & Lisensi (`app/(tabs)/quran.tsx`, `app/quran/[surahId].tsx`, `app/settings.tsx`, `src/features/quran/tanzilLicense.ts`):**
  - Daftar Surah & Bookmark (`app/(tabs)/quran.tsx`): banner `"Terakhir Dibaca"`, search bar `minHeight: 48dp` debounced + paginasi `"Muat Lebih Banyak"` (`loaded` dari `total`), segmented control `Surah (114)` | `Bookmark (N)`, state error + tombol `Retry` terpisah untuk pencarian dan bookmark (tidak pernah menyamar sebagai hasil kosong), footer ringkas `Tanzil Project (CC BY 3.0)`.
  - Reader (`app/quran/[surahId].tsx`): header sticky (`Back` `48×48dp`, judul `numberOfLines={2}` aman untuk `DE` `360dp` + `1.35×` seperti `Al-Munaafiqoon`, sub ringkas `1 · 7 ayat` / `1 · 7 Verse`, trigger `Reading Options` → `BottomSheet` 4 opsi terjemahan + 4 preset `S/M/L/XL`), banner Bismillah terpisah untuk `112` surah, `initialScrollIndex` + `onLoad` + retry `scrollToIndex` tangguh (menangkap throw sinkron & promise rejection), `paddingBottom: insets.bottom + 48`, footer 2 tombol `minHeight: 48dp` (`← Sebelumnya` | `Berikutnya →`) tanpa atribusi di tengah.
  - Kontrak Tipografi Arab Utsmani: `ScheherazadeNew_400Regular`, `lineHeight` absolut **`52 / 60 / 68 / 80`**, `paddingVertical: 8`, `includeFontPadding: true`, `textAlign: 'right'`, `writingDirection: 'rtl'`, `allowFontScaling={false}`, natural wrapping (Al-Baqarah `2:282`, tanpa `numberOfLines` / fixed height / nested `<Text>` per kata).
  - **Lisensi penuh Tanzil:** `src/features/quran/tanzilLicense.ts` memuat blok copyright & `TERMS OF USE` lengkap verbatim dari header XML `quran-uthmani.xml` dan dirender langsung di `app/settings.tsx` (`testID="tanzil-copyright-notice"`).
  - i18n `id`, `en`, `de`: **`274` leaf keys** simetris, `0` string kosong, `0` emoji.
- **Ringkasan Review Lintas-Model (`codex/gpt-6.3-astra`, `reasoningEffort: high`):**
  - **13 temuan** diperbaiki dalam 1 batch pass:
    - **H1:** Pin `EXPECTED_TANZIL_SHA256` & verifikasi sebelum kompilasi.
    - **H2:** Bundel blok copyright penuh verbatim Tanzil (`tanzilLicense.ts`) di `app/settings.tsx`.
    - **M3:** Paginasi deterministik FTS5 (`searchAyahsFtsPage` + `totalCount` + tombol `"Muat Lebih Banyak"`).
    - **M4:** Serialisasi mutasi `user.db` & `useQuranStore` + banner `mutationError` (anti `UNIQUE constraint failed`).
    - **M5:** `initialScrollIndex` + `onLoad` + retry promise/throw `scrollToIndex` + padding bawah ekstra untuk ayat terakhir pendek.
    - **M6:** Validasi varian Bismillah per surah (`95`/`97` tasydid, `110` standar), tolak duplikasi leading Bismillah XML, pertahankan whitespace trailing TXT.
    - **M7:** State error & tombol retry eksplisit untuk pencarian dan bookmark (tidak lagi menyamar sebagai empty state).
    - **M8:** Default `--out` mengikuti `--schema-version` + guard `QURAN_DB_FILENAME === BUNDLED_QURAN_DB_FILENAME`.
    - **L9:** `SURAH_SEARCH_ALIASES` untuk ejaan populer Indonesia (`Al-Kahfi`, `At-Taubah`, `Al-Kautsar`, `Al-Mukminun`, dll.).
    - **L10:** Normalisasi `NFC` pada `tokenizeSearchQuery` (ekuivalensi `Güte` vs NFD `Gu\u0308te`).
    - **L11:** `numberOfLines={2}` pada judul header Reader (`Al-Munaafiqoon` aman di `DE` `360dp` + `1.35×`).
    - **L12:** Kapitalisasi Jerman surah `73` (`Der sich eingehüllt hat`), `74` (`Der sich bedeckt hat`), dan `83` (`Die das Maß kürzen`).
    - **L13:** Perluasan tes untuk timer `sabar`/`patience`/`Geduld`, NFC/NFD, paginasi `Allah`, concurrent toggle bookmark, recovery manager yang sama saat upgrade gagal, alias Indonesia, `TANZIL_COPYRIGHT_NOTICE` verbatim, dan retry `scrollToIndex` Reader.
- **Verification Gates Terakhir:**
  - `npx.cmd tsc --noEmit`: PASS (`0` error)
  - `npm.cmd run lint`: PASS (`0` error, **`0` warning**)
  - `npm.cmd test -- --ci`: PASS (**`18/18` suite, `234/234` test**, 0 warning `act(...)`)
  - `$env:TZ='Asia/Jakarta'; npx.cmd jest src/features/prayer/__tests__/prayerEngine.test.ts src/features/qibla/__tests__/qiblaMath.test.ts --ci`: PASS (`2/2` suite, **`33/33` test**)
  - `npx.cmd expo config --type public --json`: PASS (`allowBackup: false`, `hasSqliteFTS: true`, 7 izin disetujui, 8 `blockedPermissions` utuh tanpa `USE_EXACT_ALARM` / `ACCESS_BACKGROUND_LOCATION`)
  - Static hygiene (`index.ts`, `app/`, `src/`, `plugins/`, `modules/`): `reverseGeocodeAsync`, `@react-native-community/netinfo`, `USE_EXACT_ALARM`, `ACCESS_BACKGROUND_LOCATION`, `bypassDnd: true`, `allowBackup: true`, dan `quran_runtime_network` = **`0` hit**

---

## 2. Ruang Lingkup Milestone 5 — QA End-to-End, Prebuild / Dev Build & Kesiapan Rilis

1. **Verifikasi CNG Prebuild & Build Native (`expo prebuild` / `eas build --profile development`):**
   - Pastikan `npx.cmd expo prebuild --platform android` menghasilkan `AndroidManifest.xml` dengan `android:allowBackup="false"`, 0 izin terlarang, `res/raw/adhan_short.mp3`, `res/raw/keep.xml`, `ic_notification`, modul Kotlin `modules/qibla-sensor`, serta flags FTS5 pada `expo-sqlite`.
   - Verifikasi `npx.cmd expo-doctor` dan audit paket sebelum EAS cloud build (Android `.apk` dev/preview & kesiapan iOS `.ipa`).
2. **Checklist Uji Perangkat Fisik (Android & iOS):**
   - Mode pesawat (tanpa pernah online): Jadwal Berlin, Kiblat (bila magnetometer valid), dan Al-Qur'an penuh + FTS5 berjalan 100% + **0 request HTTP/HTTPS** di proxy capture (Charles/mitmproxy).
   - Al-Qur'an native: rendering harakat Utsmani `ScheherazadeNew_400Regular` (`S/M/L/XL`) tanpa clipping, scroll alami Al-Baqarah `2:282`, jump `"Terakhir Dibaca"` ke ayat awal/tengah/terakhir (termasuk ayat pendek terakhir), performa `FlashList` v2 60fps, dan persistence `user.db` lintas restart.
   - Jadwal & Notifikasi: headless WorkManager top-up (`adb`), airplane-mode 14 hari, small icon `ic_notification`, audio `prayer-adhan-v1`, degradasi `SCHEDULE_EXACT_ALARM` denied, dan `BOOT_COMPLETED`.
   - Kiblat native (`modules/qibla-sensor`): akurasi True North vs referensi, rotasi dial 60fps UI-thread, kalibrasi angka-8, interferensi magnet, iPad landscape.
   - Layout & Aksesibilitas: seluruh layar pada lebar **`360×640dp`**, bahasa **`DE`**, skala font **`1.35×`**, Light/Dark contrast WCAG AA, `reduced-motion`, TalkBack/VoiceOver.
3. **Finalisasi Rilis (Menunggu Input Eksternal IWKZ):**
   - Ganti bootstrap `iwkz-prayer-berlin.json` dengan ekspor resmi 2 tabel NocoDB `IWKZ-Dev` (`--normal` + `--leap` + `--hijri`).
   - Lengkapi data § 5 DDG Impressum, URL `https://iwkz.de/app-privacy`, dan konfirmasi pengurus IWKZ atas durasi Jumat + fallback luar Berlin.
   - Ganti placeholder `assets/audio/adhan_short.mp3` dengan rekaman resmi muadzin Masjid Al-Falah IWKZ atau CC0 ≤ 30 dtk.
   - Konfirmasi tertulis redistribusi terjemahan pihak ketiga (`id.indonesian`, `en.sahih`, `de.bubenheim`) bila diperlukan di luar lisensi non-komersial Tanzil.
   - Tetapkan kepemilikan akun Expo/EAS, Google Play Console (rekomendasi: akun Organisasi IWKZ e.V. via D-U-N-S), dan backup upload keystore.

---

## 3. Catatan Toolchain

- Shell Windows PowerShell 5.1 memblokir `npm.ps1` → **selalu gunakan `npm.cmd` / `npx.cmd`**, pisahkan perintah dengan `;`.
- `node:sqlite` (`DatabaseSync`) pada Node v22.24.0 dipakai untuk `scripts/build-quran-db.ts` dan `quranDatabase.test.ts` (muncul `ExperimentalWarning` standar Node, non-fatal).
- Rebuild `assets/db/quran_v1.db`: `npm.cmd run build:quran-db` (file mentah Tanzil di-cache di `.cache/tanzil/`, diabaikan git).
