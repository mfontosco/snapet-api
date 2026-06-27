export function calculateLeaveDays(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);

  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);

  const diffTime = end.getTime() - start.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  return diffDays + 1;
}

export function datesOverlap(
  start1: string,
  end1: string,
  start2: string,
  end2: string,
): boolean {
  const s1 = new Date(start1);
  const e1 = new Date(end1);
  const s2 = new Date(start2);
  const e2 = new Date(end2);

  s1.setUTCHours(0, 0, 0, 0);
  e1.setUTCHours(0, 0, 0, 0);
  s2.setUTCHours(0, 0, 0, 0);
  e2.setUTCHours(0, 0, 0, 0);

  return s1.getTime() <= e2.getTime() && s2.getTime() <= e1.getTime();
}

export function isDateInPast(date: string): boolean {
  const checkDate = new Date(date);
  const today = new Date();

  checkDate.setUTCHours(0, 0, 0, 0);
  today.setUTCHours(0, 0, 0, 0);

  return checkDate.getTime() < today.getTime();
}

export function generateApprovalIdempotencyKey(
  leaveRequestId: string,
  approverId: string,
  tenantId: string,
): string {
  return `${tenantId}:${leaveRequestId}:${approverId}`;
}
