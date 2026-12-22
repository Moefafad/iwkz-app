# PRD — IWKZ Berlin Native Mobile App (`iwkz-app`)

**Versi:** 1.1 (Final Fase 1 — terverifikasi cross-review `claude-opus-5-6` & `claude-sonnet-5-6`)  
**Organisasi:** Indonesischer Weisheits- & Kulturzentrum e.V. (IWKZ e.V.) / Masjid Al-Falah Berlin (`iwkz.de`)  
**Alamat Masjid:** Feldzeugmeisterstr. 1, 10557 Berlin, Jerman (`52.5256° N, 13.3563° E`)  
**Platform MVP:** Android-first (React Native + Expo, 100% siap build iOS tanpa macOS via EAS Build)  
**Status:** Disetujui & siap handoff ke Fase 2 (Setup & Implementasi)  

---

## 1. Ringkasan Eksekutif & Tujuan Produk

### 1.1 Masalah yang Diselesaikan
Jamaah muslim Indonesia di Berlin membutuhkan aplikasi ibadah harian yang:
1. **Akurat sesuai jadwal Masjid Al-Falah IWKZ Berlin:** Jadwal sholat di aplikasi generik (mis. Muslim Pro) sering berbeda dari jadwal resmi IWKZ akibat perbedaan metode hisab dan aturan lintang tinggi musim panas di Berlin (`52.52° N`).
2. **Bebas iklan & privasi bersih:** Aplikasi populer dipenuhi iklan, tracker pihak ketiga, dan paywall. MVP v1 hadir **100% bebas iklan** dan **zero-telemetry**.
3. **Fondasi ekosistem komunitas:** Menjadi basis digital komunitas ngaji IWKZ Berlin sebelum fitur komunitas (kajian, pengumuman, akun, donasi) dibangun di v2+.

### 1.2 Target Pengguna (Persona Utama)
- **Jamaah aktif & pengurus IWKZ Berlin:** Mahasiswa, keluarga, dan pekerja Indonesia di Berlin/Brandenburg yang sholat di Masjid Al-Falah atau mengikuti jadwal IWKZ di rumah/kantor.
- **Musafir/pendatang muslim Indonesia di Jerman:** Membutuhkan jadwal akurat offline, arah kiblat jujur (tanpa panah palsu), dan baca Al-Qur'an offline dengan terjemahan ID/EN/DE.

### 1.3 KPI & Kriteria Sukses MVP v1
- **Adopsi:** ≥ **100 instalasi** dalam 30 hari pertama pasca rilis publik.
- **Reliabilitas offline:** Jadwal Berlin, Kiblat (saat sensor valid), dan Al-Qur'an penuh bekerja 100% dalam mode pesawat setelah instalasi pertama.
- **Privasi & nol gangguan:** 0 iklan, 0 SDK analytics/crash pihak ketiga, 0 akun wajib, 0 request jaringan tersembunyi (diverifikasi proxy capture).
- **Tujuan pembelajaran:** Proyek native mobile app pertama pemilik proyek dengan arsitektur *feature-first* yang bersih dan teruji.

---

## 2. Evaluasi Pendekatan & Keputusan Stack

### 2.1 Perbandingan Opsi Stack
| Pendekatan | Kelebihan | Trade-off | Keputusan |
| :--- | :--- | :--- | :--- |
| **React Native + Expo (TypeScript)** | Satu codebase Android + iOS; selaras dengan stack Next.js/React tim `IWKZ-Dev`; `Node.js` & `Git` sudah terpasang di Windows; EAS Cloud Build meniadakan kebutuhan macOS lokal | Custom Adhan & exact alarm Android + sensor kompas `TYPE_ROTATION_VECTOR` wajib memakai Expo Development Build (`prebuild`/CNG), bukan Expo Go | **DIPILIH** |
| **Flutter (Dart, Riverpod, GoRouter)** | Rendering Arab & animasi 60fps solid | Bahasa baru (Dart), butuh setup Flutter SDK + JDK + Android Studio (~10 GB) di Windows, terpisah dari stack web `IWKZ-Dev` | Ditolak |
| **Native Android (Kotlin + Jetpack Compose)** | Akses API Android paling langsung | ~40–50% jamaah Berlin memakai iPhone; ekspansi iOS memaksa rewrite 100% | Ditolak |

### 2.2 Strategi Starter & Library Inti Terkunci
- **Starter:** Struktur ramping *feature-first* terinspirasi `obytes/react-native-template-obytes`, di-bootstrap bersih dari `create-expo-app` (bukan clone penuh boilerplate enterprise Obytes/Ignite).
- **Stack terkunci:**
  - Framework: **Expo SDK stabil terbaru** (New Architecture enabled, TypeScript strict mode)
  - Routing: **Expo Router** (typed routes)
  - Styling: **NativeWind** (semantic tokens Light/Dark)
  - Database terstruktur: **`expo-sqlite`** (`enableFTS: true`, `quran_v1.db` read-only + `user.db` read-write)
  - Preferences lokal: **`react-native-mmkv` v4** (memerlukan `react-native-nitro-modules`, dibangun via Expo prebuild; tanpa fallback AsyncStorage ganda)
  - State UI: **Zustand**
  - Internasionalisasi: **`i18next` + `react-i18next` + `expo-localization`** (`id`, `en`, `de`)
  - Notifikasi exact alarm: **`react-native-notify-kit`** (fork aktif penerus `@notifee/react-native` yang telah diarsipkan 2026-04-07; pin versi eksak, terverifikasi Expo SDK 57/58 + New Architecture) dibungkus dalam satu antarmuka abstrak **`NotificationScheduler`**. *Exit path:* `expo-notifications` (dengan catatan trade-off bahwa paket tersebut membawa layanan Firebase Messaging di manifest).
  - Background reschedule harian: **`expo-background-task`** (untuk top-up jendela alarm agar notifikasi tidak berhenti diam-diam setelah beberapa hari)
  - Jadwal fallback luar Berlin: **`adhan`** + pustaka timezone IANA deterministik (mis. `date-fns-tz` / Luxon / Temporal polyfill)
  - Sensor Kiblat akurasi tinggi: **Local Expo Native Module kecil (`modules/qibla-sensor`)** di Android memakai `Sensor.TYPE_ROTATION_VECTOR` + listener akurasi `TYPE_MAGNETIC_FIELD` terpisah + `android.hardware.GeomagneticField` (menghindari kelemahan `expo-location` Android yang memakai fusi akselerometer+magnetometer mentah dan filter 2°). Di iOS memakai `CLLocationManager` dengan `headingAccuracy` mentah (`<= 15°`). Izin & koordinat GPS tetap memakai **`expo-location`** (foreground only; **`reverseGeocodeAsync` DILARANG**).
  - Deteksi konektivitas jujur: **`expo-network`** (`getNetworkStateAsync().isInternetReachable === true`; **`@react-native-community/netinfo` DILARANG** karena default reachability-nya menghubungi `clients3.google.com/generate_204`).
  - List performa tinggi: **`@shopify/flash-list`**
  - Animasi, ikon, haptics: **`react-native-reanimated`**, **`react-native-safe-area-context`**, **`lucide-react-native`**, **`expo-haptics`**, **`expo-splash-screen`**
  - Validasi schema & testing: **`zod`**, **Jest + React Native Testing Library**

### 2.3 Strategi Distribusi & Kepemilikan Akun (Keputusan Pra-Fase-2)
- **Rekomendasi utama — Akun Organisasi Google Play Console (IWKZ e.V.):**
  - Mendaftarkan akun publisher atas nama **IWKZ e.V.** (memerlukan **D-U-N-S Number** organisasi Jerman, biaya $25 sekali bayar).
  - Keunggulan: menghindari aturan wajib *12 closed testers × 14 hari berturut-turut* yang berlaku pada akun personal baru (pasca 2023-11-13), legal publisher konsisten dengan Impressum `iwkz.de`, dan aset keystore/Play tetap milik komunitas.
- **Alternatif sementara — Akun Personal ($25):** Jika D-U-N-S belum siap, rekrut **15–20 jamaah IWKZ** (buffer dari minimal 12) untuk opt-in di track **Google Play Closed Testing selama 14 hari penuh berturut-turut** (catatan: distribusi `.apk` sideload **tidak** dihitung oleh Google).
- **Kepemilikan Aset:** Pemilik proyek & pengurus IWKZ perlu menetapkan penanggung jawab **EAS account**, **Google Play Console**, dan **Android upload keystore backup** sebelum rilis pertama, serta mendaftarkan package ID & signing key sejak awal mengantisipasi kebijakan *Android Developer Verification* (ekspansi global 2027).

---

## 3. Ruang Lingkup MVP v1, User Flow & Acceptance Criteria

### 3.1 F1 — Waktu Sholat Berlin + Notifikasi Offline

**Temuan Sumber Data Aktual `iwkz.de` & Model Data Hybrid:**
- Backend resmi `IWKZ-Dev` (`iwkz-backend`) menyimpan **2 tabel NocoDB perpetual berdasarkan `DD.MM`** (tahun biasa 365 hari & tahun kabisat 366 hari) dalam basis waktu **CET**, lalu menambahkan **+1 jam saat CEST** pada runtime. Tanggal Hijriah berasal dari cache IslamicFinder. Jadwal **Sholat Jumat Masjid Al-Falah** (`web-iwkz-2.0`) adalah **`12:30` saat CET** dan **`13:30` saat CEST**.
- **Aturan Build & Penyimpanan Lokal (Anti Double-DST):**
  - Minta kedua tabel mentah NocoDB (normal + leap) + data Hijriah dari `IWKZ-Dev`.
  - Script build-time menormalisasi `HH:mm` (zero-padded, mis. `03:52`) sebagai **Berlin wall-clock time** (`timeBasis: "Europe/Berlin-wall"`) atau menyimpan tabel perpetual CET + satu fungsi tunggal `resolveIwkzBerlinDay(date)` yang menerapkan konversi `Europe/Berlin` CET/CEST persis satu kali (tidak pernah menambah +1 jam dua kali!).
  - Karena tabel `DD.MM` bersifat **perpetual (tidak kedaluwarsa di 2030)**, mode `IWKZ Berlin` tetap valid lintas tahun tanpa jatuh ke kalkulasi `adhan` pada 2030.
- **Aturan Jam, Timezone & Rollover:**
  - Dalam mode `IWKZ Berlin`, seluruh jam jadwal di-parse sebagai **epoch instant pada zona waktu `Europe/Berlin`**, bukan zona waktu perangkat (harus tetap akurat meski HP diatur ke `Asia/Jakarta`).
  - **"Sholat Berikutnya" & Countdown:** Melewati `Syuruq` (hanya 5 waktu wajib). Setelah `Isya` berlalu, countdown otomatis bergulir ke **`Subuh` esok hari**. Refresh otomatis pada tengah malam Berlin (`00:00 Europe/Berlin`) dan setiap app kembali ke foreground.
  - **Tanggal Hijriah:** Simpan `hijriahDate`, `hijriahMonth` (enum terlokalisasi ID/EN/DE), dan `hijriahYear`. Pergantian tanggal Hijriah mengikuti pergantian hari kalender Berlin (`00:00`, konsisten dengan `iwkz.de`), disertai catatan kecil *"Dapat berbeda ±1 hari dari hasil rukyat"*. Jika data Hijriah IWKZ tidak tersedia untuk tanggal tertentu (atau di mode fallback luar Berlin), gunakan konversi offline tabular/Umm al-Qura.
- **Sumber Fallback (Offline di Luar Berlin):**
  - Aktif hanya jika pengguna memilih mode lokasi `Auto GPS` dan posisi berada di luar radius Berlin dengan **histeresis**: masuk mode `Auto` saat jarak **> 30 km** dari Masjid Al-Falah (`52.5256, 13.3563`), kembali ke mode `IWKZ Berlin` saat jarak **< 25 km**.
  - **Parameter Fallback Default (menunggu konfirmasi pengurus IWKZ):** Metode `MuslimWorldLeague` (MWL), Madzhab Ashar `Shafi`, aturan lintang tinggi **`SeventhOfTheNight`** (pada 21 Juni di Berlin menghasilkan Subuh `03:42` / Isya `22:35` — paling mendekati jadwal resmi IWKZ `03:15` / `22:52` dibanding `MiddleOfTheNight` `01:08`/`01:09`), pembulatan ke menit terdekat. Khusus mode fallback, `Isya` diizinkan melewati tengah malam (`00:xx`). Catat di UI bahwa jam dapat meloncat di batas 25/30 km.
  - **Auto GPS Privacy & Offline Naming:** Koordinat GPS terakhir dibulatkan ke 2 desimal (`~1 km`) dan disimpan lokal di MMKV hanya agar background rescheduler tetap bisa bekerja (diungkapkan di Kebijakan Privasi). **Dilarang** memanggil `reverseGeocodeAsync`; tampilkan nama kota dari daftar kota offline Eropa/DACH kompak terbundel atau fallback label `Auto · GPS`. Tampilkan badge peringatan jika posisi GPS terakhir berumur > 24 jam.

**Alur Notifikasi & Izin:**
1. Ketuk tombol lonceng pada baris waktu sholat → buka **Bottom Sheet Radio Picker** (`Adzan` / `Standar` / `Mati`; khusus `Syuruq` hanya `Standar` / `Mati`, default `Mati`).
2. **Alur izin berlaku untuk aktivasi PERTAMA dari alert apa pun** (`Adzan`, `Standar`, maupun pengingat pra-sholat): minta `POST_NOTIFICATIONS` (Android 13+) dan cek `SCHEDULE_EXACT_ALARM` (Android 12+/14+ default denied pada instalasi baru).
3. **State Ditolak (Denied State):** Jika `SCHEDULE_EXACT_ALARM` ditolak atau dicabut pengguna di Settings OS, degradasi aman ke alarm inexact + tampilkan banner persisten *"Notifikasi tepat waktu belum aktif — pengingat dapat terlambat"* dengan tombol pintasan ke Settings izin alarm; verifikasi ulang izin setiap kali app kembali ke foreground.
4. **Budget Trigger & Background Top-Up (Anti Mati Setelah 7 Hari):**
   - Hormati batas **≤ 45 trigger aktif** (di bawah limit 50 trigger milik `react-native-notify-kit`). Hitung jumlah hari jendela dinamis sesuai jumlah slot aktif (mis. 5 sholat + 5 pra-sholat = 10/hari → jendela 4 hari = 40 trigger + 1 trigger pengingat akhir).
   - Jadwalkan tugas harian **`expo-background-task`** untuk melakukan top-up otomatis jendela trigger.
   - Selalu jadwalkan 1 trigger pengaman di akhir jendela: *"Buka IWKZ App untuk melanjutkan notifikasi Adzan"* apabila OEM membekukan background task.

**Acceptance Criteria (F1):**
- [ ] **Golden DST & Kabisat Tests:** `2026-03-28` Subuh `03:52` (CET), `2026-03-29` Subuh `04:49` (CEST), pasangan transisi Oktober 2026 (CEST→CET), serta `2028-02-29` (kabisat) cocok 0 menit terhadap PDF resmi `iwkz.de`.
- [ ] Saat zona waktu perangkat diubah ke `Asia/Jakarta` dalam mode `IWKZ Berlin`, countdown & epoch alarm tetap menghitung waktu Berlin dengan benar.
- [ ] Setelah `Isya`, countdown langsung berganti ke `Subuh` besok; `Syuruq` dilewati dari "Sholat Berikutnya" dan tidak punya opsi `Adzan`.
- [ ] Kartu Sholat Jumat menampilkan `12:30` pada musim CET dan `13:30` pada musim CEST (setelah konfirmasi pengurus IWKZ).
- [ ] Uji perangkat fisik tanpa membuka app selama **14 hari** (atau simulasi clock + background task): notifikasi tetap terjaga berkat `expo-background-task` dan trigger pengaman akhir tetap terpasang.
- [ ] `BOOT_COMPLETED` mengaktifkan kembali trigger tersimpan setelah reboot; dalam mode Berlin epoch instants tetap valid meski timezone perangkat berubah; mode Auto GPS mengecek ulang lokasi saat app kembali ke foreground (atau via receiver opsional).
- [ ] Mencabut izin `SCHEDULE_EXACT_ALARM` di OS lalu membuka app memunculkan banner peringatan + fallback inexact tanpa crash.
- [ ] Mode pesawat (tanpa pernah online): jadwal Berlin, countdown, dan notifikasi lokal berjalan 100%.

### 3.2 F2 — Kiblat Finder (Strict High-Accuracy Only)

**Kebijakan Akurasi Ketat (Terkunci):**
- **Target Ka'bah:** `21.422487° N, 39.826206° E`.
- **Bearing Masjid Al-Falah Berlin (`52.5256° N, 13.3563° E`):** **`136.62°`** (tampil `136,6° SE` di ID, `136.6° SE` di EN, `136,6° SO` di DE), jarak great-circle **`4.133 km`**.
- **Dilarang keras** menampilkan panah kompas statis, arah manual, atau status hijau ketika perangkat tanpa magnetometer, izin lokasi tidak tersedia, ponsel terlalu miring, atau akurasi sensor tidak memenuhi ambang numerik.

**Arsitektur Sensor Akurasi Tinggi (`modules/qibla-sensor`):**
- **Android:** Local Expo native module membaca `Sensor.TYPE_ROTATION_VECTOR` (azimuth terkompensasi kemiringan + `headingAccuracy` radians), listener `Sensor.TYPE_MAGNETIC_FIELD` terpisah khusus status `SENSOR_STATUS_ACCURACY_*` dan magnitudo medan magnet (`µT`), serta `android.hardware.GeomagneticField` sebagai **satu-satunya sumber deklinasi True North** (jangan pernah terapkan koreksi deklinasi ganda!).
  - **Gerbang numerik Android:** `magAccuracy >= SENSOR_STATUS_ACCURACY_MEDIUM (2)` (hijau ideal di `HIGH (3)`), magnitudo medan magnet dalam rentang wajar bumi (`25–75 µT`; Berlin normal `~50 µT`), sudut kemiringan ponsel dari bidang datar `<= 25°`.
- **iOS (siap porting):** `CLLocationManager` heading dengan `trueHeading >= 0` dan raw `headingAccuracy <= 15°`.
- **Validasi WMM Offline:** Unit test verifikasi deklinasi Berlin (`52.5256, 13.3563`, tanggal `2026-12-22`) terhadap nilai NOAA/WMM2025: **`+5.2° ± 0.3°`** (`geomagnetism` 0.2.0 menghasilkan `+5.20°`).

**Mesin Status (State Machine) Prioritas Ketat:**
Urutan prioritas evaluasi (dari tertinggi ke terendah):
`ERROR_NO_MAGNETOMETER > NEEDS_PERMISSION > LOCATION_OFF > ACQUIRING_LOCATION > CHECKING > TILT_WARNING > NEEDS_CALIBRATION > LIVE_ALIGNED / LIVE_TRACKING`

| State | Kondisi Masuk | UI & Aksi |
| :--- | :--- | :--- |
| `ERROR_NO_MAGNETOMETER` | Perangkat tidak punya hardware `TYPE_MAGNETIC_FIELD` / `TYPE_ROTATION_VECTOR` | **Tanpa dial/panah.** State permanen: diagnostik hardware + jika `isInternetReachable === true` aktifkan tombol `"Buka Google Qibla Finder (Online)"` (`https://qiblafinder.withgoogle.com`, tangani error jika browser gagal buka); jika offline, tombol disabled + teks di luar tombol `"Memerlukan koneksi internet"`. |
| `NEEDS_PERMISSION` | Izin foreground location belum diberikan / ditolak | **Tanpa dial/panah.** Penjelasan kebutuhan True North + tombol `"Izinkan Lokasi"` (atau `"Buka Pengaturan Izin"` jika ditolak permanen) + tombol online Google Qibla Finder bila online. |
| `LOCATION_OFF` | Layanan GPS/Lokasi OS dimatikan | **Tanpa dial/panah.** Tombol `"Aktifkan Lokasi"` (pintasan settings lokasi) + opsi online Google Qibla Finder bila online. |
| `ACQUIRING_LOCATION` | Izin & GPS aktif, menunggu fix koordinat (timeout 10 dtk; dapat pakai last-known fix < 1 jam untuk start cepat sambil perbarui) | Indikator tunggu ringan (bukan error!). Jika timeout 10 dtk tanpa fix, tawarkan retry atau Google Qibla Finder bila online. |
| `CHECKING` | Izin + koordinat sudah ada; menunggu pembacaan sensor stabil (timer **2,5 detik dimulai BARU setelah izin & fix tersedia**) | Loading singkat; bila sensor tetap gagal emit data valid > 2,5 dtk → masuk `NEEDS_CALIBRATION` (maks 2× retry sebelum menampilkan fallback online). |
| `TILT_WARNING` | Kemiringan ponsel `> 25°` dari bidang datar | Dial meredup (konfirmasi hijau nonaktif), banner amber `"Letakkan ponsel mendatar"`. |
| `NEEDS_CALIBRATION` | `magAccuracy < 2` atau medan magnet di luar `25–75 µT` (interferensi logam/magnet) | Dial meredup, kartu/sheet kalibrasi gerakan angka-8 + tombol `"Cek Lagi"` + opsi Google Qibla Finder (bila online). |
| `LIVE_TRACKING` | Sensor & kemiringan valid, selisih sudut di luar toleransi | Dial berputar halus 60fps (Reanimated UI thread, wraparound `359°↔0°` mulus) dengan **indeks atas tetap pada ponsel** dan **penanda Ka'bah pada dial**; instruksi teks dinamis (`"Putar ke kanan 24°"` / `"Putar ke kiri 12°"`). |
| `LIVE_ALIGNED` | **Histeresis:** masuk saat selisih `<= 3°`, keluar baru saat selisih `> 5°` | Cincin emerald aktif, pill `"Arah Kiblat Tepat"`, haptic success **1×** saat masuk + cooldown 3 detik. |

**Acceptance Criteria (F2):**
- [ ] Unit test bearing great-circle Masjid Al-Falah Berlin (`52.5256, 13.3563` → `21.422487, 39.826206`) = **`136.62° ± 0.05°`** dan jarak **`4.133 ± 5 km`**.
- [ ] Unit test deklinasi Berlin 2026-12-22 = **`+5.2° ± 0.3°`** (single declination source, tidak diterapkan ganda).
- [ ] Ponsel diam menghadap tepat ke Utara magnetik (`0°`) tetap mengemit heading normal (tidak memicu false error).
- [ ] Transisi `359° → 1°` tidak memutar dial 358°; histeresis `enter <= 3° / exit > 5°` teruji di unit test.
- [ ] Perangkat tanpa magnetometer selalu menampilkan `ERROR_NO_MAGNETOMETER` tanpa panah; saat offline, tombol Google Qibla Finder nonaktif (cek `expo-network` `isInternetReachable`, bukan `isConnected` saja).
- [ ] Semua sensor berhenti segera saat pengguna pindah tab atau app masuk background.

### 3.3 F3 — Baca Al-Qur'an (Offline-First)

**Cakupan, Provenance & Integritas Data:**
- **114 Surah / 6.236 Ayat** dibundel 100% offline dalam **`assets/db/quran_v1.db`** (nama file berversi!).
- **Format Sumber Teks Arab (Wajib Anti-Duplikasi Bismillah):**
  - Gunakan **Tanzil XML (`quran-uthmani.xml`)** sebagai input utama `scripts/build-quran-db.ts` karena XML Tanzil memisahkan atribut `bismillah` secara eksplisit dari teks ayat 1.
  - Sebagai pertahanan berlapis (bila memakai `.txt`), simpan `text_uthmani` verbatim tanpa mengubah teks mentah dan catat `bismillah_prefix_len` yang menerima tepat **2 varian resmi Tanzil v1.1** — `بِسْمِ...` (110 surah) dan **`بِّسْمِ...` dengan tasydid ekstra pada Surah 95 (At-Tin) & Surah 97 (Al-Qadr)** — hanya pada `ayah_number = 1` kecuali Surah 1 dan Surah 9; script build wajib melakukan `assert(matchedBismillahCount === 112)`.
  - Unit test wajib pada: **Surah 1** (Al-Fatihah: 7 ayat, Bismillah adalah Ayat 1, tanpa banner duplikat), **Surah 2** (Al-Baqarah: banner terpisah + `الم`), **Surah 9** (At-Tawbah: tanpa banner Bismillah), **Surah 27:30** (Bismillah di tengah ayat tetap utuh), **Surah 95** & **Surah 97** (tidak ada duplikasi Bismillah!).
- **Terjemahan (3 bahasa + opsi Arab saja):**
  - `ID` — Kemenag RI (`id.indonesian` via Tanzil)
  - `EN` — Sahih International (`en.sahih` via Tanzil)
  - `DE` — **Bubenheim & Elyas (`de.bubenheim` via Tanzil)** — dikunci (terverifikasi 6.236 ayat lengkap).
- **Sumber Metadata Surah (`surahs`):** `name_ar`, `name_latin`, `revelation_type`, `ayah_count`, `juz`, `page` diambil dari **`quran-data.xml` Tanzil (CC BY 3.0)**; nama arti terlokalisasi (`name_id`, `name_en`, `name_de`) diambil dari header resmi terjemahan terkait atau tabel kurasi open-source dengan lisensi dicatat di `scripts/SOURCES.md`.
- **Pembaruan DB & Arsitektur Dual SQLite:**
  - `quran_v1.db` dikemas dengan `PRAGMA journal_mode=DELETE;` dan dibuka `PRAGMA query_only=ON;`. Saat versi baru (mis. `quran_v2.db`) rilis di update app mendatang, app mengimpor file baru, memverifikasi `meta.schema_version` + `COUNT(*) === 6236`, lalu menghapus file lama `quran_v*.db`.
  - `user.db` (terpisah, `PRAGMA journal_mode=WAL;`) menyimpan `bookmarks` dan `reading_progress` sehingga pembaruan konten Qur'an tidak pernah menghapus data pengguna.
- **Pencarian FTS5 Akurat:**
  - Aktifkan `enableFTS: true` pada plugin `expo-sqlite`.
  - Prebuild index FTS5 pada build time (`trigram` untuk mendukung pencarian substring/imbuhan bahasa Indonesia seperti `sabar` → `bersabar`/`kesabaran` = 92 ayat, atau `unicode61` + prefix `*` untuk bahasa Jerman `Geduld*` = 14 ayat; evaluasi ukuran DB saat build Fase 2 dengan target ukuran akhir `quran_v1.db <= 14 MB`).
  - Wajib **sanitasi/escape** karakter khusus FTS5 (`"`, `(`, `)`, `*`, `-`, `:`, operator `AND`/`OR`/`NOT`) agar input bebas tidak pernah melempar syntax error, serta filter query hanya pada kolom bahasa terjemahan aktif.
- **Kontrak Ayat Panjang (Al-Baqarah 2:282):** Natural text wrapping, tanpa `numberOfLines`, tanpa fixed item height, tanpa nested `<Text>` per kata; `FlashList` memakai `estimatedItemSize`; fitur "Lanjutkan Baca" scroll ke awal kartu ayat terakhir dibaca.

**Acceptance Criteria (F3):**
- [ ] Total ayat terverifikasi = `6.236`; SHA-256 file mentah Tanzil + opsi unduhan tercatat dan terverifikasi di `scripts/build-quran-db.ts`.
- [ ] Unit tests lolos untuk Surah `1`, `2`, `9`, `27:30`, `95`, dan `97`.
- [ ] Pencarian `"sabar"` (ID), `"patience"` (EN), `"Geduld"` (DE), serta input karakter khusus (`"sabar (test` / `OR -`) berjalan offline ≤ 200 ms tanpa crash.
- [ ] Seluruh harakat Utsmani tampil utuh tanpa terpotong di Android (`ScheherazadeNew_400Regular`, `lineHeight` absolut `52/60/68/80`, `includeFontPadding: true`, `paddingVertical: 8`).
- [ ] Upgrade simulasi `quran_v1.db` → `quran_v2.db` mempertahankan 100% bookmark & `reading_progress` di `user.db`.
- [ ] Halaman **Tentang & Lisensi** memuat **blok copyright penuh Tanzil Project** (`tanzil.net`, CC BY 3.0), bukan sekadar tautan.

### 3.4 F4 — Lokalisasi (ID/EN/DE), Pengaturan & Kepatuhan DSGVO / § 5 DDG

- **Bahasa UI:** `id` (default awal; auto-detect `de`/`en`/`id` dari locale perangkat saat first launch), `en`, `de`. Semua teks UI berada di `src/shared/i18n/{id,en,de}.json`.
- **Zero-Telemetry & Kebersihan Manifest (Terkunci):**
  - Nol SDK analytics, crash reporting, atau iklan di binary v1.0.
  - **`android.allowBackup: false`** wajib di `app.json` agar Android Auto Backup tidak mengunggah `user.db` (bookmark & progres baca Qur'an = indikasi keyakinan agama, Art. 9 DSGVO) ke Google Drive tanpa izin eksplisit.
  - **`android.blockedPermissions`** di `app.json` untuk memblokir izin berlebih dari library/template (`SYSTEM_ALERT_WINDOW`, `ACCESS_NOTIFICATION_POLICY`, `READ_PHONE_STATE`, dll.).
- **Impressum (§ 5 DDG Jerman) & Datenschutzerklärung:**
  - Layar `Tentang & Privasi` wajib memuat: nama resmi + bentuk hukum (`Indonesischer Weisheits- & Kulturzentrum e.V.`), alamat (`Feldzeugmeisterstr. 1, 10557 Berlin`), email (`info@iwkz.de`), **Vertretungsberechtigter Vorstand (Ketua/Pengurus berwenang)**, **Registergericht** (mis. Amtsgericht Charlottenburg), dan **VR-Nummer** (input dari pengurus IWKZ sebelum rilis publik).
  - **URL Kebijakan Privasi ter-hosting (wajib untuk Google Play & DSGVO):** publikasikan halaman statis `https://iwkz.de/app-privacy` (dalam `DE`, `ID`, `EN`) yang menjelaskan: penyimpanan lokal 100% di perangkat, penggunaan lokasi foreground & koordinat dibulatkan (bila Auto GPS diaktifkan), tautan eksternal ke Google Qibla Finder, pembaruan opsional JSON `iwkz.de` (log IP standar web server), serta pemrosesan teknis oleh Google Play Store.

**Acceptance Criteria (F4):**
- [ ] Inspeksi merged release `AndroidManifest.xml` memastikan `android:allowBackup="false"` dan tidak ada izin di luar daftar yang disetujui.
- [ ] Proxy capture (Charles/mitmproxy) saat penggunaan normal offline (buka Jadwal, Kiblat, baca & cari Al-Qur'an, ganti Pengaturan) menunjukkan **0 request HTTP/HTTPS** dari aplikasi.
- [ ] Seluruh layar & tombol lolos uji bahasa **Jerman (`DE`)** pada lebar layar `360dp` dan skala font sistem `1.35×` tanpa teks terpotong.

---

## 4. Non-Goals & Anti-Goals (Batasan MVP v1)

**Non-Goals (Ditunda ke v2+):**
- Login/akun jamaah, profil, sync lintas perangkat.
- Kalender kajian, pendaftaran event, push pengumuman pengurus, atau berita `iwkz.de`.
- Donasi/Zakat/Infaq (Stripe via browser eksternal `iwkz.de/donasi`).
- Tampilan Mushaf halaman 15 baris, audio murottal, tajwid berwarna, tafsir, transliterasi Latin.
- Widget layar utama (AppWidget) & Wear OS; rilis publik iOS App Store.

**Anti-Goals:**
- Iklan dalam bentuk apa pun.
- Kompas statis/perkiraan atau penanda hijau saat sensor tidak valid.
- SDK telemetry/analytics tersembunyi, `reverseGeocodeAsync`, `NetInfo` ping Google, atau `allowBackup: true`.
- Izin lokasi latar belakang (`ACCESS_BACKGROUND_LOCATION`) atau izin `USE_EXACT_ALARM` yang berisiko ditolak Google Play Policy.
- Mem-bypass mode Silent / Do Not Disturb OS pada notifikasi Adzan (v1 menghormati pengaturan Silent/DND perangkat).

---

## 5. Arsitektur Teknis & Skema Data

### 5.1 Struktur Folder (`feature-first`, terinspirasi Obytes)
```text
iwkz-app/
├── app/                          # Expo Router (routing tipis)
│   ├── _layout.tsx               # Fonts + SplashScreen, Theme, i18n, DB init, Notif/Bg task
│   ├── (tabs)/
│   │   ├── _layout.tsx           # 3-tab bar: Jadwal | Kiblat | Al-Qur'an
│   │   ├── index.tsx             # Tab 1: Waktu Sholat (ScrollView)
│   │   ├── qibla.tsx             # Tab 2: Kiblat Finder
│   │   └── quran.tsx             # Tab 3: Daftar Surah & Bookmark
│   ├── quran/[surahId].tsx       # Stack: Reader Al-Qur'an per ayat
│   └── settings.tsx              # Stack: Pengaturan, Izin, Impressum & Privasi
├── modules/
│   └── qibla-sensor/             # Local Expo native module (TYPE_ROTATION_VECTOR + GeomagneticField)
├── plugins/
│   └── with-adhan-sound.ts       # Local Expo withDangerousMod plugin -> res/raw/adhan_short.mp3 + keep.xml
├── src/
│   ├── features/
│   │   ├── prayer/               # Perpetual IWKZ table + Berlin DST resolver, adhan fallback, NotificationScheduler
│   │   ├── qibla/                # Bearing math, state machine, hysteresis, calibration, expo-network check
│   │   ├── quran/                # Dual SQLite repos, FTS5 sanitizer, bookmarks, reading_progress
│   │   └── settings/             # MMKV v4 store, locale/theme switcher, DSGVO credits
│   ├── shared/
│   │   ├── components/           # Button, Card, Badge, IconButton, BottomSheet, EmptyState
│   │   ├── theme/                # Semantic tokens Light/Dark & per-weight typography
│   │   └── i18n/                 # id.json, en.json, de.json
│   └── lib/                      # db.ts, storage.ts, network.ts, clock.ts, cities-dach.json
├── assets/
│   ├── data/iwkz-prayer-berlin.json
│   ├── db/quran_v1.db            # Pre-built read-only content DB (journal_mode=DELETE)
│   ├── audio/adhan_short.mp3     # <= 30 dtk, lowercase, lisensi CC0/permissive terverifikasi
│   └── fonts/                    # Lexend (500/600/700), SourceSans3 (400/600), ScheherazadeNew (400)
├── scripts/                      # Build-time: build-quran-db.ts, build-iwkz-prayer-json.ts, SOURCES.md
└── docs/                         # PRD.md, DESIGN.md, HANDOFF-FASE-2.md, mockups/
```

### 5.2 Skema JSON Jadwal Sholat IWKZ (`iwkz-prayer-berlin.json`)
Mendukung tabel perpetual CET (`normal` + `leap`) dengan `timeBasis` eksplisit untuk mencegah double-DST:
```json
{
  "schemaVersion": 2,
  "source": "iwkz.de",
  "timeBasis": "CET-perpetual",
  "mosque": {
    "name": "Masjid Al-Falah IWKZ Berlin",
    "address": "Feldzeugmeisterstr. 1, 10557 Berlin",
    "latitude": 52.5256,
    "longitude": 13.3563,
    "timezone": "Europe/Berlin",
    "jumat": { "cet": "12:30", "cest": "13:30" }
  },
  "updatedAt": "2026-12-22",
  "tables": {
    "normal": {
      "22.12": { "subuh": "06:07", "terbit": "08:08", "dzuhur": "12:10", "ashr": "13:43", "maghrib": "16:01", "isya": "17:48" }
    },
    "leap": {
      "29.02": { "subuh": "05:09", "terbit": "06:55", "dzuhur": "12:20", "ashr": "15:11", "maghrib": "17:44", "isya": "19:22" }
    }
  },
  "hijriOverrides": {
    "2026-12-22": { "day": 13, "month": "RAJAB", "year": 1448 }
  }
}
```
*Aturan validasi `zod` build-time:* 365 entri unik pada `normal`, 366 entri unik pada `leap`, format `HH:mm` zero-padded, urutan monotonik (`subuh < terbit < dzuhur < ashr < maghrib < isya`), plus verifikasi **golden tests** terhadap PDF resmi `iwkz.de` (`2026-03-28`, `2026-03-29`, transisi Oktober, `2028-02-29`).

### 5.3 Skema SQLite (`quran_v1.db` + `user.db`)
- **`quran_v1.db` (read-only, `journal_mode=DELETE`, dibuka `query_only=ON`):**
  - `surahs(id PK 1..114, name_ar, name_latin, name_id, name_en, name_de, revelation_type, ayah_count, has_standalone_bismillah)`
  - `ayahs(id PK, surah_id, ayah_number, text_uthmani, bismillah_prefix_len DEFAULT 0, trans_id, trans_en, trans_de, juz, page)`
  - `ayahs_fts` (`VIRTUAL TABLE ... USING fts5(trans_id, trans_en, trans_de, content='ayahs', content_rowid='id', tokenize='trigram')` — atau `unicode61` jika ukuran DB > 14 MB)
  - `meta(key PK, value)` — `schema_version`, `tanzil_source_format`, `tanzil_sha256`, `translation_versions`.
- **`user.db` (persistent local, `journal_mode=WAL`):**
  - `bookmarks(surah_id, ayah_number, created_at, PRIMARY KEY (surah_id, ayah_number))`
  - `reading_progress(id PK CHECK(id = 1), surah_id, ayah_number, updated_at)`

### 5.4 Arsitektur Notifikasi (`NotificationScheduler` + `react-native-notify-kit`)
- **Channels Android berversi** (karena suara channel Android tidak bisa diubah setelah dibuat):
  - `prayer-adhan-v1`: Importance `HIGH`, `sound: 'adhan_short'` (`res/raw/adhan_short.mp3`, ≤ 30 dtk, disalin lewat `plugins/with-adhan-sound.ts` + entry `res/raw/keep.xml` bila resource shrinking aktif).
  - `prayer-standard-v1`: Importance `HIGH`, default system sound.
  - `prayer-silent-v1`: Importance `LOW`/`DEFAULT`, tanpa suara.
  - `prayer-reminder-v1`: Importance `DEFAULT`, pengingat `10`/`15` menit sebelum waktu masuk.
- **Manifest permissions:** `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `VIBRATE`. (Jangan pakai `USE_EXACT_ALARM`).
- **Perilaku Silent/DND:** v1 tidak pernah mem-bypass mode Silent atau Do Not Disturb perangkat.
- **Trigger budget & top-up:** Maksimal **45 pending triggers** + daily `expo-background-task` + 1 pengingat akhir jendela agar pengguna tidak kehilangan notifikasi jika app tidak dibuka > 7–14 hari.

### 5.5 Kepatuhan Lisensi Konten & Audio
| Aset | Sumber | Lisensi | Kewajiban & Catatan Risiko |
| :--- | :--- | :--- | :--- |
| Teks Arab Utsmani & `quran-data.xml` | Tanzil Project (`tanzil.net`) | CC BY 3.0 | Verbatim tanpa modifikasi + **blok copyright penuh Tanzil** & tautan `tanzil.net` di layar Tentang |
| Terjemahan `id.indonesian`, `en.sahih`, `de.bubenheim` | Tanzil Project (`tanzil.net`) | Non-komersial (sumber pihak ketiga) | **Catatan risiko:** label non-komersial Tanzil tidak otomatis menggantikan izin redistribusi penerbit asli; pengurus IWKZ e.V. disarankan meminta konfirmasi tertulis penerbit (Kemenag / Saheeh / Bubenheim) atau meninjau ulang sebelum komersialisasi apa pun |
| Audio `adhan_short.mp3` | Rekaman muadzin Masjid Al-Falah IWKZ sendiri (rekomendasi terbaik!) atau CC0/Public Domain | Hak milik IWKZ / CC0 | Rekam/dokumentasikan sumber & lisensi eksplisit di `scripts/SOURCES.md` sebelum bundling |
| Font `Scheherazade New`, `Lexend`, `Source Sans 3` | SIL / Google Fonts (dibundel lokal) | SIL OFL 1.1 | Bundel lokal `.ttf` (nol runtime fetch Google Fonts!) + sertakan lisensi OFL di Credits |

---

## 6. Strategi Infrastruktur & Deploy (v1 vs v2+)

| Komponen | MVP v1 (Saat Ini) | v2+ Roadmap (Memanfaatkan VPS Aktif Pemilik) | Alternatif Managed Ringan |
| :--- | :--- | :--- | :--- |
| **Database** | `expo-sqlite` lokal (`quran_v1.db` + `user.db`) | PostgreSQL di **VPS aktif** (Docker Compose, pastikan server di EU/Jerman untuk DSGVO) | Cloudflare D1 / Supabase EU (Frankfurt) |
| **Backend / API** | **Tanpa backend (€0/bln)** + opsional JSON statis di `iwkz.de` | Node.js / **Hono** API di VPS (kajian, pengumuman, sync jadwal) | Cloudflare Workers |
| **Auth** | **Tidak ada (guest-only)** | **Better Auth** (self-hosted, session di PostgreSQL VPS) | Supabase Auth |
| **Email** | Tidak ada | **useSend** (self-hosted di VPS) | Resend (free 3k/bln) |
| **Error & Analytics** | **Zero-Telemetry (terkunci v1.0)** | Self-hosted **GlitchTip** & opsional **PostHog** (wajib opt-in DSGVO!) | Sentry EU (`de.sentry.io`) |
| **Donasi / Zakat** | Tidak ada (dibahas pasca-MVP) | **Stripe** (SEPA, PayPal, Apple Pay) via **browser eksternal (`iwkz.de/donasi`)** sesuai aturan Play Store/App Store untuk `gemeinnütziger e.V.` | — |
| **Build & Distribusi Mobile** | **EAS Build** (free tier) + **Google Play Console** ($25, rekomendasi akun Organisasi IWKZ e.V.) | EAS Build + Play Store + Apple App Store ($99/thn) | Local Android SDK build |

---

## 7. Risiko Utama, Mitigasi & Aksi Pemilik Proyek Pra-Fase-2

| Item / Risiko | Tindakan Konkret Pemilik Proyek / Pengurus IWKZ |
| :--- | :--- |
| **1. Data tabel jadwal IWKZ (`NocoDB` CET normal + leap + Hijri)** | Minta ekspor mentah 2 tabel NocoDB + jadwal Hijriah dari tim `IWKZ-Dev` serta konfirmasi jam Sholat Jumat (`12:30` CET / `13:30` CEST). |
| **2. Sign-off metode fallback luar Berlin** | Konfirmasi ke pengurus keagamaan IWKZ apakah default `MWL + Shafi'i + SeventhOfTheNight` disetujui untuk jamaah yang bepergian di luar radius 30 km Berlin. |
| **3. Akun Google Play Console & Keystore** | Putuskan: akun Organisasi IWKZ e.V. (butuh D-U-N-S, bebas 12-tester gate — direkomendasikan) vs akun personal (butuh 15–20 jamaah opt-in Play Closed Testing 14 hari penuh). Daftarkan package ID & signing key lebih awal (antisipasi Android Developer Verification 2027). |
| **4. § 5 DDG Impressum & Hosted Privacy Policy** | Siapkan data pengurus berwenang (`Vorstand`), `Registergericht`, `VR-Nummer`, serta terbitkan URL `https://iwkz.de/app-privacy` (DE/ID/EN) + tinjau legal singkat. |
| **5. Lisensi audio Adzan & terjemahan** | Gunakan rekaman muadzin Masjid Al-Falah sendiri (≤ 30 dtk) atau audio CC0 terverifikasi; dokumentasikan status lisensi terjemahan Tanzil. |

---

## 8. Keputusan yang Diserahkan ke Builder Fase 2

1. Versi eksak pin `react-native-notify-kit` dan Expo SDK stabil terbaru saat scaffolding (verifikasi kompatibilitas New Architecture + `expo-background-task`).
2. Pilihan tokenizer FTS5 final antara `trigram` (recall terbaik untuk imbuhan Indonesia) vs `unicode61` + prefix query setelah mengukur ukuran aktual `quran_v1.db` (batas target ≤ 14 MB).
3. Implementasi detail Kotlin pada `modules/qibla-sensor` (`TYPE_ROTATION_VECTOR` → `SensorManager.getRotationMatrixFromVector` + `getOrientation` + `GeomagneticField`) dan Swift equivalent (`CLLocationManager`) untuk kesiapan iOS.
4. Pengaturan daftar kota offline kompak (`src/lib/cities-dach.json`, ~500 kota utama Jerman/Eropa, ~25 KB) untuk pelabelan `Auto · <Kota>` tanpa memanggil `reverseGeocodeAsync`.
