import { WEATHERS, WEATHER_MAP, WEATHER_DURATION_MS } from '../data/weather.js';
import { guildStateKey } from '../db/repositories.js';
export { getVnDateString } from '../db/database.js';

/**
 * Đọc trạng thái thời tiết (toàn cục) và Giờ Vàng (theo từng server) đã lưu bền vững trong server_state.
 */
export function getWeatherState(repo, nowMs = Date.now(), guildId = '') {
  const weatherId = repo.getServerState('weather', 'sunny');
  const weather = WEATHER_MAP[weatherId] || WEATHERS[0];
  const nextChangeAt = Number(repo.getServerState('weather_next_change_at', '0')) || 0;
  const goldenHourUntil = Number(repo.getServerState(guildStateKey(guildId, 'golden_hour_until'), '0')) || 0;

  return {
    weather,
    nextChangeAt,
    goldenHourUntil,
    isGoldenHour: goldenHourUntil > nowMs
  };
}

function pickWeightedWeather(rng = Math.random) {
  const total = WEATHERS.reduce((sum, w) => sum + w.weight, 0);
  let roll = rng() * total;
  for (const w of WEATHERS) {
    roll -= w.weight;
    if (roll <= 0) return w;
  }
  return WEATHERS[0];
}

/**
 * Xoay vòng thời tiết mỗi 45 phút nếu chưa khởi tạo hoặc đã quá hạn.
 */
export function rotateWeatherIfDue(repo, nowMs = Date.now(), rng = Math.random) {
  const savedWeather = repo.getServerState('weather', null);
  const nextChangeAt = Number(repo.getServerState('weather_next_change_at', '0')) || 0;

  if (savedWeather && nextChangeAt > nowMs) {
    return { changed: false, state: getWeatherState(repo, nowMs) };
  }

  const next = pickWeightedWeather(rng);
  repo.setServerState('weather', next.id);
  repo.setServerState('weather_next_change_at', String(nowMs + WEATHER_DURATION_MS));
  return { changed: true, state: getWeatherState(repo, nowMs) };
}

/**
 * Kích hoạt (hoặc gia hạn) sự kiện Giờ Vàng trong khoảng 5–120 phút.
 */
export function activateGoldenHour(repo, minutes = 20, nowMs = Date.now(), guildId = '') {
  const clamped = Math.min(120, Math.max(5, Math.round(minutes)));
  const key = guildStateKey(guildId, 'golden_hour_until');
  const currentUntil = Number(repo.getServerState(key, '0')) || 0;
  const base = Math.max(nowMs, currentUntil);
  const goldenHourUntil = base + clamped * 60_000;
  repo.setServerState(key, String(goldenHourUntil));
  return { goldenHourUntil, minutes: clamped };
}
