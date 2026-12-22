const MINUTE_MS = 60_000;
const pad = (value: number) => String(value).padStart(2, '0');

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function getLastSundayOfMonthUtc(year: number, monthIndex: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  return Date.UTC(year, monthIndex, lastDay.getUTCDate() - lastDay.getUTCDay());
}

export function getBerlinDstBoundsUtc(year: number) {
  return {
    startUtc: getLastSundayOfMonthUtc(year, 2) + 60 * MINUTE_MS,
    endUtc: getLastSundayOfMonthUtc(year, 9) + 60 * MINUTE_MS,
  };
}

export function getBerlinOffsetMinutes(epochMs: number): 60 | 120 {
  const { startUtc, endUtc } = getBerlinDstBoundsUtc(new Date(epochMs).getUTCFullYear());
  return epochMs >= startUtc && epochMs < endUtc ? 120 : 60;
}

export function getBerlinTimezoneAbbr(epochMs: number): 'CET' | 'CEST' {
  return getBerlinOffsetMinutes(epochMs) === 120 ? 'CEST' : 'CET';
}

export function getBerlinCalendarParts(epochMs: number) {
  const local = new Date(epochMs + getBerlinOffsetMinutes(epochMs) * MINUTE_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const day = local.getUTCDate();
  return {
    year, month, day,
    weekday: local.getUTCDay(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    ddmm: `${pad(day)}.${pad(month)}`,
  };
}

export function cetClockToEpochMs(year: number, month: number, day: number, hour: number, minute: number): number {
  return Date.UTC(year, month - 1, day, hour, minute) - 60 * MINUTE_MS;
}

export function berlinWallClockToEpochMs(year: number, month: number, day: number, hour: number, minute: number): number {
  const standardEpoch = cetClockToEpochMs(year, month, day, hour, minute);
  const summerEpoch = standardEpoch - 60 * MINUTE_MS;
  // Choose the earlier instant in the autumn overlap and shift spring gap times forward.
  return getBerlinOffsetMinutes(summerEpoch) === 120 ? summerEpoch : standardEpoch;
}

export function formatEpochInOffset(epochMs: number, offsetMinutes: number): string {
  const local = new Date(epochMs + offsetMinutes * MINUTE_MS);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

export function formatEpochInTimeZone(epochMs: number, timeZone: string) {
  if (timeZone === 'Europe/Berlin') {
    const { hour, minute, dateKey } = getBerlinCalendarParts(epochMs);
    return {
      time: `${pad(hour)}:${pad(minute)}`,
      dateKey,
      offsetMinutes: getBerlinOffsetMinutes(epochMs),
      abbr: getBerlinTimezoneAbbr(epochMs),
    };
  }

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone, hourCycle: 'h23', timeZoneName: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(formatter.formatToParts(epochMs).map(({ type, value }) => [type, value]));
  const wallEpoch = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second));
  return {
    time: `${parts.hour}:${parts.minute}`,
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    offsetMinutes: (wallEpoch - Math.floor(epochMs / 1000) * 1000) / MINUTE_MS,
    abbr: parts.timeZoneName ?? timeZone,
  };
}

export function formatCountdown(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(pad).join(':');
}

export function getDeviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
}
