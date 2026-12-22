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

`assets/audio/adhan_short.mp3` is a temporary project-generated 2.0 s 528 Hz soft sine-tone placeholder (CC0 / self-generated via `ffmpeg`, mono 44.1 kHz 64 kbps MP3, <= 30 s) copied to `android/app/src/main/res/raw/adhan_short.mp3` by `plugins/with-adhan-sound.ts`. Replace it before public release with an authorized Masjid Al-Falah IWKZ muadzin recording or a verified CC0 audio clip (<= 30 s, lowercase filename).

