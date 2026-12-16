/*
 * Deterministic daily cost generator (R-1).
 *
 * amount(account, service, region, date) depends ONLY on those inputs and the
 * absolute calendar date — never on the execution date. Re-running the seed on
 * any day, or across month transitions, regenerates identical amounts for
 * every historical day. The execution date only decides WHICH days exist
 * (window) and which are still flagged isEstimated.
 *
 *   daily = monthlyUsd / daysInMonth(date)
 *         × monthFactor(year-month)      absolute-calendar growth + jitter
 *         × weekdayFactor(day of week)
 *         × noise(account, service, date)   ±8 %
 *
 * Amounts are stored with 4 decimals; arithmetic uses integer 1/10,000 units.
 */
import type { DemoAccountKey } from './data/aws-accounts';
import { demoCostProfiles } from './data/cost-profiles';

export const COST_ANCHOR_YEAR = 2026;
export const COST_ANCHOR_MONTH = 12; // run-rates in cost-profiles are for 2026-12
export const MONTHLY_GROWTH = 0.012;
export const ESTIMATED_DAYS = 2; // today and yesterday are isEstimated

const WEEKDAY_FACTOR = [0.9, 1.04, 1.05, 1.05, 1.04, 1.02, 0.9]; // Sun..Sat
const UNITS = 10_000; // Decimal(20,8) column; we use 4 decimal places

export type GeneratedCost = {
  account: DemoAccountKey;
  service: string;
  region: string;
  periodStart: Date; // UTC midnight
  periodEnd: Date; // next UTC midnight (Cost Explorer DAILY convention)
  amountUnits: number; // amount × 10,000
  isEstimated: boolean;
};

/* FNV-1a 32-bit → [0, 1). Pure and platform independent. */
export function hashUnit(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash / 0x1_0000_0000;
}

export function utcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

/* Growth relative to the anchor month, based on the absolute calendar month. */
export function monthFactor(
  account: string,
  service: string,
  year: number,
  monthIndex0: number
): number {
  const monthsFromAnchor =
    (year - COST_ANCHOR_YEAR) * 12 + (monthIndex0 + 1 - COST_ANCHOR_MONTH);
  const yearMonth = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
  const jitter =
    (hashUnit(`month|${account}|${service}|${yearMonth}`) - 0.5) * 0.06;
  return Math.max(0.5, 1 + MONTHLY_GROWTH * monthsFromAnchor + jitter);
}

export function dailyAmountUnits(
  account: DemoAccountKey,
  service: string,
  region: string,
  monthlyUsd: number,
  day: Date
): number {
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth();
  const noise =
    1 +
    (hashUnit(`day|${account}|${service}|${region}|${isoDay(day)}`) - 0.5) *
      0.16;
  const value =
    (monthlyUsd / daysInMonth(year, month)) *
    monthFactor(account, service, year, month) *
    WEEKDAY_FACTOR[day.getUTCDay()] *
    noise;
  return Math.round(value * UNITS);
}

export function unitsToDecimalString(units: number): string {
  const sign = units < 0 ? '-' : '';
  const abs = Math.abs(units);
  return `${sign}${Math.floor(abs / UNITS)}.${String(abs % UNITS).padStart(4, '0')}`;
}

/* Window: first day of the previous UTC month through asOf (inclusive). */
export function costWindow(asOf: Date): { start: Date; end: Date } {
  const end = utcDay(asOf);
  const start = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, 1)
  );
  return { start, end };
}

export function generateCosts(asOf: Date): GeneratedCost[] {
  const { start, end } = costWindow(asOf);
  const estimatedFrom = addDays(end, -(ESTIMATED_DAYS - 1));
  const rows: GeneratedCost[] = [];

  for (const [account, lines] of Object.entries(demoCostProfiles) as [
    DemoAccountKey,
    NonNullable<(typeof demoCostProfiles)[DemoAccountKey]>
  ][]) {
    for (const line of lines) {
      for (let day = start; day <= end; day = addDays(day, 1)) {
        rows.push({
          account,
          service: line.service,
          region: line.region,
          periodStart: day,
          periodEnd: addDays(day, 1),
          amountUnits: dailyAmountUnits(
            account,
            line.service,
            line.region,
            line.monthlyUsd,
            day
          ),
          isEstimated: day >= estimatedFrom
        });
      }
    }
  }
  return rows;
}

export function costRowKey(
  account: string,
  service: string,
  region: string,
  periodStart: Date
): string {
  return `${account}|${service}|${region}|${isoDay(periodStart)}`;
}

/* Sum of generated amounts for one account over [from, toExclusive). */
export function accountTotalUnits(
  account: DemoAccountKey,
  from: Date,
  toExclusive: Date
): number {
  const lines = demoCostProfiles[account] ?? [];
  let total = 0;
  for (const line of lines) {
    for (let day = from; day < toExclusive; day = addDays(day, 1)) {
      total += dailyAmountUnits(
        account,
        line.service,
        line.region,
        line.monthlyUsd,
        day
      );
    }
  }
  return total;
}
