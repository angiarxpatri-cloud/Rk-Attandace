export type HolidayDate = { date: string; scope: "all" | "department"; departmentId: string; recurring: boolean };

export function holidayOccurrence(rule: HolidayDate, year: string) {
  return rule.recurring ? `${year}-${rule.date.slice(5)}` : rule.date;
}

export function holidayNextDate(rule: HolidayDate, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return "";
  if (!rule.recurring) return rule.date >= today ? rule.date : "";
  const thisYear = holidayOccurrence(rule, today.slice(0, 4));
  if (thisYear >= today) return thisYear;
  return holidayOccurrence(rule, String(Number(today.slice(0, 4)) + 1));
}

export function holidayObserved(rule: HolidayDate, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  if (!rule.recurring) return rule.date < today;
  return rule.date.slice(0, 4) < today.slice(0, 4) || holidayOccurrence(rule, today.slice(0, 4)) < today;
}

export function holidayClash(left: HolidayDate, right: HolidayDate) {
  const sameScope = left.scope === right.scope && (right.scope !== "department" || left.departmentId === right.departmentId);
  if (!sameScope) return false;
  if (left.recurring || right.recurring) return left.date.slice(5) === right.date.slice(5);
  return left.date === right.date;
}
