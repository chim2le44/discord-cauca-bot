export const THEME = {
  ocean: 0x0ea5e9,
  teal: 0x06b6d4,
  gold: 0xf59e0b,
  goldenHour: 0xfbbf24,
  emerald: 0x10b981,
  chest: 0xe67e22,
  craft: 0x8b5cf6,
  danger: 0xef4444,
  muted: 0x64748b
};

export const WEATHER_ACCENTS = {
  sunny: 0xf59e0b,
  rain: 0x0ea5e9,
  storm: 0x6366f1,
  blood_moon: 0xdc2626
};

export function formatCoins(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function renderProgressBar(current, max, width = 10) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, current / max)) : 0;
  const filled = Math.round(ratio * width);
  return '▰'.repeat(filled) + '▱'.repeat(width - filled);
}

export function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min} phút ${sec}s` : `${sec}s`;
}

export function formatDurationHm(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}g ${String(m).padStart(2, '0')}p`;
  if (m > 0) return `${m}p ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}
