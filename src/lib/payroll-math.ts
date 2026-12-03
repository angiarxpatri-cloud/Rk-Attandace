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

export function paidWeeklyOff(input: { weekday: number; weeklyOff: number[]; workingDays: number[]; countAsPaid: boolean }) {
  if (!input.countAsPaid) return false;
  const ownOff = input.weeklyOff.includes(input.weekday);
  const companyClosed = input.workingDays.length > 0 && !input.workingDays.includes(input.weekday);
  return ownOff || companyClosed;
}

export function payrollDivisor(basis: "calendar" | "fixed" | "custom", calendarDays: number, fixedWorkingDays: number, customDivisor: number) {
  if (basis === "fixed") return fixedWorkingDays;
  if (basis === "custom") return customDivisor;
  return calendarDays;
}

export function payrollFactor(paidDays: number, divisor: number) {
  if (!(divisor > 0) || !Number.isFinite(paidDays)) return 0;
  return Math.min(1, Math.max(0, paidDays) / divisor);
}

export type PayrollAdjustment = { kind: "earning" | "deduction"; amount: number };

export type StatutorySlice = {
  code: string;
  effectiveFrom: string;
  wageCeiling: number;
  employeeRate: number;
  employerRate: number;
};

/** Prorate the priced structure. Adjustments are reapplied so a draft recalculation does not drop them. */
export function assemblePayroll(input: {
  lines: { code: string; name?: string; kind: string; amount: number; percentOf?: string; statutoryCode?: string }[];
  basic: number;
  gross: number;
  factor: number;
  statutory?: StatutorySlice[];
  overtimeAmount?: number;
  lateAmount?: number;
  earlyAmount?: number;
  adjustments?: PayrollAdjustment[];
}) {
  const statutory = input.statutory ?? [];
  const lines = input.lines.map((line) => {
    const rule = line.statutoryCode
      ? statutory.filter((item) => item.code === line.statutoryCode).sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))[0]
      : undefined;
    let amount = money((line.amount ?? 0) * input.factor);
    if (rule) {
      const base = line.percentOf === "gross" ? input.gross : input.basic;
      const ceiling = Number(rule.wageCeiling ?? 0);
      const wages = money((ceiling > 0 ? Math.min(base, ceiling) : base) * input.factor);
      const rate = line.kind === "employer" ? Number(rule.employerRate ?? 0) : Number(rule.employeeRate ?? 0);
      amount = money(wages * rate / 100);
    }
    return { code: line.code, name: line.name ?? line.code, kind: line.kind, amount };
  });
  if ((input.overtimeAmount ?? 0) > 0) lines.push({ code: "overtime", name: "Overtime", kind: "earning", amount: money(input.overtimeAmount ?? 0) });
  if ((input.lateAmount ?? 0) > 0) lines.push({ code: "late", name: "Late arrival deduction", kind: "deduction", amount: money(input.lateAmount ?? 0) });
  if ((input.earlyAmount ?? 0) > 0) lines.push({ code: "early", name: "Early departure deduction", kind: "deduction", amount: money(input.earlyAmount ?? 0) });
  const adjustments = input.adjustments ?? [];
  const extraEarning = adjustments.filter((item) => item.kind === "earning").reduce((sum, item) => sum + item.amount, 0);
  const extraDeduction = adjustments.filter((item) => item.kind === "deduction").reduce((sum, item) => sum + item.amount, 0);
  const earned = money(lines.filter((line) => line.kind === "earning").reduce((sum, line) => sum + line.amount, 0) + extraEarning);
  const deducted = money(lines.filter((line) => line.kind === "deduction").reduce((sum, line) => sum + line.amount, 0) + extraDeduction);
  return { lines, gross: earned, totalDeductions: deducted, net: money(earned - deducted) };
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
