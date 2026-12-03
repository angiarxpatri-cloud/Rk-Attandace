export type HolidayDate = { date: string; scope: "all" | "department"; departmentId: string; recurring: boolean };

export function calendarDateExists(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function holidayOccurrence(rule: HolidayDate, year: string) {
  const date = rule.recurring ? `${year}-${rule.date.slice(5)}` : rule.date;
  return calendarDateExists(date) ? date : "";
}

export function holidayNextDate(rule: HolidayDate, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return "";
  if (!rule.recurring) return rule.date >= today && calendarDateExists(rule.date) ? rule.date : "";
  const start = Number(today.slice(0, 4));
  for (let year = start; year <= start + 8; year += 1) {
    const occurs = holidayOccurrence(rule, String(year));
    if (occurs && occurs >= today) return occurs;
  }
  return "";
}

export function holidayObserved(rule: HolidayDate, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  if (!rule.recurring) return calendarDateExists(rule.date) && rule.date < today;
  const occurs = holidayOccurrence(rule, today.slice(0, 4));
  return rule.date.slice(0, 4) < today.slice(0, 4) || (occurs !== "" && occurs < today);
}

export function holidayApplies(rule: HolidayDate, date: string) {
  if (!calendarDateExists(date)) return false;
  if (!rule.recurring) return rule.date === date;
  return holidayOccurrence(rule, date.slice(0, 4)) === date;
}

export function holidayClash(left: HolidayDate, right: HolidayDate) {
  const sameScope = left.scope === right.scope && (right.scope !== "department" || left.departmentId === right.departmentId);
  if (!sameScope) return false;
  if (left.recurring || right.recurring) return left.date.slice(5) === right.date.slice(5);
  return left.date === right.date;
}
