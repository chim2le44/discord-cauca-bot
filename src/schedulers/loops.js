import { backupDatabase, pruneOldBackups } from '../db/database.js';
import { activateGoldenHour, getVnDateString, getWeatherState, rotateWeatherIfDue } from '../game/weather.js';

const ACTIVITY_WINDOW_MS = 2 * 3600_000;
const AUTO_GOLDEN_INTERVAL_MS = 3.5 * 3600_000;
const AUTO_BOSS_INTERVAL_MS = 5 * 3600_000;

function getVnHour(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    hour12: false
  }).formatToParts(now);
  return Number(parts.find((p) => p.type === 'hour')?.value || 0);
}

/**
 * Bộ hẹn giờ nhẹ chạy định kỳ 60s: xoay thời tiết, Giờ Vàng/Boss theo hoạt động, và sao lưu 04:00 VN.
 */
export function startSchedulers({
  client = null,
  db,
  repo,
  bossManager,
  backupDir = 'data/backups',
  onGoldenHourStart = async () => {},
  onBossSpawn = async () => {},
  onBossTimeout = async () => {},
  autoStartTimers = true
}) {
  let ticking = false;

  async function tickOnce(nowMs = Date.now()) {
    if (ticking) return;
    ticking = true;
    try {
      rotateWeatherIfDue(repo, nowMs);

      const activeBoss = bossManager.getActiveBoss();
      if (activeBoss && nowMs >= activeBoss.expiresAt) {
        const timeoutResult = bossManager.finishBoss(false, nowMs);
        if (timeoutResult) {
          await onBossTimeout(timeoutResult);
        }
      }

      const eventChannelId = repo.getServerState('event_channel_id', '');
      const lastActivity = Number(repo.getServerState('last_activity_at', '0')) || 0;
      const isServerActive = Boolean(eventChannelId) && lastActivity > 0 && (nowMs - lastActivity <= ACTIVITY_WINDOW_MS);

      if (isServerActive) {
        const weatherState = getWeatherState(repo, nowMs);
        const lastAutoGolden = Number(repo.getServerState('last_auto_golden_at', '0')) || 0;
        if (!weatherState.isGoldenHour && (lastAutoGolden === 0 || nowMs - lastAutoGolden >= AUTO_GOLDEN_INTERVAL_MS)) {
          const gh = activateGoldenHour(repo, 20, nowMs);
          repo.setServerState('last_auto_golden_at', String(nowMs));
          await onGoldenHourStart({ channelId: eventChannelId, ...gh });
        }

        const lastAutoBoss = Number(repo.getServerState('last_auto_boss_at', '0')) || 0;
        if (!bossManager.getActiveBoss() && (lastAutoBoss === 0 || nowMs - lastAutoBoss >= AUTO_BOSS_INTERVAL_MS)) {
          const spawnRes = bossManager.spawnBoss({ channelId: eventChannelId, nowMs });
          if (spawnRes.ok) {
            repo.setServerState('last_auto_boss_at', String(nowMs));
            await onBossSpawn(spawnRes.bossState);
          }
        }
      }

      const nowDate = new Date(nowMs);
      const todayVn = getVnDateString(nowDate);
      const vnHour = getVnHour(nowDate);
      const lastBackupDate = repo.getServerState('last_backup_date', '');
      if (vnHour >= 4 && lastBackupDate !== todayVn) {
        await backupDatabase(db, backupDir, nowDate);
        pruneOldBackups(backupDir, 7, nowDate);
        repo.setServerState('last_backup_date', todayVn);
      }
    } finally {
      ticking = false;
    }
  }

  let timer = null;
  if (autoStartTimers) {
    timer = setInterval(() => {
      tickOnce().catch((err) => console.error('[Scheduler Error]', err));
    }, 60_000);
    timer.unref?.();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { stop, tickOnce, client };
}
