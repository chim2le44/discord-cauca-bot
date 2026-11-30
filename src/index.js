import 'dotenv/config';
import path from 'node:path';
import { ActivityType, Client, Events, GatewayIntentBits, MessageFlags, Options } from 'discord.js';
import { loadEnv } from './config/env.js';
import { acquireProcessLock, initDatabase, runInTransaction } from './db/database.js';
import { createRepositories, guildStateKey } from './db/repositories.js';
import { createMinigameManager } from './game/minigame.js';
import { createBossManager } from './game/boss.js';
import { createHuntManager } from './game/hunt.js';
import { createArenaManager } from './game/arena.js';
import { createCasinoManager } from './game/casino.js';
import { rotateWeatherIfDue } from './game/weather.js';
import { startSchedulers } from './schedulers/loops.js';
import { handleSlashCommand, SLASH_COMMANDS } from './commands/slash/index.js';
import { handlePrefixMessage } from './commands/prefix/index.js';
import { handleComponentInteraction } from './interactions/router.js';
import { createCasinoController } from './interactions/casinoRouter.js';
import { canUsePrefixInChannel, migrateLegacyAllowedChannels } from './interactions/guards.js';
import { buildAfkView, toUpdatePayload } from './interactions/views.js';
import { defaultAsyncCasinoMediaRenderer } from './ui/casinoMedia.js';
import { buildBossView, buildGoldenHourSpotlightView } from './ui/embeds.js';

function main() {
  const env = loadEnv();
  const lock = acquireProcessLock(env.dbPath);
  process.on('exit', () => lock.release());
  const db = initDatabase(env.dbPath);
  const repo = createRepositories(db);
  rotateWeatherIfDue(repo);
  const minigameManager = createMinigameManager();
  const bossManager = createBossManager({ db, repo });
  const huntManager = createHuntManager({ db, repo });
  const arenaManager = createArenaManager({ db, repo });
  const casinoManager = createCasinoManager({ db, repo, runInTransaction, guildStateKey });
  const isUserBusy = (uid) =>
    minigameManager.hasActiveSession(uid)
    || huntManager.hasActiveHunt(uid)
    || arenaManager.hasActiveParticipant(uid);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent
    ],
    allowedMentions: { parse: [] },
    makeCache: Options.cacheWithLimits({
      MessageManager: 0,
      ReactionManager: 0,
      ReactionUserManager: 0,
      GuildStickerManager: 0,
      GuildScheduledEventManager: 0,
      StageInstanceManager: 0,
      PresenceManager: 0,
      VoiceStateManager: 0,
      ThreadManager: 0,
      UserManager: 200,
      GuildMemberManager: {
        maxSize: 200,
        keepOverLimit: (member) => member.id === member.client.user?.id
      }
    })
  });

  const casinoController = createCasinoController({
    casinoManager,
    repo,
    client,
    canUsePrefixInChannel
  });

  const backupDir = env.dbPath === ':memory:' ? 'data/backups' : path.join(path.dirname(env.dbPath), 'backups');
  const ownerIds = new Set(env.ownerIds);

  async function resolveOwners(readyClient = client) {
    try {
      const app = await readyClient.application?.fetch();
      const owner = app?.owner;
      if (!owner) return;
      if ('members' in owner && owner.members) {
        for (const member of owner.members.values()) {
          ownerIds.add(member.id);
        }
      } else if (owner.id) {
        ownerIds.add(owner.id);
      }
    } catch (err) {
      console.error('[Owner Fetch Warning]', err.message);
    }
  }

  const ctx = { db, repo, minigameManager, bossManager, huntManager, arenaManager, casinoManager, casinoController, isUserBusy, backupDir, ownerIds, resolveOwners, startedAt: Date.now() };

  const schedulers = startSchedulers({
    client,
    db,
    repo,
    bossManager,
    backupDir,
    onGoldenHourStart: async ({ channelId, minutes }) => {
      const ch = await client.channels.fetch(channelId).catch(() => null);
      if (ch?.send) {
        await ch.send(buildGoldenHourSpotlightView({ minutes, isAuto: true })).catch(() => {});
      }
    },
    onBossSpawn: async (bossState) => {
      const ch = await client.channels.fetch(bossState.channelId).catch(() => null);
      if (!ch?.send) {
        bossManager.clearBoss(bossState.guildId);
        return false;
      }
      const msg = await ch.send(buildBossView({ bossState })).catch(() => null);
      if (!msg) {
        bossManager.clearBoss(bossState.guildId);
        return false;
      }
      bossState.messageId = msg.id;
      return true;
    },
    onBossTimeout: async ({ bossState, payouts }) => {
      const ch = await client.channels.fetch(bossState.channelId).catch(() => null);
      if (ch && bossState.messageId) {
        const msg = await ch.messages.fetch(bossState.messageId).catch(() => null);
        if (msg?.edit) {
          await msg.edit(toUpdatePayload(buildBossView({ bossState, ended: true, defeated: false, payouts }))).catch(() => {});
        }
      }
    },
    onAfkPanelRefresh: async ({ session }) => {
      const ch = await client.channels.fetch(session.channel_id).catch((err) => {
        if (err?.code === 10003 || err?.code === 50001) return false;
        return null;
      });
      if (ch === false) return false;
      if (!ch?.messages?.edit) return null;
      const view = buildAfkView(ctx, session.user_id, session.display_name || 'Cần thủ', session.guild_id || '');
      try {
        await ch.messages.edit(session.message_id, toUpdatePayload(view));
        return true;
      } catch (err) {
        if (err?.code === 10008 || err?.code === 10003 || err?.code === 50001 || err?.code === 50013) {
          return false;
        }
        throw err;
      }
    }
  });

  const GLOBAL_SYNC_GUILD_THRESHOLD = 25;

  async function syncSlashCommands(readyClient) {
    if (env.guildId) {
      await readyClient.application?.commands?.set([]).catch(() => {});
      const guild = await readyClient.guilds.fetch(env.guildId).catch(() => null);
      if (guild) {
        await guild.commands.set(SLASH_COMMANDS);
        console.log(`✅ Đã đồng bộ ${SLASH_COMMANDS.length} lệnh "/" cho server ${guild.name}.`);
      }
      return;
    }

    const guilds = [...readyClient.guilds.cache.values()];
    if (guilds.length === 0) {
      console.log('ℹ️ Bot chưa nằm trong server nào — hãy dùng link OAuth2 để mời bot vào server nhé!');
      return;
    }
    if (guilds.length > GLOBAL_SYNC_GUILD_THRESHOLD) {
      await readyClient.application?.commands?.set(SLASH_COMMANDS);
      if (repo.getServerState('slash_sync_mode') !== 'global') {
        for (const guild of guilds) {
          await guild.commands.set([]).catch(() => {});
        }
        repo.setServerState('slash_sync_mode', 'global');
      }
      console.log(`✅ Đã đồng bộ ${SLASH_COMMANDS.length} lệnh "/" ở chế độ global (${guilds.length} server).`);
      return;
    }

    await readyClient.application?.commands?.set([]).catch(() => {});
    for (const guild of guilds) {
      await guild.commands.set(SLASH_COMMANDS).catch((err) => {
        console.error(`[Deploy Warning] Không thể đồng bộ lệnh cho server ${guild.name}:`, err.message);
      });
    }
    repo.setServerState('slash_sync_mode', 'guild');
    console.log(`✅ Đã tự động đồng bộ ${SLASH_COMMANDS.length} lệnh "/" cho ${guilds.length} server.`);
  }

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`🎣 Bot câu cá đã sẵn sàng với tên: ${readyClient.user.tag}`);
    readyClient.user.setPresence({
      status: 'online',
      activities: [{ name: '🎣 /fish • Câu cá giải trí', type: ActivityType.Playing }]
    });
    await resolveOwners(readyClient);
    const migrated = await migrateLegacyAllowedChannels(repo, readyClient).catch(() => 0);
    if (migrated > 0) {
      console.log(`✅ Đã tự chuyển ${migrated} kênh câu cá cũ sang cấu hình theo server.`);
    }
    await syncSlashCommands(readyClient).catch((err) => {
      console.error('[Deploy Warning] Lỗi đồng bộ lệnh "/":', err.message);
    });
    await casinoController.reconcileOnReady().catch((err) => {
      console.error('[Casino Reconcile Error]', err.message);
    });
  });

  client.on(Events.GuildCreate, async (guild) => {
    if (!env.guildId && client.guilds.cache.size <= GLOBAL_SYNC_GUILD_THRESHOLD) {
      await guild.commands.set(SLASH_COMMANDS).catch(() => {});
    }
  });

  client.on(Events.Error, (err) => {
    console.error('[Discord Client Error]', err.message);
  });

  client.on(Events.Invalidated, () => {
    console.error('[Discord Session Invalidated] Phiên Discord bị hủy, đang thoát để host tự khởi động lại...');
    shutdown(1);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        await handleSlashCommand(ctx, interaction);
      } else if (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) {
        await handleComponentInteraction(ctx, interaction);
      }
    } catch (err) {
      console.error('[Interaction Error]', err);
      const replyPayload = { content: '⚠️ Có lỗi nhỏ xảy ra, bạn thử lại giúp mình nhé!', flags: MessageFlags.Ephemeral };
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(replyPayload).catch(() => {});
      } else {
        await interaction.reply(replyPayload).catch(() => {});
      }
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    try {
      await handlePrefixMessage(ctx, message);
    } catch (err) {
      console.error('[Prefix Error]', err);
    }
  });

  let shuttingDown = false;
  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('🛑 Đang tắt bot an toàn...');
    schedulers.stop();
    casinoController.stop();
    await defaultAsyncCasinoMediaRenderer.terminate().catch(() => {});
    await Promise.race([
      Promise.resolve(client.destroy()).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 3000))
    ]);
    try {
      db.close();
    } catch {
      // ignore db close errors on shutdown
    }
    lock.release();
    process.exit(exitCode);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  process.on('unhandledRejection', (err) => {
    console.error('[Unhandled Rejection]', err);
  });

  client.login(env.discordToken).catch((err) => {
    console.error('❌ Đăng nhập Discord thất bại:', err.message);
    shutdown(1);
  });
}

main();
