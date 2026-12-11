import { formatNumber, t } from '@/i18n/i18n';

/** Display formatting only — no game rules. */

export function formatKcal(kcal: number): string {
  if (kcal >= 10_000) return `${Math.round(kcal / 1000)}k kcal`;
  return `${Math.round(kcal)} kcal`;
}

export function formatLiters(liters: number): string {
  return liters >= 100 ? `${Math.round(liters)} L` : `${liters.toFixed(1)} L`;
}

export function formatEnergy(wh: number): string {
  return wh >= 1000 ? `${(wh / 1000).toFixed(1)} kWh` : `${Math.round(wh)} Wh`;
}

export function formatPower(w: number): string {
  return w >= 1000 ? `${(w / 1000).toFixed(2)} kW` : `${Math.round(w)} W`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function formatTemperature(c: number): string {
  return `${c.toFixed(1)} °C`;
}

export function formatDays(days: number): string {
  if (!Number.isFinite(days)) return '—';
  if (days >= 1000) return t('common.manyDays');
  return days < 1
    ? t('common.hours', { count: Math.round(days * 24) })
    : t('common.days', { count: Math.floor(days) });
}

export function formatCredits(credits: number): string {
  return t('common.credits', { amount: formatNumber(credits) });
}

export function randomSeed(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] ?? 1;
}
