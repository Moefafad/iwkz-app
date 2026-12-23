# DESIGN.md — Sistem Desain & UI/UX IWKZ Berlin (`iwkz-app`)

**Versi:** 1.1 (Final Fase 1 — terverifikasi cross-review `claude-sonnet-5-6` & `claude-opus-5-6`)  
**Arah Visual:** Modern Clean Minimalist (`minimalism-and-swiss-style` — `rtl_level: full`)  
**Sumber Token:** Audit **`ui-ux-pro-max`** + palet identitas resmi **`iwkz.de`** (IWKZ Emerald `#007956` & Amber aksen).  
> **Catatan Override Baseline:** Output otomatis `design-system/iwkz-berlin/MASTER.md` memakai palet generik batu/krem (`#78716C` / `#FFFBEB` / `Inter`). File ini (`docs/DESIGN.md`) adalah **source of truth resmi** yang mengganti warna & font ke identitas **IWKZ Emerald + Modern Clean Minimalist**. `MASTER.md` dibiarkan utuh tanpa `--force`.

---

## 1. Prinsip Desain Inti

1. **Swiss Clarity & Tenang untuk Ibadah:** Ruang kosong lega, hierarki tipografi tegas, garis batas halus `1px` tanpa glassmorphism atau dekorasi berlebih.
2. **Satu Fokus per Layar:** Jadwal menonjolkan countdown sholat berikutnya; Kiblat menonjolkan satu dial berputar jujur; Al-Qur'an menonjolkan teks Arab Utsmani tanpa distraksi chrome.
3. **Paritas Light & Dark Mode Penuh:** Setiap permukaan, tombol, badge, disabled state, dan teks dirancang independen untuk Light & Dark Mode dengan kontras WCAG AA terverifikasi (`>= 4.5:1` teks normal, `>= 3:1` ikon/border bermakna).
4. **Ketahanan 3 Bahasa (`ID` / `EN` / `DE`):** Seluruh komponen wajib tahan ekspansi teks bahasa Jerman (~30% lebih panjang) pada lebar **`360dp`** dan skala font sistem **`1.35×`** tanpa pemotongan.
5. **Jujur Secara Spiritual & Teknis:** Pada Kiblat, **tidak pernah** ada panah manual/statis atau indikator hijau bila syarat sensor, kemiringan (`<= 25°`), dan akurasi tidak terpenuhi.
6. **Zero Emoji Icons:** Seluruh ikon memakai **`lucide-react-native`** SVG dengan ketebalan garis seragam **`strokeWidth={1.75}`**.

---

## 2. Token Warna Semantik (Terverifikasi WCAG AA)

> **Aturan Kontras Kritis:**
> - Jangan pernah memakai `#DD7400` untuk teks kecil di Light Mode (3.19:1) atau ikon di atas `#FEF3C7` (2.87:1). Gunakan **`#B45309`** (`accentText`).
> - Jangan pernah menempatkan teks putih `#FFFFFF` di atas `#10B981` (2.54:1). Pada Dark Mode, teks di atas `#10B981` wajib **`#052E1F`** (5.87:1).
> - Jangan pernah memakai opacity `< 0.6` pada tombol disabled (menurunkan kontras teks ke 1.8–3.0:1). Gunakan token **`disabledBg` / `disabledText`** eksplisit.

| Token Semantik | NativeWind / CSS Var | Light Mode | Dark Mode | Kontras Terverifikasi (AA) | Penggunaan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `background` | `--color-background` | `#F8FAFC` | `#0B1117` | — | Latar layar utama |
| `surface` | `--color-card` | `#FFFFFF` | `#131C24` | — | Kartu jadwal, list, bottom sheet |
| `surfaceElevated` | `--color-elevated` | `#F1F5F9` | `#1A2632` | — | Input pencarian, pill tidak aktif, popover |
| `border` | `--color-border` | `#E2E8F0` | `#253341` | — | Garis pemisah kartu & baris `1px` |
| `textPrimary` | `--color-foreground` | `#0F172A` | `#F1F5F9` | 17.1:1 (L) / 17.2:1 (D) | Judul, jam sholat, ayat & teks utama |
| `textSecondary` | `--color-muted-foreground` | `#475569` | `#94A3B8` | 7.2–7.6:1 (L) / 6.7–7.4:1 (D) | Metadata, tanggal Hijriah, terjemahan |
| `iconMuted` | `--color-icon-muted` | `#64748B` | `#94A3B8` | 4.76:1 (L) / 6.72:1 (D) | Tab tidak aktif, ikon lonceng `Off` |
| `primary` | `--color-primary` | `#007956` | `#10B981` | 5.38:1 vs `#FFF` (L) / 5.87:1 vs `#052E1F` (D) | CTA primer, tab aktif, cincin kiblat tepat |
| `primaryPressed` | `--color-primary-pressed` | `#005F46` | `#34D399` | 7.61:1 vs `#FFF` (L) / 8.85:1 vs `#052E1F` (D) | Pressed state tombol primer |
| `onPrimary` | `--color-on-primary` | `#FFFFFF` | `#052E1F` | 5.38:1 (L) / 5.87:1 (D) | Teks/ikon di atas `primary` & `primaryPressed` |
| `primarySubtle` | `--color-primary-subtle` | `#ECFDF5` | `#0D261F` | — | Highlight baris aktif, badge `IWKZ Berlin`, dark hero bg |
| `primaryTextOnSubtle` | `--color-primary-on-subtle` | `#005F46` | `#34D399` | 7.28:1 (L) / 7.98:1 (D) | Teks/ikon di atas `primarySubtle` |
| `accentText` | `--color-accent-text` | `#B45309` | `#F59E0B` | 5.03:1 on `#FFF`, 4.51:1 on `#FEF3C7` (L) / 8.0:1 (D) | Teks & ikon di atas `accentSubtle`, warning kalibrasi |
| `accentBorder` | `--color-accent-border` | `#F59E0B` | `#92400E` | — | Border halus banner peringatan / Jumat aktif |
| `accentSubtle` | `--color-accent-subtle` | `#FEF3C7` | `#2B1F0A` | — | Latar banner kalibrasi / sorotan hari Jumat |
| `errorText` | `--color-destructive-text` | `#B91C1C` | `#F87171` | 5.75:1 on `#FEF2F2` (L) / 5.78:1 on `#2D1416` (D) | Judul/teks/ikon error di atas `errorSubtle` & kartu |
| `errorSubtle` | `--color-destructive-subtle` | `#FEF2F2` | `#2D1416` | — | Latar kartu diagnostik error Kiblat |
| `success` | `--color-success` | `#047857` | `#34D399` | 5.45:1 (L) / 9.4:1 (D) | Status sensor akurat / tersimpan |
| `disabledBg` | `--color-disabled-bg` | `#E2E8F0` | `#1A2632` | — | Latar tombol disabled (mis. Google Qibla saat offline) |
| `disabledText` | `--color-disabled-text` | `#475569` | `#94A3B8` | 6.08:1 (L) / 6.03:1 (D) | Label tombol disabled yang tetap terbaca jelas |

**Spesifikasi Warna Hero Countdown Card (Light vs Dark):**
- **Light Mode:** Latar gradien halus `#007956 → #005F46`, eyebrow/meta `#D1FAE5` (7.1:1+), judul & countdown `#FFFFFF`, track progress `rgba(255,255,255,0.28)`, fill progress **`#FFFFFF`** (bukan `#F59E0B`!).
- **Dark Mode:** Latar `primarySubtle` (`#0D261F`), border `1px solid #065F46`, eyebrow/meta `#A7F3D0`, judul & countdown `#F1F5F9`, jam sholat `#34D399`, track progress `#1A3A30`, fill progress `#10B981`.

---

## 3. Sistem Tipografi (Per-Weight Android-Safe & Kontrak Arab Absolut)

> **Aturan Custom Font Android:** Jangan mengandalkan `fontWeight: '600'`/`'700'` pada custom font di Android. Gunakan nama family per-weight eksplisit dan tahan **`expo-splash-screen`** sampai seluruh font selesai dimuat (`useFonts`).

| Peran | Font Family Eksplisit | Ukuran | `lineHeight` Absolut (RN) | Catatan Teknis |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Countdown** | `Lexend_700Bold` | `36sp` | `42` | `fontVariant: ['tabular-nums']` (verifikasi di perangkat fisik; fallback mono numeral bila glyph Lexend tidak tabular) |
| **Screen Title** | `Lexend_600SemiBold` | `22sp` | `28` | Maks 2 baris untuk label Jerman panjang |
| **Section / Card Title** | `Lexend_600SemiBold` | `16sp` | `22` | — |
| **Prayer Row Time** | `Lexend_600SemiBold` | `18sp` | `22` | `tabular-nums` |
| **UI Body / Translation** | `SourceSans3_400Regular` / `SourceSans3_600SemiBold` | `15sp` (terjemahan: `13/15/17/19sp`) | `22` (`20/22/26/28`) | Minimum body `14–15sp` |
| **Caption / Tab / Badge** | `SourceSans3_500Medium` / `SourceSans3_600SemiBold` | **`12sp` (MINIMUM MUTLAK)** | `16` | Dilarang ada teks `< 12sp` di layar mana pun |
| **Nama Surah Arab (List)** | `ScheherazadeNew_400Regular` | `22sp` | `44` | `includeFontPadding: true`, `textAlign: 'right'` |

### Kontrak Tipografi Arab Utsmani (`Al-Qur'an Reader`)
React Native memakai **`lineHeight` dalam pixel/dp absolut (bukan pengali)**. Nilai pengali seperti `2.1` akan meremukkan teks!

| Preset | `fontSize` | `lineHeight` (Absolut) | `paddingVertical` | Properti Wajib |
| :--- | :--- | :--- | :--- | :--- |
| **S** | `24` | **`52`** | `8` | `fontFamily: 'ScheherazadeNew_400Regular'` |
| **M** (Default) | `28` | **`60`** | `8` | `includeFontPadding: true` (wajib Android agar harakat atas/bawah tidak terpotong) |
| **L** | `32` | **`68`** | `8` | `textAlign: 'right'` (Android) + `writingDirection: 'rtl'` (iOS) |
| **XL** | `38` | **`80`** | `8` | `allowFontScaling={false}` (skala dikontrol penuh oleh 4 preset S/M/L/XL agar tidak double-scale) |

- Seluruh label UI non-Arab mendukung Dynamic Type hingga **`maxFontSizeMultiplier={1.35}`** agar chrome tab/header tidak pecah.

---

## 4. Layout, Safe Areas, Touch Targets & Peta Ikon Lucide

- **Grid & Ritme Spasial (4/8dp):** Padding layar horizontal `16dp` (tablet: `maxWidth: 640dp` terpusat), gap antar seksi `16dp` / `24dp`, padding kartu `16dp`. Radius: kartu `16dp`, hero `20dp`, tombol `12dp`, badge `9999dp`.
- **Safe Areas (`react-native-safe-area-context` — BUKAN `SafeAreaView` bawaan RN):**
  - Pada layar dengan **tab bar standar Expo Router** (bukan `position: 'absolute'`), beri `contentContainerStyle={{ paddingBottom: 16 }}` — **jangan** menambahkan `insets.bottom + 88` karena menimbulkan ruang kosong berlebih. Tambahkan `insets.bottom` hanya pada stack screen tanpa tab bar (Reader & Settings) atau bila tab bar dibuat floating/absolute.
- **Touch Targets & Affordance:**
  - **Minimal `48×48dp` Android / `44×44pt` iOS** untuk setiap elemen interaktif: tombol lonceng, `Settings`, `Back`, `Reading Options`, `Bookmark`, `Tandai Terakhir Dibaca`, tombol primer/sekunder (`minHeight: 48`, tinggi fleksibel dengan `paddingVertical: 12` agar tidak memotong teks Jerman 2 baris), dan link footer Surah Sebelumnya/Berikutnya.
  - Jarak antar target berdekatan **`>= 8dp`**.
  - Tombol lonceng pada baris jadwal harus memiliki **affordance tombol nyata** (container `48×48dp`, ikon `20dp` di dalam kotak berborder halus / ripple feedback — bukan badge pasif).
- **Peta Ikon Resmi (`lucide-react-native`, `strokeWidth={1.75}` seragam):**
  - Bottom Tabs: `Clock` (Jadwal), `Compass` (Kiblat), `BookOpen` (Al-Qur'an).
  - 6 Waktu Sholat: Subuh `SunMoon`, Syuruq `Sunrise`, Dzuhur `Sun`, Ashar `CloudSun`, Maghrib `Sunset`, Isya `Moon`.
  - Notifikasi: Adzan `Volume2`, Standar `Bell`, Mati `BellOff`.
  - Kiblat & Error: Akurat `CheckCircle2`, Peringatan/Error `AlertTriangle`, Kalibrasi `Rotate3d`, Info netral `Info`, Link eksternal `ExternalLink`, Offline `WifiOff`.
  - Al-Qur'an: Bookmark `Bookmark` (fill saat aktif), Pengaturan baca `SlidersHorizontal`, Cari `Search`, Terakhir dibaca `BookMarked`.
  - Pengaturan: `Settings`, `ChevronLeft`, `ChevronRight`, `ShieldCheck`.

---

## 5. Ketahanan Bahasa Jerman (`DE`) pada `360dp` + Skala `1.35×`

Semua label pada tabel berikut wajib mengikuti aturan layout ini agar teks Jerman (~30% lebih panjang) tidak pernah overflow/truncate:

| Komponen | Contoh Teks `DE` | Aturan Layout Wajib |
| :--- | :--- | :--- |
| Bottom Tabs (3 tab) | `Gebet` · `Qibla` · `Koran` | `12sp`, 1 baris aman di `360dp` (`~120dp`/tab) |
| Header Badge Lokasi | `Berlin · IWKZ Al-Falah` / `Geografisch Nord · Hoch` | Container `flexWrap: 'wrap'`, `gap: 6`, tidak boleh satu baris kaku |
| Hero Source Line | `Quelle: Offizieller Plan iwkz.de · MEZ (UTC+1)` | Izinkan maks 2 baris; turunkan `CET/MEZ` vs `CEST/MESZ` dinamis |
| Global Pre-Reminder Pill | `10 Min. vorher` (ID: `10 mnt sebelum`) | Singkat, tampil sekali di atas/bawah daftar jadwal (bukan di baris aktif saja) |
| Kartu Sholat Jumat | `Freitagsgebet Al-Falah` + `12:30 (MEZ) · Infos auf iwkz.de` | Layout **2 baris** (judul baris 1, jam + tautan baris 2); seluruh kartu pressable (`minHeight: 48`) |
| Reader Sub-header | `60 · 13 Verse` (ringkas, tanpa kata *medinensisch*) | Jaga ruang aman di samping tombol `48×48dp` Back & Reading Options |
| Reader Footer | `← Vorherige` \| `Nächste →` (dua tombol `minHeight: 48`) | Pindahkan atribusi `Tanzil CC BY 3.0` ke layar Tentang & akhir daftar Surah (bukan 3 kolom sempit di footer!) |
| Kiblat Jarak & Status | Baris 1: `4.133 km zur Kaaba` · Baris 2: `Gerät liegt flach` | Selalu **2 baris terpisah**, format desimal & mata angin sesuai locale (`ID: 136,6° SE`, `EN: 136.6° SE`, `DE: 136,6° SO`) |
| Baris Diagnostik Error | `Standortberechtigung (Geografisch Nord)` + status | Label `flex: 1, marginRight: 8`, nilai status `flexShrink: 0` |
| Tombol CTA Error | `Google Qibla Finder öffnen (Online)` / `Berechtigungseinstellungen öffnen` | **Tanpa fixed height**; gunakan `minHeight: 48, paddingVertical: 12, paddingHorizontal: 16`, teks `textAlign: 'center', flexShrink: 1` |
| Settings 4-Opsi Terjemahan | `ID` · `EN` · `DE` · `Arab` (atau dropdown/radio list) | Gunakan **4-chip wrapping** atau baris pilihan radio (bukan segmented control 4 kolom sempit untuk `"Nur Arabisch"`) |

---

## 6. Blueprint Layar & Matrix State Lengkap

### 6.1 Layar 1 — Jadwal Sholat (`app/(tabs)/index.tsx`)
- **Kontainer:** Wajib **`ScrollView`** (dengan `paddingBottom: 16`) agar seluruh elemen tetap nyaman pada perangkat kecil **`360×640dp`**.
- **Header:** Kiri = badge sumber (`Berlin · IWKZ Al-Falah` atau `Auto · <Kota>` / `Auto · GPS`) + tanggal Masehi & Hijriah (`Selasa, 22 Des 2026 · 13 Rajab 1448`). Kanan = tombol `Settings` (`48×48dp`).
- **Banner Status Kontekstual (hanya muncul bila relevan):**
  - *Exact Alarm Denied:* Banner amber/merah halus `"Pengingat dapat terlambat — aktifkan Alarm Tepat Waktu"` + tombol pintasan Settings.
  - *Auto GPS Loading / Denied / Stale (>24 jam):* Pill inline informatif + tombol muat ulang / kembali ke `IWKZ Berlin`.
- **Hero Countdown Card:** Sholat berikutnya (melewati Syuruq; bergulir ke Subuh besok setelah Isya), jam `tabular-nums`, countdown `HH:MM:SS`, progress bar (arah mengisi 0%→100% dari waktu sholat sebelumnya menuju sholat berikutnya), dan ringkasan global pre-reminder aktif (mis. `Pengingat 10 mnt sebelum sholat`).
- **Kartu 6 Baris Jadwal (`minHeight: 56dp` per baris):** Subuh, Syuruq, Dzuhur, Ashar, Maghrib, Isya. Baris aktif diberi `primarySubtle` + bar vertikal kiri `3dp` emerald. Kanan: jam + tombol lonceng `48×48dp` (`accessibilityLabel`: `"Notifikasi Dzuhur: Adzan"`).
  - **Interaksi Bell → Bottom Sheet Picker:** Opsi radio `Adzan` / `Standar` / `Mati` (Syuruq: `Standar` / `Mati`) + banner inline bila izin notifikasi ditolak.
- **Kartu Sholat Jumat Al-Falah:**
  - **Senin–Kamis & Jumat pasca-Dzuhur:** permukaan netral (`surface` + border `border`, teks `textPrimary`/`textSecondary`) — **bukan amber** agar tidak memicu false urgency.
  - **Jumat (00:00 hingga Dzuhur selesai):** sorotan `accentSubtle` + border `accentBorder` + ikon `accentText`, menampilkan `12:30 (CET)` atau `13:30 (CEST)`.

### 6.2 Layar 2 — Kiblat Finder (`app/(tabs)/qibla.tsx`)
- **Model Mental Tunggal — Rotating Dial + Fixed Top Phone Index:**
  - **Ponsel memiliki satu penanda indeks tetap (segitiga) di puncak dial (`12 o'clock`).**
  - **Dial melingkar berputar penuh** mengikuti `-heading` perangkat, membawa seluruh tick derajat, label mata angin terlokalisasi (`ID: U/T/S/B`, `EN: N/E/S/W`, `DE: N/O/S/W`), serta **ikon Ka'bah tetap tertanam pada sudut bearing Kiblat (`136.6°` di Berlin)** pada lingkar dial.
  - **Tidak ada** jarum tetap yang selalu menunjuk atas atau teks `"KIBLAT"` statis di atas dial! Ketika pengguna menghadap ke `136.6°` (Berlin), penanda Ka'bah berada tepat di bawah indeks atas ponsel: `E/T/O` di kiri-atas, `S` di kanan-atas, `W/B` di kanan-bawah, `N/U` di kiri-bawah.
  - Saat belum sejajar (`LIVE_TRACKING`), tampilkan instruksi putar eksplisit: **`"Putar ke kanan 24°"`** / **`"Putar ke kiri 12°"`** (dan ekspos sebagai 1 elemen aksesibel dengan `AccessibilityInfo.announceForAccessibility` maksimal 1× per 2 detik + 1× saat tepat).
  - Readout angka diberi label eksplisit **`"Bearing Kiblat: 136,6° SE"`** (agar jelas bahwa angka tersebut adalah bearing target, bukan heading saat ini).
  - Header kanan menampilkan tombol pill berlabel **`"Kalibrasi"`** (`48dp` tinggi) bukan ikon panah berputar yang menyerupai refresh.
  - Footer pada kondisi sehat memakai bar **`Info` netral** (bukan amber — mencegah alarm fatigue!).

**Matrix State Error & Pemulihan (Setiap Penyebab Punya Aksi yang Konsisten):**

| State / Penyebab | Dial Ditampilkan? | Judul & Pesan | CTA Primer | CTA Sekunder |
| :--- | :--- | :--- | :--- | :--- |
| `ERROR_NO_MAGNETOMETER` (Online) | **Tidak** | `Kiblat Tidak Dapat Ditemukan` · Perangkat tidak memiliki sensor kompas magnetik. | `Buka Google Qibla Finder (Online)` | *(tidak ada tombol kalibrasi!)* |
| `ERROR_NO_MAGNETOMETER` (Offline) | **Tidak** | `Kiblat Tidak Dapat Ditemukan` · Sensor kompas tidak tersedia dan perangkat sedang offline. | `Buka Google Qibla Finder (Online)` (**Disabled** `disabledBg/Text`, keterangan di luar tombol: *"Memerlukan koneksi internet"*) | `Cek Ulang Jaringan` |
| `NEEDS_PERMISSION` | **Tidak** | `Izin Lokasi Dibutuhkan` · Lokasi diperlukan untuk menghitung arah True North dan bearing Ka'bah akurat. | `Izinkan Lokasi` (atau `Buka Pengaturan Izin` bila permanen) | `Buka Google Qibla Finder (Online)` *(bila online)* |
| `LOCATION_OFF` | **Tidak** | `GPS / Lokasi Nonaktif` · Aktifkan layanan lokasi perangkat agar arah Kiblat akurat. | `Aktifkan Lokasi` | `Buka Google Qibla Finder (Online)` *(bila online)* |
| `ACQUIRING_LOCATION` | **Tidak** | `Menentukan Posisi Akurat…` · Sedang memperoleh koordinat GPS (maks. 10 dtk). | — | — |
| `TILT_WARNING` (`> 25°`) | Ya (meredup, tanpa hijau) | Banner amber inline: `Letakkan ponsel mendatar untuk akurasi kompas.` | — | — |
| `NEEDS_CALIBRATION` (`magAccuracy < 2` atau interferensi di luar `25–75 µT`) | Ya (meredup, tanpa hijau) | Banner/Sheet amber: `Akurasi Kompas Rendah` · Gerakkan ponsel membentuk angka 8 dan jauhkan dari logam/magnet. | `Cek Lagi` | `Buka Google Qibla Finder (Online)` *(bila online)* |

### 6.3 Layar 3 — Al-Qur'an Daftar Surah & Bookmark (`app/(tabs)/quran.tsx`)
- **Banner "Terakhir Dibaca":** Muncul hanya bila `reading_progress` ada (`Al-Baqarah · Ayat 255` + tombol `Lanjutkan →`, `minHeight: 56dp`).
- **Search Bar (`minHeight: 48dp`):** Pencarian real-time nama Surah + terjemahan FTS5.
- **Segmented Control (`minHeight: 44–48dp`):** `Surah (114)` | `Bookmark (N)`.
- **Baris Surah (`minHeight: 68dp`, `FlashList`):** Kiri = nomor surah `36×36dp` + nama Latin (`16sp` SemiBold) + sub `Makkiyah · 7 ayat` (`12sp`). Kanan = nama Arab (`ScheherazadeNew_400Regular`, `22sp`, `lineHeight: 44`).
- **Empty States:**
  - *Bookmark kosong:* Ikon `Bookmark` + `"Belum ada ayat disimpan"` + petunjuk singkat ketuk ikon bookmark saat membaca.
  - *Pencarian tidak ditemukan:* Ikon `Search` + `"Tidak ada hasil untuk '<query>'"` + tombol `Hapus Pencarian`.
- **Footer akhir daftar Surah:** Atribusi ringkas `Teks Utsmani: Tanzil Project (CC BY 3.0)`.

### 6.4 Layar 4 — Al-Qur'an Reader (`app/quran/[surahId].tsx`)
- **Header Sticky:** Kiri = `Back` (`48×48dp`) + judul Surah + sub ringkas `1 · 7 ayat` (`DE: 1 · 7 Verse`). Kanan = **satu tombol Reading Options (`48×48dp`, ikon `SlidersHorizontal` + label `ID` / `Aa`)** yang membuka **Bottom Sheet Opsi Baca**:
  - Pilihan bahasa terjemahan (radio/chips wrap): `Indonesia (ID)` · `English (EN)` · `Deutsch (DE)` · `Arab saja (Tanpa terjemahan)`.
  - Pilihan ukuran Arab (`S:24` / `M:28` / `L:32` / `XL:38`) + pratinjau langsung.
- **Banner Surah & Bismillah:** Surah 1 (`Al-Fatihah`) tanpa banner Bismillah duplikat; Surah 9 (`At-Tawbah`) tanpa banner Bismillah; 112 surah lainnya menampilkan banner Bismillah terpisah (menggunakan data `bismillah` XML Tanzil).
- **Baris Ayat (`FlashList`, natural wrap, mendukung ayat sepanjang 2:282):**
  - Top bar: badge nomor ayat kiri + aksi kanan (`Bookmark` `48×48dp` outline/filled emerald + tombol berlabel/ikon jelas **`BookMarked` / `"Tandai"`** `48×48dp` untuk *"Terakhir Dibaca"* — tidak ambigu seperti ikon bendera!).
  - Teks Arab Utsmani RTL (`ScheherazadeNew_400Regular`, `lineHeight` absolut `52/60/68/80`, `paddingVertical: 8`, `includeFontPadding: true`, opsional penanda akhir ayat `U+06DD` + digit Arab-Indik) + terjemahan `SourceSans3_400Regular`.
- **Footer Reader (2 tombol `minHeight: 48dp`):** `← Surah Sebelumnya` dan `Surah Berikutnya →` (tanpa atribusi di tengah yang meremukkan teks Jerman).

### 6.5 Layar 5 — Pengaturan & Privasi (`app/settings.tsx`)
Anatomi baris standar: `minHeight: 56dp`, label kiri (`15sp` SemiBold, `flex: 1`), kontrol/status kanan (`flexShrink: 0`).
1. **Bahasa Aplikasi:** Chips `Indonesia` · `English` · `Deutsch`.
2. **Tampilan:** Chips `Sistem` · `Terang` · `Gelap`.
3. **Jadwal & Notifikasi:**
   - Mode Lokasi: `IWKZ Berlin` / `Otomatis GPS` (+ sub status izin GPS).
   - Pengingat Sebelum Sholat: `Mati` · `10 mnt` · `15 mnt`.
   - Status Izin & Alarm: baris status (`Izin Notifikasi: Aktif/Ditolak`, `Alarm Tepat Waktu: Aktif/Ditolak`, `Optimalisasi Baterai: Panduan OEM`) + tombol `Tes Notifikasi`.
4. **Al-Qur'an:** Bahasa Terjemahan Default (radio list/chips wrap 4 opsi — aman untuk `"Nur Arabisch"`) & Ukuran Huruf.
5. **Tentang, Impressum (§ 5 DDG) & Privasi (DSGVO):**
   - Badge `Tanpa Pelacakan · Tanpa Akun` / `Zero Telemetry · No Account` + tautan `Kebijakan Privasi (iwkz.de/app-privacy)`.
   - Impressum lengkap IWKZ e.V. (`Vorstand`, `Registergericht`, `VR-Nummer`, alamat, email).
   - Blok copyright penuh **Tanzil Project (`tanzil.net`, CC BY 3.0)**, catatan sumber terjemahan & audio, lisensi SIL OFL, dan versi aplikasi.

---

## 7. Checklist Pre-Delivery UI/UX Native Mobile (`ui-ux-pro-max`)

*(Wajib diverifikasi pada implementasi Fase 2 sebelum rilis beta)*
- [ ] Zero emoji sebagai ikon UI (100% `lucide-react-native`, `strokeWidth={1.75}`).
- [ ] Touch target ≥ `48dp` Android / `44pt` iOS dengan celah ≥ `8dp`; tombol primer/sekunder `minHeight: 48` tanpa fixed height.
- [ ] Kontras teks normal ≥ `4.5:1` di **Light** dan **Dark** mode secara independen (termasuk `disabledBg/Text`, `errorText` `#B91C1C` on `#FEF2F2`, `primaryPressed` `#34D399` on `#052E1F`).
- [ ] Minimum font size `12sp` di seluruh layar; custom fonts memakai family per-weight eksplisit & splash held sampai loaded.
- [ ] Arab Utsmani memakai `lineHeight` absolut (`52/60/68/80`), `includeFontPadding: true`, `paddingVertical: 8`; lolos uji Al-Baqarah 2:282, Al-Fatihah 1, At-Tawbah 9, At-Tin 95, Al-Qadr 97.
- [ ] Jadwal memakai `ScrollView` & `react-native-safe-area-context` (`paddingBottom: 16` pada tab standar).
- [ ] Uji menyeluruh pada layar `360×640dp`, bahasa **Jerman (`DE`)**, skala font **`1.35×`**, dan `reduced-motion` aktif.
- [ ] Kompas memakai model single rotating-dial + phone-fixed top index + `announceForAccessibility` throttled ≤ 1/2s.
- [ ] Semua tombol ikon-only memiliki `accessibilityLabel` & `accessibilityState` deskriptif; warna bukan satu-satunya penanda status.
