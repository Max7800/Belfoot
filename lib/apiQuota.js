// API-Football exposes separate daily and per-minute limits. Only the daily
// header can be recorded as the remaining daily quota.
export function dailyQuotaFromHeaders(headers) {
  const raw = headers?.get?.("x-ratelimit-requests-remaining");
  if (typeof raw !== "string" || !/^\d+$/.test(raw.trim())) return null;
  const count = Number(raw.trim());
  return Number.isSafeInteger(count) ? count : null;
}
