import 'dotenv/config';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { loadEnv } from './config/env.js';
import { initDatabase } from './db/database.js';
import { createRepositories } from './db/repositories.js';
import { createMinigameManager } from './game/minigame.js';
import { createBossManager } from './game/boss.js';
import { rotateWeatherIfDue } from './game/weather.js';
import { startSchedulers } from './schedulers/loops.js';
import { handleSlashCommand, SLASH_COMMANDS } from './commands/slash/index.js';
import { handlePrefixMessage } from './commands/prefix/index.js';
import { handleComponentInteraction } from './interactions/router.js';
import { buildBossComponents } from './ui/components.js';
import { buildBossEmbed } from './ui/embeds.js';

function main() {
  const env = loadEnv();
  const db = initDatabase(env.dbPath);
  const repo = createRepositories(db);
  rotateWeatherIfDue(repo);
  const minigameManager = createMinigameManager();
  const bossManager = createBossManager({ db, repo });

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent
    ]
  });

  const ctx = { db, repo, minigameManager, bossManager, backupDir: 'data/backups' };

  const schedulers = startSchedulers({
    client,
    db,
    repo,
    bossManager,
    onGoldenHourStart: async ({ channelId, minutes }) => {
      const ch = await client.channels.fetch(channelId).catch(() => null);
      if (ch?.send) {
        await ch.send(`✨ **GIỜ VÀNG BẤT NGỜ!** Trong **${minutes} phút** tới: **x2 May Mắn** (tối thiểu +50) & **+25% giá bán cá**!`).catch(() => {});
      }
    },
    onBossSpawn: async (bossState) => {
      const ch = await client.channels.fetch(bossState.channelId).catch(() => null);
      if (!ch?.send) {
        bossManager.clearBoss();
        return;
      }
      const msg = await ch.send({
        embeds: [buildBossEmbed({ bossState })],
        components: buildBossComponents(false)
      }).catch(() => null);
      if (!msg) {
        bossManager.clearBoss();
        return;
      }
      bossState.messageId = msg.id;
    },
    onBossTimeout: async ({ bossState, payouts }) => {
      const ch = await client.channels.fetch(bossState.channelId).catch(() => null);
      if (ch && bossState.messageId) {
        const msg = await ch.messages.fetch(bossState.messageId).catch(() => null);
        if (msg?.edit) {
          await msg.edit({
            embeds: [buildBossEmbed({ bossState, ended: true, defeated: false, payouts })],
            components: buildBossComponents(true)
          }).catch(() => {});
        }
      }
    }
  });

  async function syncSlashCommands(readyClient) {
    if (env.guildId) {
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
    for (const guild of guilds) {
      await guild.commands.set(SLASH_COMMANDS).catch((err) => {
        console.error(`[Deploy Warning] Không thể đồng bộ lệnh cho server ${guild.name}:`, err.message);
      });
    }
    console.log(`✅ Đã tự động đồng bộ ${SLASH_COMMANDS.length} lệnh "/" cho ${guilds.length} server.`);
  }

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`🎣 Bot câu cá đã sẵn sàng với tên: ${readyClient.user.tag}`);
    await syncSlashCommands(readyClient).catch((err) => {
      console.error('[Deploy Warning] Lỗi đồng bộ lệnh "/":', err.message);
    });
  });

  client.on(Events.GuildCreate, async (guild) => {
    if (!env.guildId) {
      await guild.commands.set(SLASH_COMMANDS).catch(() => {});
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        await handleSlashCommand(ctx, interaction);
      } else if (interaction.isButton() || interaction.isStringSelectMenu()) {
        await handleComponentInteraction(ctx, interaction);
      }
    } catch (err) {
      console.error('[Interaction Error]', err);
      const replyPayload = { content: '⚠️ Có lỗi nhỏ xảy ra, bạn thử lại giúp mình nhé!', ephemeral: true };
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

  const shutdown = () => {
    console.log('🛑 Đang tắt bot an toàn...');
    schedulers.stop();
    client.destroy();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  client.login(env.discordToken).catch((err) => {
    console.error('❌ Đăng nhập Discord thất bại:', err.message);
    shutdown();
  });
}

main();
