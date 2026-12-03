export function localMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function companyToday(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function companyBusinessDate(timeZone: string, boundary = "00:00", now = new Date()) {
  const today = companyToday(timeZone, now);
  if (!/^\d{2}:\d{2}$/.test(boundary) || boundary === "00:00") return today;
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const [hour, minute] = clock.split(":").map(Number);
  const [boundaryHour, boundaryMinute] = boundary.split(":").map(Number);
  if (hour * 60 + minute >= boundaryHour * 60 + boundaryMinute) return today;
  const previous = new Date(`${today}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

export function isCalendarMonthDay(value: string) {
  const match = /^(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const lengths = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= lengths[month];
}

export function leaveYear(timeZone: string, start = "01-01", now = new Date()) {
  const today = companyToday(timeZone, now);
  const boundary = isCalendarMonthDay(start) ? start : "01-01";
  const year = Number(today.slice(0, 4));
  return today.slice(5) < boundary ? year - 1 : year;
}

export function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: bag.hour === "24" ? 0 : Number(bag.hour),
    minute: Number(bag.minute),
  };
}

export function companyDateTime(timeZone: string, now = new Date()) {
  const parts = zonedParts(now, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function scheduleIsDue(publishAt: string, companyStamp: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(publishAt)) return false;
  return publishAt.slice(0, 16) <= companyStamp.slice(0, 16);
}

export function weekdayFromDateString(date: string) {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export function shiftMonths(date: string, months: number) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next.toISOString().slice(0, 10);
}

export function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

export function eachDate(from: string, to: string) {
  const dates: string[] = [];
  let cursor = from;
  while (cursor <= to && dates.length < 400) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function countBusinessDays(start: string, end: string, weeklyOff: number[]) {
  let count = 0;
  for (const date of eachDate(start, end)) {
    if (!weeklyOff.includes(weekdayFromDateString(date))) count += 1;
  }
  return count;
}

export function minutesFromClock(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function clockFromMinutes(value: number) {
  const normalized = ((value % (24 * 60)) + 24 * 60) % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}`;
}

export function zonedDateTimeToUtc(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  let utc = Date.UTC(year, month - 1, day, hours, minutes, 0);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = zonedParts(new Date(utc), timeZone);
    const actual = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const wanted = Date.UTC(year, month - 1, day, hours, minutes);
    const delta = wanted - actual;
    if (delta === 0) break;
    utc += delta;
  }
  return new Date(utc);
}

export function formatCompanyDateTime(iso: string | null | undefined, timeZone: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

export function formatCompanyTime(iso: string | null | undefined, timeZone: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

export function formatCompanyDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatMonthLabel(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function monthDay(date: string) {
  return date.slice(5);
}

export function upcomingAnniversary(source: string, from: string, withinDays: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source)) return null;
  const target = `${from.slice(0, 4)}-${source.slice(5)}`;
  const thisYear = target < from ? `${Number(from.slice(0, 4)) + 1}-${source.slice(5)}` : target;
  const limit = addDays(from, withinDays);
  if (thisYear >= from && thisYear <= limit) return thisYear;
  return null;
}

export function companyYear(timeZone: string, now = new Date()) {
  return Number(companyToday(timeZone, now).slice(0, 4));
}

const HOUR_MS = 60 * 60 * 1000;

export function sessionLifetimeMs(hours: number) {
  const safe = Number.isFinite(hours) ? hours : 120;
  const clamped = Math.min(14 * 24, Math.max(1, Math.trunc(safe)));
  return clamped * HOUR_MS;
}

export function isValidTimeZone(timeZone: string) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}
