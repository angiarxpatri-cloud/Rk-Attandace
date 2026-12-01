export function monthsIntoLeaveYear(today: string, leaveYearStart = "01-01") {
  const start = /^\d{2}-\d{2}$/.test(leaveYearStart) ? leaveYearStart : "01-01";
  const startMonth = Number(start.slice(0, 2));
  const todayMonth = Number(today.slice(5, 7));
  const months = today.slice(5) >= start ? todayMonth - startMonth + 1 : 12 - startMonth + todayMonth + 1;
  return Math.min(12, Math.max(1, months));
}

export function openingAllocation(input: {
  annualAllowance: number;
  accrual: "none" | "monthly" | "yearly";
  carryForwardLimit: number;
  unused: number;
  monthsIntoYear: number;
}) {
  const carried = Math.min(Math.max(0, input.unused), Math.max(0, input.carryForwardLimit));
  if (input.accrual === "monthly") {
    const months = Math.min(12, Math.max(1, Math.trunc(input.monthsIntoYear)));
    return Math.round(((input.annualAllowance / 12) * months + carried) * 100) / 100;
  }
  if (input.accrual === "yearly") return Math.round((input.annualAllowance + carried) * 100) / 100;
  return input.annualAllowance;
}
