import { backupDatabase, pruneOldBackups, pruneOldQuests } from '../db/database.js';
import { guildStateKey } from '../db/repositories.js';
import { AFK_MAX_DURATION_MS } from '../game/afk.js';
import { pruneOldCasinoRounds } from '../game/casino.js';
import { activateGoldenHour, getVnDateString, getWeatherState, rotateWeatherIfDue } from '../game/weather.js';

const ACTIVITY_WINDOW_MS = 2 * 3600_000;
const AUTO_GOLDEN_INTERVAL_MS = 3.5 * 3600_000;
const AUTO_BOSS_INTERVAL_MS = 5 * 3600_000;
export const AFK_REFRESH_INTERVAL_MS = 10 * 60_000;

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
  onAfkPanelRefresh = async () => {},
  autoStartTimers = true
}) {
  let ticking = false;

  async function tickOnce(nowMs = Date.now()) {
    if (ticking) return;
    ticking = true;
    try {
      rotateWeatherIfDue(repo, nowMs);

      if (!client || client.isReady()) {
        for (const activeBoss of bossManager.listActiveBosses()) {
          if (nowMs >= activeBoss.expiresAt) {
            const timeoutResult = bossManager.finishBoss(false, nowMs, activeBoss.guildId);
            if (timeoutResult) {
              try {
                await onBossTimeout(timeoutResult);
              } catch (err) {
                console.error('[Scheduler Boss Timeout Error]', err);
              }
            }
          }
        }

        for (const { guildId, channelId } of repo.listGuildEventChannels()) {
          try {
            const lastActivity = Number(repo.getServerState(guildStateKey(guildId, 'last_activity_at'), '0')) || 0;
            const isServerActive = Boolean(channelId) && lastActivity > 0 && (nowMs - lastActivity <= ACTIVITY_WINDOW_MS);
            if (!isServerActive) continue;

            const weatherState = getWeatherState(repo, nowMs, guildId);
            const autoGoldenKey = guildStateKey(guildId, 'last_auto_golden_at');
            const lastAutoGolden = Number(repo.getServerState(autoGoldenKey, '0')) || 0;
            if (!weatherState.isGoldenHour && (lastAutoGolden === 0 || nowMs - lastAutoGolden >= AUTO_GOLDEN_INTERVAL_MS)) {
              const gh = activateGoldenHour(repo, 20, nowMs, guildId);
              repo.setServerState(autoGoldenKey, String(nowMs));
              await onGoldenHourStart({ guildId, channelId, ...gh });
            }

            const autoBossKey = guildStateKey(guildId, 'last_auto_boss_at');
            const lastAutoBoss = Number(repo.getServerState(autoBossKey, '0')) || 0;
            if (!bossManager.getActiveBoss(guildId) && (lastAutoBoss === 0 || nowMs - lastAutoBoss >= AUTO_BOSS_INTERVAL_MS)) {
              const spawnRes = bossManager.spawnBoss({ channelId, guildId, nowMs });
              if (spawnRes.ok) {
                const spawned = await onBossSpawn(spawnRes.bossState);
                if (spawned !== false) {
                  repo.setServerState(autoBossKey, String(nowMs));
                }
              }
            }
          } catch (err) {
            console.error('[Scheduler Guild Error]', guildId, err);
          }
        }

        for (const session of repo.listActiveAfkPanels?.() || []) {
          const capAtMs = session.started_at + AFK_MAX_DURATION_MS;
          const isCapped = nowMs >= capAtMs;
          if (isCapped && (session.last_update_at || 0) >= capAtMs) continue;

          const lastAt = session.last_update_at || session.started_at;
          const dueForInterval = nowMs - lastAt >= AFK_REFRESH_INTERVAL_MS;
          const dueForCapFinal = isCapped && (session.last_update_at || 0) < capAtMs;
          if (!dueForInterval && !dueForCapFinal) continue;

          try {
            const res = await onAfkPanelRefresh({ session, nowMs, isCapped });
            if (res === false) {
              repo.clearAfkMessageIfMatch?.(session.user_id, session.message_id);
            } else if (res !== null) {
              repo.touchAfkMessageIfMatch?.(session.user_id, session.message_id, nowMs);
            }
          } catch (err) {
            console.error('[Scheduler AFK Refresh Error]', session.user_id, err);
          }
        }
      }

      const nowDate = new Date(nowMs);
      const todayVn = getVnDateString(nowDate);
      const vnHour = getVnHour(nowDate);
      const lastBackupDate = repo.getServerState('last_backup_date', '');
      if (vnHour >= 4 && lastBackupDate !== todayVn) {
        await backupDatabase(db, backupDir, nowDate);
        try {
          db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        } catch {
          // ignore checkpoint errors on in-memory DBs
        }
        pruneOldBackups(backupDir, 7, nowDate);
        pruneOldQuests(db, 30, nowDate);
        pruneOldCasinoRounds(db, 30, nowMs);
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
