export type PricedComponent = {
  code: string;
  name?: string;
  kind: "earning" | "deduction" | "employer" | string;
  method: "fixed" | "percent" | string;
  value: number;
  percentOf?: "basic" | "gross" | string;
  statutoryCode?: string;
  amount?: number;
};

function money(value: number) {
  return Math.round(value * 100) / 100;
}

export type PayrollDayCredit = {
  paid: number;
  unpaid: number;
  weeklyOffs: number;
  holidays: number;
  unpaidLeave: number;
  late: number;
  early: number;
  overtimeMinutes: number;
};

export function leaveCountsAsUnpaid(deductsBalance: boolean, deductUnpaidLeave: boolean) {
  return deductUnpaidLeave && !deductsBalance;
}

export function creditPayrollDay(input: {
  today: string;
  date: string;
  holidayPaid: boolean;
  weeklyOffPaid: boolean;
  leave: { halfDay: boolean; unpaid: boolean } | null;
  record: { status: string; lateMinutes: number; earlyMinutes: number; overtimeMinutes: number } | null;
  countOvertime: boolean;
}): PayrollDayCredit {
  const credit: PayrollDayCredit = { paid: 0, unpaid: 0, weeklyOffs: 0, holidays: 0, unpaidLeave: 0, late: 0, early: 0, overtimeMinutes: 0 };
  if (input.holidayPaid) { credit.holidays = 1; credit.paid = 1; return credit; }
  if (input.weeklyOffPaid) { credit.weeklyOffs = 1; credit.paid = 1; return credit; }
  const leave = input.leave;
  if (leave && !leave.halfDay) {
    if (leave.unpaid) { credit.unpaidLeave = 1; credit.unpaid = 1; }
    else credit.paid = 1;
    return credit;
  }
  if (leave?.halfDay) {
    if (leave.unpaid) { credit.unpaidLeave = 0.5; credit.unpaid = 0.5; }
    else credit.paid = 0.5;
  }
  const record = input.record;
  if (record) {
    if (record.lateMinutes > 0) credit.late = 1;
    if (record.earlyMinutes > 0) credit.early = 1;
    if (input.countOvertime) credit.overtimeMinutes = record.overtimeMinutes;
    if (leave?.halfDay) {
      if (record.status === "absent") credit.unpaid += 0.5;
      else credit.paid += 0.5;
    } else if (record.status === "half_day") credit.paid += 0.5;
    else if (record.status === "absent") credit.unpaid += 1;
    else credit.paid += 1;
    return credit;
  }
  if (leave?.halfDay) {
    if (input.date > input.today) credit.paid += 0.5;
    else credit.unpaid += 0.5;
    return credit;
  }
  if (input.date > input.today) credit.paid += 1;
  else credit.unpaid += 1;
  return credit;
}

export type SalaryRevisionRef = { structureId: string; effectiveFrom: string };

export function structureEffectiveOn(profile: { structureId: string; effectiveFrom: string; revisions?: SalaryRevisionRef[] }, onDate: string) {
  const revisions = (profile.revisions ?? []).filter((item) => item.structureId && /^\d{4}-\d{2}-\d{2}$/.test(item.effectiveFrom));
  const pool = revisions.length > 0 ? revisions : profile.structureId && profile.effectiveFrom ? [{ structureId: profile.structureId, effectiveFrom: profile.effectiveFrom }] : [];
  return pool.filter((item) => item.effectiveFrom <= onDate).sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))[0]?.structureId ?? "";
}

export function priceStructure(components: PricedComponent[]) {
  const basic = components.find((item) => item.code === "basic")?.value ?? 0;
  const priced = (item: PricedComponent, grossBase: number) => {
    if (item.method === "fixed" || item.code === "basic") return item.value;
    const base = item.percentOf === "gross" ? grossBase : basic;
    return money(base * item.value / 100);
  };
  const earningBase = money(components.filter((item) => item.kind === "earning" && !(item.method === "percent" && item.percentOf === "gross")).reduce((sum, item) => sum + priced(item, 0), 0));
  const withEarnings = components.map((item) => ({ ...item, amount: item.kind === "earning" ? priced(item, earningBase) : 0 }));
  const gross = money(withEarnings.filter((item) => item.kind === "earning").reduce((sum, item) => sum + (item.amount ?? 0), 0));
  const lines = withEarnings.map((item) => item.kind === "earning" ? item : { ...item, amount: priced(item, gross) });
  const deductionTotal = money(lines.filter((item) => item.kind === "deduction").reduce((sum, item) => sum + (item.amount ?? 0), 0));
  const employer = money(lines.filter((item) => item.kind === "employer").reduce((sum, item) => sum + (item.amount ?? 0), 0));
  return { lines, gross, deductionTotal, net: money(gross - deductionTotal), ctc: money((gross + employer) * 12) };
}
