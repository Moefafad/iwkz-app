# Berlin prayer schedule

The bundled `assets/data/iwkz-prayer-berlin.json` uses schema version 2 and is marked `verified-sample-bootstrap`. The reference samples and mosque details come from the project PRD and implementation brief. The verified time fields are December 22, leap-day February 29, Subuh on March 28 and 29, and Subuh and Isya on June 21. The Hijri override is 13 Rajab 1448 on December 22, 2026.

All other fields are estimates from Adhan 4.4.6 (MIT) at Masjid Al-Falah IWKZ Berlin. The parameters are Muslim World League, Shafi, Seventh of the Night, and nearest-minute rounding. The compiler stores every time in fixed CET (UTC+1). The Berlin resolver applies the applicable offset at each prayer instant. [Adhan license and source](https://github.com/batoulapps/adhan-js)

Rebuild the bootstrap from the project root with `npm.cmd run build:prayer-data`.

## Replace with the official NocoDB export

Obtain the authorized raw normal-year and leap-year exports from IWKZ-Dev. Export the perpetual CET values before any daylight-saving adjustment. Optionally obtain the Gregorian-dated Hijri overrides supplied by IWKZ.

```powershell
npx.cmd tsx scripts/build-iwkz-prayer-json.ts --normal normal.csv --leap leap.csv --hijri hijri.json
```

Prayer inputs support CSV rows, JSON row arrays, and JSON objects keyed by `DD.MM`. Row dates can use `DD.MM` or `date` column names. Prayer columns accept English and Indonesian names such as `Fajr` or `Subuh`. Hijri rows use Gregorian `date` (`YYYY-MM-DD`), `day`, `month` (for example `RAJAB`), and `year`. A Hijri JSON object keyed by Gregorian date is also supported. Omit `--hijri` when the export is unavailable. Use `--out <path>` to stage a candidate dataset.

The compiler checks calendar coverage, time formatting, daily prayer order, and the reference times before writing the dataset as `official-nocodb`. If official reference times have changed, confirm the differences with IWKZ-Dev before updating the fixtures. Use the export command for subsequent official builds. The bootstrap command writes the bootstrap dataset.

## Adhan notification audio

`assets/audio/adhan_short.mp3` is a commercial-safe Adhan opening Takbir clip (`28.4 s`, `00:01.10–00:29.50` — 4× *Allahu Akbar*, stopping before the Subuh-only *Tatswib* so it is valid for all 5 obligatory prayers; normalized via `loudnorm`, `0.12 s` fade-in / `0.5 s` fade-out, mono 44.1 kHz 64 kbps MP3, `227,831` bytes, `<= 30 s`, metadata stripped), provided by the project owner as cleared for commercial use and copied to `android/app/src/main/res/raw/adhan_short.mp3` by `plugins/with-adhan-sound.ts`.

## App icon, splash screen & monochrome notification icon

Derived from official `https://iwkz.de` brand assets, refined for modern mobile icon clarity via Nano Banana (`image-generator`) and exported to exact Expo RGBA PNG dimensions (awaiting final Vorstand sign-off before public store release):
- **Primary IWKZ emblem source:** `https://res.cloudinary.com/iwkz/image/upload/v1753358833/iwkz_logo_3f7a592b9a.svg` (hidden `Layer_2` raster reference stripped; 4-petal red/white interlocking emblem + 4 batik corner leaves + italic geometric `i`/`w`/`k`/`z` refined with crimson `#D91F26`, charcoal `#111827`, zero seams) → `assets/splash-icon.png` (`1024×1024` transparent RGBA, wired via `expo-splash-screen` `image` & `dark.image` in `app.json`), and `assets/favicon.png` (`48×48`).
- **Launcher icons:** generated from `assets/splash-icon.png`, trimmed to its non-transparent bounding box and resampled with PowerShell `System.Drawing` (`HighQualityBicubic`, `PixelOffsetMode.HighQuality`) on solid white `#FFFFFF`: `assets/icon.png` (`1024×1024`, emblem `60%` = `614` px, `20%` margin per side), `assets/android-icon-foreground.png` (`512×512` transparent RGBA, emblem `46%` = `236` px safe-zone scale, `27%` padding per side), and `assets/android-icon-background.png` (`512×512` solid `#FFFFFF`, matching `adaptiveIcon.backgroundColor` in `app.json`).
- **Monochrome notification / themed icon source:** `https://res.cloudinary.com/iwkz/image/upload/v1773067691/alfalah_black_300x300_72a697a69f.png` (official Masjid Al-Falah Kufic diamond mark) converted to pure `#FFFFFF` on transparent RGBA (`coverage: 19%`, `cornerA=0`) → `assets/android-icon-monochrome.png` (`432×432`, also used by `react-native-notify-kit` for `ic_notification`).

## Al-Qur'an offline database (`assets/db/quran_v2.db`)

Rebuild from the project root with:

```powershell
npm.cmd run build:quran-db
```

Raw source files are cached locally under `.cache/tanzil/` (gitignored), verified against the pinned SHA-256 digests in `EXPECTED_TANZIL_SHA256` before compilation (pass `--allow-unverified-sources` only when intentionally updating upstream sources), and compiled with `node:sqlite` into a single read-only SQLite database (`PRAGMA journal_mode=DELETE`, opened at runtime with `PRAGMA query_only=ON`).

| Artifact | Source / Version | License / Redistribution Note | SHA-256 |
| :--- | :--- | :--- | :--- |
| `quran-uthmani.xml` | Tanzil Quran Text (Uthmani v1.1) — `https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=xml&agree=true` | CC BY 3.0 — verbatim copy, full copyright notice in `app/settings.tsx` | `203f0f1bf3158b1e5be4ab9f8f6870e570aab6d9a626fe6192a70b75d4afe0fd` |
| `quran-data.xml` | Tanzil Metadata v1.0 — `https://tanzil.net/res/text/metadata/quran-data.xml` | CC BY 3.0 (`(C) 2008-2009 Tanzil.info`) | `8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a` |
| `id.indonesian` | Indonesian Ministry of Religious Affairs (`id.indonesian`, Last Update: June 4, 2010) — `https://tanzil.net/trans/id.indonesian` | Tanzil non-commercial distribution; confirm publisher redistribution permission before commercial use | `70428e875c50c3c42d3829654d2bd386e146f0fa68cc20c34fdd4ea3b53e21a8` |
| `en.sahih` | Saheeh International (`en.sahih`, Last Update: April 24, 2011) — `https://tanzil.net/trans/en.sahih` | Tanzil non-commercial distribution; confirm publisher redistribution permission before commercial use | `a1778a1a56695d9b59ae910809ec46d9f4a55f05961de51cd56e6ebcf9040883` |
| `de.bubenheim` | A. S. F. Bubenheim and N. Elyas (`de.bubenheim`, Last Update: July 17, 2011) — `https://tanzil.net/trans/de.bubenheim` | Tanzil non-commercial distribution; confirm publisher redistribution permission before commercial use | `3c3c12c0189280e83eb52a2bbfd9d685bef16ffa9f4a307037367fe6dd00b958` |
| `scripts/data/surah-names-localized.ts` | Standard Indonesian (Kemenag) & German surah name meanings (Surahs 1–114) | Project-authored (MIT) | — |
| `scripts/data/quran-topics.json` | AI-assisted build-time curation of topic labels, keywords and Tanzil ayah references | Project-authored (MIT). Every topic carries `reviewStatus: 'ai-draft'`. | Recorded as `topics_sha256` in the database |
| `assets/db/quran_v2.db` | Compiled output (`7,475,200` bytes / `7.13 MiB`, `<= 14 MiB` target) | Contains the above sources | `ac5e366f48a57737d0a64ecebb30acce007109435160edfaf6d06456c2bdf83c` |

The compiler checks every topic reference against the pinned Uthmani XML and links it to an ayah with a foreign key. Localized keyword lists are stored as JSON string arrays to preserve multi-word phrases. The `idx_ayahs_page` index supports page-order queries on `(page, surah_id, ayah_number)`.

**Integrity & Bismillah Verification:**
- `114` surahs, `6,236` ayahs, `30` juz markers, `604` page markers.
- `matchedBismillahCount === 112` from XML `bismillah` attributes: `110` standard (`بِسْمِ...`) + `2` shaddah (`بِّسْمِ...` on Surahs `95` At-Tin & `97` Al-Qadr).
- Surah `1` (`Al-Fatihah`, 7 ayahs) keeps Bismillah as Ayah 1 with `has_standalone_bismillah = 0`.
- Surah `9` (`At-Tawbah`) has no Bismillah (`has_standalone_bismillah = 0`).
- Surah `2:1` starts with `الٓمٓ` (no duplicate Bismillah); Surah `27:30` retains mid-ayah Bismillah verbatim.

**FTS5 Tokenizer Evaluation:**
- `trigram`: `19.24 MiB` in-memory (`detail=column`: `15.13 MiB`, breaks phrase queries) — exceeds `14 MiB` bundle target.
- `unicode61 remove_diacritics 2` (**selected**): final vacuumed DB size **`7.13 MiB`** (`7,475,200` bytes), sub-millisecond offline queries, column-scoped prefix matching, umlaut/diacritic folding (`Gute` matches `Güte`), supports 1–2 character tokens.
- Verified sample counts: `sabar` (`trans_id`) = `41`, `patience` (`trans_en`) = `18`, `Geduld` (`trans_de`) = `14`.


