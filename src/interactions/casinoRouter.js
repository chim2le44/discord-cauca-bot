import { MessageFlags } from 'discord.js';
import { guildStateKey } from '../db/repositories.js';
import { toV2UpdatePayload } from '../ui/v2.js';
import { formatCoins } from '../ui/theme.js';
import {
  formatBetLabel,
  MAX_BET_PER_ROUND,
  MIN_BET,
  normalizeBcChoice,
  normalizeTxMainChoice,
  stripDiacritics
} from '../game/casino.js';
import {
  buildBetModal,
  buildCasinoRulesView,
  buildCasinoTableView,
  buildMyBetsView,
  buildMyCoinsView,
  buildTxSoiCauView,
  shortName
} from '../ui/casinoViews.js';
import { defaultAsyncCasinoMediaRenderer, REVEAL_DURATION_MS } from '../ui/casinoMedia.js';

const NO_MENTIONS = { parse: [] };

async function renderMediaSafely(mediaRenderer, kind, payload) {
  if (!mediaRenderer) return null;
  try {
    if (kind === 'reveal') {
      if (typeof mediaRenderer.renderRevealAsync === 'function') {
        return await mediaRenderer.renderRevealAsync(payload);
      }
      if (typeof mediaRenderer.renderReveal === 'function') {
        return mediaRenderer.renderReveal(payload);
      }
    } else {
      if (typeof mediaRenderer.renderSettledAsync === 'function') {
        return await mediaRenderer.renderSettledAsync(payload);
      }
      if (typeof mediaRenderer.renderSettled === 'function') {
        return mediaRenderer.renderSettled(payload);
      }
    }
  } catch (err) {
    console.error('[Casino Media Render Error]', kind, err?.message || err);
  }
  return null;
}

export function getGameChannels(repo, gameType, guildId = '') {
  const list = repo.getJsonState(guildStateKey(guildId, `game_channels:${gameType}`), []);
  return Array.isArray(list) ? list : [];
}

export function isGameChannelAllowed(repo, gameType, channelId, guildId = '') {
  const dedicated = getGameChannels(repo, gameType, guildId);
  if (dedicated.length > 0) {
    return dedicated.includes(channelId);
  }
  const fallback = repo.getJsonState(guildStateKey(guildId, 'allowed_channels'), []);
  if (!Array.isArray(fallback) || fallback.length === 0) return true;
  return fallback.includes(channelId);
}

export function parseCasinoPrefix(content) {
  if (typeof content !== 'string') return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith('.') || trimmed.length < 2) return null;

  const parts = trimmed.slice(1).trim().split(/\s+/);
  const cmdRaw = stripDiacritics(parts[0] || '').toLowerCase();
  if (cmdRaw === 'sc' || cmdRaw === 'soicau') {
    return { gameType: 'tx', mode: 'soicau' };
  }
  if (cmdRaw === 'mc' || cmdRaw === 'sodu') {
    return { gameType: 'wallet', mode: 'balance' };
  }
  const gameType = (cmdRaw === 'tx' || cmdRaw === 'taixiu')
    ? 'tx'
    : (cmdRaw === 'bc' || cmdRaw === 'baucua')
      ? 'bc'
      : null;
  if (!gameType) return null;

  const args = parts.slice(1);
  if (args.length === 0) {
    return { gameType, mode: 'open' };
  }

  if (gameType === 'tx') {
    const arg0 = stripDiacritics(args[0]).toLowerCase();
    const mainChoice = normalizeTxMainChoice(arg0);
    if (mainChoice) {
      if (args.length !== 2) return { gameType: 'tx', mode: 'usage' };
      return { gameType: 'tx', mode: 'bet', betKind: 'main', choice: mainChoice, rawAmount: args[1] };
    }
    if (arg0 === 'so' || arg0 === 'num') {
      if (args.length !== 3) return { gameType: 'tx', mode: 'usage' };
      return { gameType: 'tx', mode: 'bet', betKind: 'num', choice: args[1], rawAmount: args[2] };
    }
    if (arg0 === 'tong' || arg0 === 'sum') {
      if (args.length !== 3) return { gameType: 'tx', mode: 'usage' };
      return { gameType: 'tx', mode: 'bet', betKind: 'sum', choice: args[1], rawAmount: args[2] };
    }
    if (/^[1-6]$/.test(arg0) && args.length === 2) {
      return { gameType: 'tx', mode: 'bet', betKind: 'num', choice: arg0, rawAmount: args[1] };
    }
    return { gameType: 'tx', mode: 'usage' };
  }

  const face = normalizeBcChoice(args[0]);
  if (!face || args.length !== 2) {
    return { gameType: 'bc', mode: 'usage' };
  }
  return { gameType: 'bc', mode: 'bet', betKind: 'face', choice: face, rawAmount: args[1] };
}

export function formatBetError(res) {
  switch (res?.reason) {
    case 'round_closed':
      return '⏱️ Phiên cược này đã chốt sổ rồi, hãy chờ mở bàn mới nhé!';
    case 'invalid_choice':
      return '⚠️ Cửa cược không hợp lệ (Tài Xỉu: Số `1–6` hoặc Tổng `4–17`; Bầu Cua: `bau/cua/tom/ca/ga/nai`).';
    case 'tx_opposite_main':
      return '⚠️ Trong 1 phiên Tài Xỉu chỉ được theo **1 cửa chính** (Tài hoặc Xỉu), không thể đặt 2 đầu!';
    case 'tx_side_limit':
      return `⚠️ Mỗi phiên chỉ được đặt tối đa **${res.max} cửa phụ** (Số/Tổng).`;
    case 'bc_choice_limit':
      return `⚠️ Mỗi phiên Bầu Cua chỉ được đặt tối đa **${res.max} linh vật**.`;
    case 'max_bet_reached':
      return `⚠️ Bạn đã chạm trần **${formatCoins(res.maxBet)} xu/phiên** ở bàn này rồi.`;
    case 'max_bet_exceeded':
      return `⚠️ Bạn chỉ có thể đặt thêm tối đa **${formatCoins(res.remainingCap)} xu** ở phiên này (trần ${formatCoins(res.maxBet)} xu).`;
    case 'min_bet':
      return `⚠️ Mức cược tối thiểu là **${formatCoins(res.minBet || MIN_BET)} xu**.`;
    case 'insufficient_coins':
      return `💸 Không đủ xu! Cần **${formatCoins(res.needed)} xu** (hiện có **${formatCoins(res.balance)} xu**).`;
    case 'invalid_amount':
      return '⚠️ Số xu không hợp lệ. Hãy nhập số nguyên (vd `1000`, `5k`) hoặc `all`.';
    default:
      return '⚠️ Không thể đặt cược lúc này, vui lòng thử lại.';
  }
}

function getUsageText(gameType) {
  if (gameType === 'tx') {
    return '🎲 Cú pháp Tài Xỉu: `.tx` (mở bàn), `.tx tai <xu>`, `.tx xiu <xu>`, `.tx so <1-6> <xu>`, `.tx tong <4-17> <xu>` (hỗ trợ `5k`, `all`).';
  }
  return '🎲 Cú pháp Bầu Cua: `.bc` (mở bàn) hoặc `.bc <bau|cua|tom|ca|ga|nai> <xu>` (hỗ trợ `5k`, `all`).';
}

export function createCasinoController({
  casinoManager,
  repo,
  client = null,
  throttleMs = 1500,
  revealDelayMs = REVEAL_DURATION_MS,
  mediaRenderer = defaultAsyncCasinoMediaRenderer,
  canUsePrefixInChannel = () => true,
  now = () => Date.now()
}) {
  const editStates = new Map();
  let stopped = false;

  function getEditState(roundId) {
    let st = editStates.get(roundId);
    if (!st) {
      st = { queue: Promise.resolve(), timer: null, revealTimer: null, pendingChannel: null, closed: false };
      editStates.set(roundId, st);
    }
    return st;
  }

  function enqueueEdit(roundId, fn) {
    const st = getEditState(roundId);
    const next = st.queue
      .then(() => fn())
      .catch((err) => {
        console.error('[Casino Edit Error]', roundId, err?.message || err);
      });
    st.queue = next;
    return next;
  }

  async function publishTableView(roundId, targetChannel, messageId, view) {
    const safeView = { ...view, allowedMentions: NO_MENTIONS };
    if (messageId && targetChannel.messages?.edit) {
      try {
        await targetChannel.messages.edit(messageId, toV2UpdatePayload(safeView));
        return;
      } catch {
        // Tin nhắn cũ có thể đã bị xóa — gửi bản mới làm fallback
      }
    }
    if (typeof targetChannel.send === 'function') {
      const sent = await targetChannel.send(safeView).catch(() => null);
      if (sent?.id) {
        casinoManager.setRoundMessageId(roundId, sent.id);
      }
    }
  }

  function scheduleTableRefresh(roundId, channel) {
    const st = getEditState(roundId);
    if (st.closed) return;
    if (channel) st.pendingChannel = channel;
    if (st.timer) return;

    st.timer = setTimeout(() => {
      st.timer = null;
      if (st.closed) return;
      enqueueEdit(roundId, async () => {
        if (st.closed) return;
        const snap = casinoManager.getRoundSnapshot(roundId);
        if (!snap || snap.round.status !== 'open' || !snap.round.message_id) return;
        const ch = st.pendingChannel || (await resolveChannel(snap.round.channel_id, null));
        if (!ch?.messages?.edit) return;
        st.pendingChannel = ch;
        const view = buildCasinoTableView(snap);
        await ch.messages.edit(snap.round.message_id, toV2UpdatePayload(view));
      });
    }, throttleMs);
    st.timer.unref?.();
  }

  function flushFinalTable(roundId, channel, snapOverride = null) {
    const st = getEditState(roundId);
    st.closed = true;
    if (st.timer) {
      clearTimeout(st.timer);
      st.timer = null;
    }
    if (st.revealTimer) {
      clearTimeout(st.revealTimer);
      st.revealTimer = null;
    }
    const initialChannel = channel || st.pendingChannel;

    return enqueueEdit(roundId, async () => {
      const snap = snapOverride || casinoManager.getRoundSnapshot(roundId);
      if (!snap) return;
      const targetChannel = initialChannel || (await resolveChannel(snap.round.channel_id, null));
      if (!targetChannel) return;
      let media = null;
      if (snap.round.status === 'settled' && !snap.result?.empty && mediaRenderer) {
        media = await renderMediaSafely(mediaRenderer, 'settled', {
          gameType: snap.round.game_type,
          result: snap.result
        });
      }
      const view = buildCasinoTableView({ ...snap, media });
      await publishTableView(roundId, targetChannel, snap.round.message_id, view);
    }).finally(() => {
      editStates.delete(roundId);
    });
  }

  async function presentRevealThenSettle(roundId, channel, revealSnap) {
    const st = getEditState(roundId);
    st.closed = true;
    if (st.timer) {
      clearTimeout(st.timer);
      st.timer = null;
    }
    if (st.revealTimer) {
      clearTimeout(st.revealTimer);
      st.revealTimer = null;
    }
    if (stopped || casinoManager.getRound(roundId)?.status !== 'revealing') {
      editStates.delete(roundId);
      return;
    }
    const targetChannel = channel || st.pendingChannel;
    const revealMedia = await renderMediaSafely(mediaRenderer, 'reveal', {
      gameType: revealSnap.round.game_type,
      result: revealSnap.result
    });

    if (stopped || casinoManager.getRound(roundId)?.status !== 'revealing') {
      editStates.delete(roundId);
      return;
    }

    if (!revealMedia) {
      const settled = casinoManager.finalizeRevealRound(roundId, now());
      if (!settled.ok) {
        editStates.delete(roundId);
        return;
      }
      return flushFinalTable(roundId, targetChannel, settled);
    }

    await enqueueEdit(roundId, async () => {
      if (stopped || casinoManager.getRound(roundId)?.status !== 'revealing' || !targetChannel) return;
      const view = buildCasinoTableView({ ...revealSnap, phase: 'revealing', media: revealMedia });
      await publishTableView(roundId, targetChannel, revealSnap.round.message_id, view);
    });

    if (stopped || casinoManager.getRound(roundId)?.status !== 'revealing') {
      editStates.delete(roundId);
      return;
    }

    st.revealTimer = setTimeout(() => {
      st.revealTimer = null;
      if (stopped) return;
      enqueueEdit(roundId, async () => {
        if (stopped) return;
        const settled = casinoManager.finalizeRevealRound(roundId, now());
        if (!settled.ok || !targetChannel) return;
        const settledMedia = await renderMediaSafely(mediaRenderer, 'settled', {
          gameType: settled.round.game_type,
          result: settled.result
        });
        const view = buildCasinoTableView({ ...settled, media: settledMedia });
        await publishTableView(roundId, targetChannel, settled.round.message_id, view);
      }).finally(() => {
        editStates.delete(roundId);
      });
    }, revealDelayMs);
    st.revealTimer.unref?.();
  }

  async function resolveChannel(channelId, hint = null) {
    if (hint && hint.id === channelId) return hint;
    if (!client?.channels) return hint || null;
    const cached = client.channels.cache?.get?.(channelId);
    if (cached) return cached;
    if (typeof client.channels.fetch === 'function') {
      return client.channels.fetch(channelId).catch(() => null);
    }
    return null;
  }

  function armRoundTimer(round, channelHint = null) {
    const delayMs = Math.max(0, round.closes_at - now());
    casinoManager.scheduleRoundTimer(round.id, delayMs, async (id) => {
      const rev = casinoManager.beginRevealRound(id, now());
      if (!rev.ok) return;
      const ch = await resolveChannel(rev.round.channel_id, channelHint);
      if (rev.empty || !mediaRenderer || revealDelayMs <= 0) {
        const finalSnap = rev.status === 'revealing'
          ? casinoManager.finalizeRevealRound(id, now())
          : rev;
        await flushFinalTable(id, ch, finalSnap.ok ? finalSnap : rev);
      } else {
        await presentRevealThenSettle(id, ch, rev);
      }
    });
  }

  async function reconcileOnReady() {
    const pendingFlushes = [];
    const res = casinoManager.reconcileOpenRounds(now(), {
      onRoundResumed: (round) => armRoundTimer(round),
      onRoundRefunded: (refundRes) => {
        pendingFlushes.push(
          resolveChannel(refundRes.round.channel_id).then((ch) => flushFinalTable(refundRes.round.id, ch, refundRes))
        );
      },
      onRoundFinalized: (finRes) => {
        pendingFlushes.push(
          resolveChannel(finRes.round.channel_id).then((ch) => flushFinalTable(finRes.round.id, ch, finRes))
        );
      }
    });
    await Promise.all(pendingFlushes);
    return res;
  }

  async function sendInitialTableReply(message, round) {
    const snap = casinoManager.getRoundSnapshot(round.id);
    const payload = { ...buildCasinoTableView(snap), allowedMentions: NO_MENTIONS };
    let sent = null;
    try {
      sent = await message.reply(payload);
    } catch {
      if (typeof message.channel?.send === 'function') {
        sent = await message.channel.send(payload).catch(() => null);
      }
    }
    if (sent) {
      if (sent.id) {
        casinoManager.setRoundMessageId(round.id, sent.id);
      }
      armRoundTimer(round, message.channel);
      return true;
    }
    if ((casinoManager.getRoundSnapshot(round.id)?.bets?.length || 0) === 0) {
      casinoManager.refundRound(round.id, 'cancelled_deleted_command', now());
      return false;
    }
    armRoundTimer(round, message.channel);
    return false;
  }

  async function handlePrefixMessage(message) {
    if (!message || message.author?.bot || !message.guild) return false;
    const parsed = parseCasinoPrefix(message.content);
    if (!parsed) return false;

    const guildId = message.guildId || message.guild.id || '';
    if (parsed.mode === 'balance') {
      const allowed = canUsePrefixInChannel(message)
        && (isGameChannelAllowed(repo, 'tx', message.channelId, guildId)
          || isGameChannelAllowed(repo, 'bc', message.channelId, guildId));
      if (!allowed) return true;
      const user = repo.getOrCreateUser(message.author.id, now());
      const activeStake = casinoManager.getUserOpenStake(message.author.id, guildId);
      const username = message.member?.displayName || message.author.globalName || message.author.username;
      await message.reply({ ...buildMyCoinsView({ username, coins: user.coins, activeStake }), allowedMentions: NO_MENTIONS }).catch(() => {});
      return true;
    }

    if (!isGameChannelAllowed(repo, parsed.gameType, message.channelId, guildId) || !canUsePrefixInChannel(message)) {
      return true;
    }

    if (parsed.mode === 'soicau') {
      const history = casinoManager.getRecentTxHistory(guildId, 20);
      await message.reply({ ...buildTxSoiCauView(history), allowedMentions: NO_MENTIONS }).catch(() => {});
      return true;
    }

    if (parsed.mode === 'usage') {
      await message.reply({ content: getUsageText(parsed.gameType), allowedMentions: NO_MENTIONS }).catch(() => {});
      return true;
    }

    const stale = casinoManager.reconcileChannel?.(message.channelId, parsed.gameType, now());
    if (stale) {
      await flushFinalTable(stale.round.id, message.channel, stale);
    }

    const openRes = casinoManager.openRound({
      guildId,
      channelId: message.channelId,
      gameType: parsed.gameType,
      openedBy: message.author.id,
      nowMs: now()
    });
    if (openRes.refundedStale) {
      await flushFinalTable(openRes.refundedStale.round.id, message.channel, openRes.refundedStale);
    }

    if (parsed.mode === 'open') {
      if (!openRes.created) {
        const jumpUrl = openRes.round.message_id
          ? `https://discord.com/channels/${guildId}/${message.channelId}/${openRes.round.message_id}`
          : '';
        const gameName = parsed.gameType === 'tx' ? 'Tài Xỉu' : 'Bầu Cua';
        const statusMsg = openRes.round.status === 'revealing'
          ? `🎲 Bàn **${gameName} #${openRes.round.id}** đang khui bát — chờ vài giây để mở bàn mới nhé${jumpUrl ? `: ${jumpUrl}` : '!'}`
          : `🎲 Bàn **${gameName} #${openRes.round.id}** đang mở sẵn tại kênh này${jumpUrl ? `: ${jumpUrl}` : '!'}`;
        await message.reply({ content: statusMsg, allowedMentions: NO_MENTIONS }).catch(() => {});
        return true;
      }

      await sendInitialTableReply(message, openRes.round);
      return true;
    }

    // Quick bet (.tx tai 1000 / .bc cua all)
    const username = message.member?.displayName || message.author.globalName || message.author.username;
    const betRes = casinoManager.placeBet({
      roundId: openRes.round.id,
      userId: message.author.id,
      username,
      betKind: parsed.betKind,
      choice: parsed.choice,
      rawAmount: parsed.rawAmount,
      nowMs: now()
    });

    if (!betRes.ok) {
      if (openRes.created && (casinoManager.getRoundSnapshot(openRes.round.id)?.bets?.length || 0) === 0) {
        // Không để lại bàn rỗng vô hình nếu lệnh mở đầu đặt lỗi
        casinoManager.refundRound(openRes.round.id, 'cancelled_invalid_first_bet', now());
      }
      await message.reply({ content: formatBetError(betRes), allowedMentions: NO_MENTIONS }).catch(() => {});
      return true;
    }

    if (openRes.created) {
      await sendInitialTableReply(message, openRes.round);
      return true;
    }

    let reacted = false;
    if (typeof message.react === 'function') {
      try {
        await message.react('✅');
        reacted = true;
      } catch {
        reacted = false;
      }
    }
    if (!reacted) {
      await message.reply({
        content: `✅ **${shortName(username)}** đặt **${formatCoins(betRes.addedAmount)} xu** vào **${formatBetLabel(parsed.gameType, betRes.betKind, betRes.choice)}** (Tổng cửa: **${formatCoins(betRes.slotTotal)} xu** • Số dư: **${formatCoins(betRes.newBalance)} xu**).`,
        allowedMentions: NO_MENTIONS
      }).catch(() => {});
    }
    scheduleTableRefresh(openRes.round.id, message.channel);
    return true;
  }

  async function handleComponentInteraction(interaction) {
    const customId = interaction?.customId || '';
    if (!customId.startsWith('casino:')) return false;

    const parts = customId.split(':');
    const action = parts[1];
    const guildId = interaction.guildId || '';

    let gameType = null;
    if (action === 'open' || action === 'modal' || action === 'rules' || action === 'new') {
      gameType = parts[2];
    } else if (action === 'sc') {
      gameType = 'tx';
    } else if (action === 'my') {
      const round = casinoManager.getRound(Number(parts[2]));
      gameType = round?.game_type || null;
    }

    if (gameType && !isGameChannelAllowed(repo, gameType, interaction.channelId, guildId)) {
      await interaction.reply({
        content: '🚫 Kênh này không được phép chơi minigame này.',
        flags: MessageFlags.Ephemeral,
        allowedMentions: NO_MENTIONS
      });
      return true;
    }

    if (action === 'new') {
      const gType = parts[2];
      const stale = casinoManager.reconcileChannel?.(interaction.channelId, gType, now());
      if (stale) {
        await flushFinalTable(stale.round.id, interaction.channel, stale);
      }
      const openRes = casinoManager.openRound({
        guildId,
        channelId: interaction.channelId,
        gameType: gType,
        openedBy: interaction.user.id,
        nowMs: now()
      });
      if (!openRes.ok) {
        await interaction.reply({
          content: '⚠️ Loại trò chơi không hợp lệ.',
          flags: MessageFlags.Ephemeral,
          allowedMentions: NO_MENTIONS
        }).catch(() => {});
        return true;
      }
      if (openRes.refundedStale) {
        await flushFinalTable(openRes.refundedStale.round.id, interaction.channel, openRes.refundedStale);
      }
      if (!openRes.created) {
        const jumpUrl = openRes.round.message_id
          ? `https://discord.com/channels/${guildId}/${interaction.channelId}/${openRes.round.message_id}`
          : '';
        const gameName = gType === 'tx' ? 'Tài Xỉu' : 'Bầu Cua';
        await interaction.reply({
          content: `🎲 Bàn **${gameName} #${openRes.round.id}** đang hoạt động tại kênh này${jumpUrl ? `: ${jumpUrl}` : '!'}`,
          flags: MessageFlags.Ephemeral,
          allowedMentions: NO_MENTIONS
        });
        return true;
      }

      const snap = casinoManager.getRoundSnapshot(openRes.round.id);
      try {
        const sent = await interaction.reply({
          ...buildCasinoTableView(snap),
          allowedMentions: NO_MENTIONS,
          withResponse: true
        });
        let msgId = sent?.resource?.message?.id || '';
        if (!msgId && typeof interaction.fetchReply === 'function') {
          const fetched = await interaction.fetchReply().catch(() => null);
          msgId = fetched?.id || '';
        }
        if (!msgId && sent?.id && sent.id !== interaction.id) {
          msgId = sent.id;
        }
        if (msgId) {
          casinoManager.setRoundMessageId(openRes.round.id, msgId);
        }
        armRoundTimer(openRes.round, interaction.channel);
      } catch {
        if ((casinoManager.getRoundSnapshot(openRes.round.id)?.bets?.length || 0) === 0) {
          casinoManager.refundRound(openRes.round.id, 'cancelled_reply_failed', now());
        } else {
          armRoundTimer(openRes.round, interaction.channel);
        }
      }
      return true;
    }

    if (action === 'sc') {
      const history = casinoManager.getRecentTxHistory(guildId, 20);
      const view = buildTxSoiCauView(history);
      if (parts[2] === 'open' || typeof interaction.update !== 'function') {
        await interaction.reply({
          ...view,
          flags: (view.flags || 0) | MessageFlags.Ephemeral,
          allowedMentions: NO_MENTIONS
        });
      } else {
        await interaction.update(toV2UpdatePayload({ ...view, allowedMentions: NO_MENTIONS }));
      }
      return true;
    }

    if (action === 'rules') {
      await interaction.reply({ ...buildCasinoRulesView(parts[2]), allowedMentions: NO_MENTIONS });
      return true;
    }

    if (action === 'my') {
      const roundId = Number(parts[2]);
      const round = casinoManager.getRound(roundId);
      if (!round) {
        await interaction.reply({ content: '⏱️ Bàn chơi này không còn tồn tại.', flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
        return true;
      }
      const user = repo.getOrCreateUser(interaction.user.id, now());
      const userBets = casinoManager.getUserRoundBets(roundId, interaction.user.id);
      await interaction.reply({
        ...buildMyBetsView({ round, userBets, balance: user.coins, maxBet: MAX_BET_PER_ROUND }),
        allowedMentions: NO_MENTIONS
      });
      return true;
    }

    if (action === 'open') {
      const [, , gType, kind, choice, roundIdStr] = parts;
      const roundId = Number(roundIdStr);
      const round = casinoManager.getRound(roundId);
      if (!round || round.status !== 'open' || now() >= round.closes_at) {
        await interaction.reply({ content: '⏱️ Phiên cược này đã chốt sổ rồi!', flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
        return true;
      }
      await interaction.showModal(
        buildBetModal({ gameType: gType, kind, choice, roundId, userId: interaction.user.id })
      );
      return true;
    }

    if (action === 'modal') {
      const [, , gType, kind, presetChoice, roundIdStr] = parts;
      const roundId = Number(roundIdStr);
      const rawAmount = interaction.fields.getTextInputValue('amount');
      const rawChoice = (kind === 'num' || kind === 'sum')
        ? interaction.fields.getTextInputValue('choice')
        : presetChoice;
      const username = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

      const res = casinoManager.placeBet({
        roundId,
        userId: interaction.user.id,
        username,
        betKind: kind,
        choice: rawChoice,
        rawAmount,
        nowMs: now()
      });

      if (!res.ok) {
        await interaction.reply({ content: formatBetError(res), flags: MessageFlags.Ephemeral, allowedMentions: NO_MENTIONS });
        return true;
      }

      await interaction.reply({
        content: `✅ Đã đặt **${formatCoins(res.addedAmount)} xu** vào **${formatBetLabel(gType, res.betKind, res.choice)}** (Tổng cửa này: **${formatCoins(res.slotTotal)} xu** • Số dư: **${formatCoins(res.newBalance)} xu**).`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: NO_MENTIONS
      });
      scheduleTableRefresh(roundId, interaction.channel);
      return true;
    }

    return false;
  }

  function stop() {
    stopped = true;
    casinoManager.stopAllTimers();
    for (const st of editStates.values()) {
      if (st.timer) {
        clearTimeout(st.timer);
        st.timer = null;
      }
      if (st.revealTimer) {
        clearTimeout(st.revealTimer);
        st.revealTimer = null;
      }
    }
    editStates.clear();
    if (mediaRenderer && mediaRenderer !== defaultAsyncCasinoMediaRenderer) {
      mediaRenderer.terminate?.().catch(() => {});
    }
  }

  return {
    armRoundTimer,
    reconcileOnReady,
    handlePrefixMessage,
    handleComponentInteraction,
    scheduleTableRefresh,
    flushFinalTable,
    stop
  };
}
