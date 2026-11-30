import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} from 'discord.js';
import { card, sep, subtext, text, v2Payload } from './v2.js';
import { formatCoins, THEME } from './theme.js';
import {
  BC_FACE_MAP,
  BC_FACES,
  formatBetLabel,
  MAX_BET_PER_ROUND,
  MIN_BET,
  TX_JACKPOT_CAP,
  TX_JACKPOT_SCALE_POT,
  TX_JACKPOT_WIN_CAP_MULT,
  TX_MAIN_MULTIPLIER,
  TX_SUM_MULTIPLIERS
} from '../game/casino.js';

export function shortName(name) {
  const s = String(name || 'Người chơi')
    .replace(/<[^>]*>/g, '')
    .replace(/@/g, '@\u200b')
    .replace(/[\r\n*_`~|>]/g, ' ')
    .trim();
  return s.length > 20 ? `${s.slice(0, 19)}...` : (s || 'Người chơi');
}

function summarizeTxBets(bets) {
  let taiTotal = 0;
  let taiCount = 0;
  let xiuTotal = 0;
  let xiuCount = 0;
  const sideMap = new Map();

  for (const b of bets) {
    if (b.bet_kind === 'main') {
      if (b.choice === 'tai') {
        taiTotal += b.amount;
        taiCount += 1;
      } else {
        xiuTotal += b.amount;
        xiuCount += 1;
      }
    } else {
      const key = `${b.bet_kind}:${b.choice}`;
      const prev = sideMap.get(key) || { betKind: b.bet_kind, choice: b.choice, total: 0, count: 0 };
      prev.total += b.amount;
      prev.count += 1;
      sideMap.set(key, prev);
    }
  }

  const lines = [
    `🔴 **Tài (11–18):** ${formatCoins(taiTotal)} xu (${taiCount})  |  🔵 **Xỉu (3–10):** ${formatCoins(xiuTotal)} xu (${xiuCount})`
  ];
  if (sideMap.size > 0) {
    const sideParts = [...sideMap.values()]
      .slice(0, 8)
      .map((s) => `${s.betKind === 'num' ? `Số ${s.choice}` : `Tổng ${s.choice}`}: ${formatCoins(s.total)} (${s.count})`);
    const more = sideMap.size > 8 ? ` (+${sideMap.size - 8})` : '';
    lines.push(`🎯 **Cược phụ:** ${sideParts.join(' • ')}${more}`);
  } else {
    lines.push('🎯 **Cược phụ:** Chưa có cược Số / Tổng');
  }
  return lines.join('\n');
}

function summarizeBcBets(bets) {
  const byFace = Object.fromEntries(BC_FACES.map((f) => [f.id, { total: 0, count: 0 }]));
  for (const b of bets) {
    if (byFace[b.choice]) {
      byFace[b.choice].total += b.amount;
      byFace[b.choice].count += 1;
    }
  }
  const row1 = BC_FACES.slice(0, 3)
    .map((f) => `${f.emoji} **${f.name}:** ${formatCoins(byFace[f.id].total)} (${byFace[f.id].count})`)
    .join('  |  ');
  const row2 = BC_FACES.slice(3, 6)
    .map((f) => `${f.emoji} **${f.name}:** ${formatCoins(byFace[f.id].total)} (${byFace[f.id].count})`)
    .join('  |  ');
  return `${row1}\n${row2}`;
}

function formatRecentBets(gameType, bets) {
  if (!bets || bets.length === 0) {
    return 'Chưa có người chơi nào xuống xu. Hãy là người đầu tiên!';
  }
  const recent = [...bets].slice(-8).reverse();
  const items = recent.map((b) => {
    const label = gameType === 'bc'
      ? (BC_FACE_MAP[b.choice]?.emoji || b.choice)
      : (b.bet_kind === 'main' ? (b.choice === 'tai' ? 'Tài' : 'Xỉu') : `${b.bet_kind === 'num' ? 'Số' : 'Tổng'} ${b.choice}`);
    return `${shortName(b.username)} (${label} ${formatCoins(b.amount)})`;
  });
  const suffix = bets.length > 8 ? ` ... (+${bets.length - 8} vé)` : '';
  return `Gần nhất: ${items.join(' • ')}${suffix}`;
}

function formatCompactSlot(gameType, b) {
  if (gameType === 'bc') {
    const face = BC_FACE_MAP[b.choice];
    return `${face ? face.emoji : b.choice} ${formatCoins(b.amount)}`;
  }
  const label = b.bet_kind === 'main'
    ? (b.choice === 'tai' ? 'Tài' : 'Xỉu')
    : (b.bet_kind === 'num' ? `Số ${b.choice}` : `Tổng ${b.choice}`);
  return `${label} ${formatCoins(b.amount)}`;
}

function summarizeParticipants(gameType, bets) {
  const byUser = new Map();
  for (const b of bets) {
    const ret = (b.payout || 0) + (b.jackpot_payout || 0);
    const prev = byUser.get(b.user_id) || {
      username: b.username || b.user_id,
      staked: 0,
      payout: 0,
      jackpotPayout: 0,
      totalReturn: 0,
      slots: []
    };
    prev.staked += b.amount || 0;
    prev.payout += b.payout || 0;
    prev.jackpotPayout += b.jackpot_payout || 0;
    prev.totalReturn += ret;
    prev.slots.push(formatCompactSlot(gameType, b));
    byUser.set(b.user_id, prev);
  }
  const rows = [...byUser.values()].map((u) => ({
    ...u,
    won: u.totalReturn > 0,
    net: u.totalReturn - u.staked
  }));
  rows.sort((a, b) => {
    if (a.won !== b.won) return a.won ? -1 : 1;
    if (a.won) return b.net - a.net || b.totalReturn - a.totalReturn;
    return b.staked - a.staked;
  });
  return rows;
}

function buildOpenActionRows(round) {
  const rId = round.id;
  const utilRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`casino:my:${rId}:global`)
      .setLabel('Vé của tôi')
      .setEmoji('📋')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`casino:rules:${round.game_type}:global`)
      .setLabel('Luật & Tỷ lệ')
      .setEmoji('📜')
      .setStyle(ButtonStyle.Secondary)
  );

  if (round.game_type === 'tx') {
    const mainRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`casino:open:tx:main:tai:${rId}:global`)
        .setLabel('Tài')
        .setEmoji('🔴')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`casino:open:tx:main:xiu:${rId}:global`)
        .setLabel('Xỉu')
        .setEmoji('🔵')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`casino:open:tx:num:pick:${rId}:global`)
        .setLabel('Cược Số 1-6')
        .setEmoji('🎯')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`casino:open:tx:sum:pick:${rId}:global`)
        .setLabel('Cược Tổng 4-17')
        .setEmoji('🔢')
        .setStyle(ButtonStyle.Success)
    );
    return [mainRow, utilRow];
  }

  const row1 = new ActionRowBuilder().addComponents(
    ...BC_FACES.slice(0, 3).map((f) =>
      new ButtonBuilder()
        .setCustomId(`casino:open:bc:face:${f.id}:${rId}:global`)
        .setLabel(f.name)
        .setEmoji(f.emoji)
        .setStyle(ButtonStyle.Primary)
    )
  );
  const row2 = new ActionRowBuilder().addComponents(
    ...BC_FACES.slice(3, 6).map((f) =>
      new ButtonBuilder()
        .setCustomId(`casino:open:bc:face:${f.id}:${rId}:global`)
        .setLabel(f.name)
        .setEmoji(f.emoji)
        .setStyle(ButtonStyle.Primary)
    )
  );
  return [row1, row2, utilRow];
}

function buildSettledActionRow(round) {
  const btns = [
    new ButtonBuilder()
      .setCustomId(`casino:new:${round.game_type}:global`)
      .setLabel('Mở bàn mới')
      .setEmoji('🎲')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`casino:my:${round.id}:global`)
      .setLabel('Vé của tôi')
      .setEmoji('📋')
      .setStyle(ButtonStyle.Secondary)
  ];
  if (round.game_type === 'tx') {
    btns.push(
      new ButtonBuilder()
        .setCustomId('casino:sc:open:global')
        .setLabel('Soi cầu')
        .setEmoji('📊')
        .setStyle(ButtonStyle.Secondary)
    );
  }
  return new ActionRowBuilder().addComponents(...btns);
}

function buildMediaAttachment(media) {
  if (!media?.buffer || !media?.name) {
    return { gallery: null, files: [] };
  }
  const gallery = new MediaGalleryBuilder().addItems(
    new MediaGalleryItemBuilder().setURL(`attachment://${media.name}`)
  );
  const files = [new AttachmentBuilder(media.buffer, { name: media.name })];
  return { gallery, files };
}

export function buildCasinoTableView({ round, bets = [], jackpotPool = 0, result = null, phase = null, media = null }) {
  const isTx = round.game_type === 'tx';
  const title = isTx ? `🎲 BÀN TÀI XỈU #${round.id}` : `🎲 BÀN BẦU CUA #${round.id}`;
  const closeUnix = Math.floor((round.closes_at || Date.now()) / 1000);
  const { gallery, files } = buildMediaAttachment(media);

  if (phase === 'revealing') {
    const items = [
      text(`## ${title} — ĐANG KHUI BÁT...`),
      text('⏳ Đã chốt sổ đặt cược! Đang lắc đĩa và nặn từng góc xem kết quả...'),
      gallery,
      sep(),
      text(isTx ? summarizeTxBets(bets) : summarizeBcBets(bets)),
      subtext(`Tổng cược bàn: ${formatCoins(round.total_pot)} xu • ${bets.length} vé`)
    ];
    return v2Payload({ components: [card(THEME.chest, items)], files });
  }

  if (round.status === 'refunded') {
    const isEmpty = Boolean(result?.empty || result?.reason === 'no_bets');
    const isAdminCancelled = result?.reason === 'admin_cancelled';
    const refundTitle = isEmpty
      ? '⏳ Hết giờ — không có người đặt cược, bàn đã đóng.'
      : isAdminCancelled
        ? '⚠️ Bàn đã bị quản trị viên hủy — đã hoàn 100% xu cược cho người chơi.'
        : '🔄 Bàn quá giờ khi bot khởi động lại — đã hoàn 100% xu cược cho người chơi.';
    const items = [
      text(`## ${title} (ĐÃ ĐÓNG)`),
      text(refundTitle),
      sep(),
      text(isTx ? summarizeTxBets(bets) : summarizeBcBets(bets)),
      subtext(`Tổng quỹ bàn: ${formatCoins(round.total_pot)} xu • ${bets.length} vé`)
    ];
    return v2Payload({ components: [card(THEME.muted, items)] });
  }

  if (round.status === 'settled') {
    const participants = summarizeParticipants(round.game_type, bets);
    const winCount = participants.filter((p) => p.won).length;
    const loseCount = participants.length - winCount;
    const hasBurst = isTx && (round.jackpot_burst || result?.jackpotBurst || 0) > 0;
    const accent = hasBurst ? THEME.goldenHour : THEME.emerald;

    let resultBanner = '';
    if (isTx) {
      const dice = result?.dice || [1, 1, 1];
      const sum = result?.sum ?? (dice[0] + dice[1] + dice[2]);
      const sideLabel = (result?.side || (sum >= 11 ? 'tai' : 'xiu')) === 'tai' ? '🔴 **TÀI**' : '🔵 **XỈU**';
      const parityLabel = sum % 2 === 0 ? 'CHẴN' : 'LẺ';
      const tripleTag = result?.isTriple ? ' • 💥 **BỘ BA!**' : '';
      const jackpotLine = hasBurst
        ? `🏆 **NỔ HŨ BỘ BA!** +**${formatCoins(result.jackpotBurst)} xu** (Hũ còn: **${formatCoins(jackpotPool)} xu**)`
        : `💰 **Hũ Tài Xỉu:** **${formatCoins(jackpotPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu** (+${formatCoins(result?.jackpotAdded || round.jackpot_added || 0)})`;
      resultBanner = [
        `▸ **Kết quả:** \`${dice.join(' + ')} = ${sum}\``,
        `▸ **Chung cuộc:** ${sideLabel} — **${parityLabel}**${tripleTag}`,
        jackpotLine
      ].join('\n');
    } else {
      const rawFaces = result?.faces || [];
      const counts = new Map();
      for (const id of rawFaces) counts.set(id, (counts.get(id) || 0) + 1);
      const maxHit = Math.max(0, ...counts.values());
      const bcTag = maxHit === 3 ? ' • 💥 **TAM LINH x3!**' : (maxHit === 2 ? ' • ✨ **CÓ ĐÔI**' : '');
      const faces = rawFaces.map((id) => {
        const f = BC_FACE_MAP[id];
        return f ? `${f.emoji} **${f.name}**` : id;
      });
      resultBanner = [
        `▸ **Kết quả 3 hột:** ${faces.join('  •  ')}${bcTag}`,
        `💰 **Tổng cược bàn:** **${formatCoins(round.total_pot)} xu** • ${bets.length} vé`
      ].join('\n');
    }

    let boardBlock = 'Không có người chơi nào tham gia phiên này.';
    if (participants.length > 0) {
      const shown = participants.slice(0, 12).map((p) => {
        const slotText = p.slots.slice(0, 3).join(', ') + (p.slots.length > 3 ? ` (+${p.slots.length - 3})` : '');
        if (p.won) {
          const netTag = p.net >= 0 ? `lãi +${formatCoins(p.net)}` : `lỗ ${formatCoins(p.net)}`;
          const jpTag = p.jackpotPayout > 0 ? ` • 🏆 +${formatCoins(p.jackpotPayout)} Hũ` : '';
          return `✅ **${shortName(p.username)}** | ${slotText} → **+${formatCoins(p.totalReturn)} xu** (${netTag})${jpTag}`;
        }
        return `❌ **${shortName(p.username)}** | ${slotText} → **Trượt** (-${formatCoins(p.staked)} xu)`;
      });
      if (participants.length > 12) {
        shown.push(`• ...và **${participants.length - 12}** người chơi khác`);
      }
      boardBlock = shown.join('\n');
    }

    const resultTitle = isTx ? `🎲 KẾT QUẢ TÀI XỈU #${round.id}` : `🎲 KẾT QUẢ BẦU CUA #${round.id}`;
    const items = [
      text(`## ${resultTitle}`),
      gallery,
      text(resultBanner),
      sep(),
      text(isTx ? summarizeTxBets(bets) : summarizeBcBets(bets)),
      sep(),
      text(`**📋 BẢNG KẾT QUẢ (${winCount} ăn • ${loseCount} trượt):**\n${boardBlock}`),
      subtext(`Tổng cược bàn: ${formatCoins(round.total_pot)} xu • ${bets.length} vé`),
      buildSettledActionRow(round)
    ];
    return v2Payload({ components: [card(accent, items)], files });
  }

  // Open table
  const headerMeta = isTx
    ? `💰 Quỹ Hũ: **${formatCoins(jackpotPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu**  •  ⏱️ Chốt sổ: <t:${closeUnix}:R>`
    : `💰 Tổng cược bàn: **${formatCoins(round.total_pot)} xu**  •  ⏱️ Chốt sổ: <t:${closeUnix}:R>`;

  const items = [
    text(`## ${title}`),
    text(headerMeta),
    sep(),
    text(isTx ? summarizeTxBets(bets) : summarizeBcBets(bets)),
    subtext(formatRecentBets(round.game_type, bets)),
    sep(),
    ...buildOpenActionRows(round)
  ];
  return v2Payload({ components: [card(isTx ? THEME.gold : THEME.ocean, items)] });
}

export function buildTxSoiCauView({ rounds = [], jackpotPool = 0 } = {}) {
  const refreshRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('casino:sc:refresh:global')
      .setLabel('Làm mới cầu')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('casino:new:tx:global')
      .setLabel('Mở bàn Tài Xỉu')
      .setEmoji('🎲')
      .setStyle(ButtonStyle.Primary)
  );

  if (!rounds || rounds.length === 0) {
    const items = [
      text('## 📊 SOI CẦU TÀI XỈU — 20 PHIÊN GẦN NHẤT'),
      text('Chưa có phiên Tài Xỉu nào chốt sổ trong server này. Dùng `.tx` để mở bàn đầu tiên!'),
      sep(),
      subtext(`💰 Hũ Tài Xỉu hiện tại: ${formatCoins(jackpotPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu`),
      refreshRow
    ];
    return v2Payload({ components: [card(THEME.muted, items)] });
  }

  const chron = [...rounds].reverse(); // Oldest -> Newest for bead road
  const roadIcons = chron.map((r) => (r.isTriple ? '🟡' : (r.side === 'tai' ? '🔴' : '🔵'))).join(' ');

  let taiCount = 0;
  let xiuCount = 0;
  let tripleCount = 0;
  let evenCount = 0;
  let totalSum = 0;
  for (const r of rounds) {
    if (r.side === 'tai') taiCount += 1;
    else xiuCount += 1;
    if (r.isTriple) tripleCount += 1;
    if (r.sum % 2 === 0) evenCount += 1;
    totalSum += r.sum;
  }
  const oddCount = rounds.length - evenCount;
  const taiPct = Math.round((taiCount / rounds.length) * 100);
  const xiuPct = 100 - taiPct;
  const avgSum = (totalSum / rounds.length).toFixed(1);

  const latestSide = rounds[0].side;
  let streak = 0;
  for (const r of rounds) {
    if (r.side === latestSide) streak += 1;
    else break;
  }
  const latestSideText = latestSide === 'tai' ? 'TÀI' : 'XỈU';
  let trendLine = `▸ **Xu hướng:** Đang đảo cầu (về **${latestSideText}**)`;
  if (streak >= 2) {
    trendLine = `▸ **Xu hướng:** 🔥 Đang bệt **${streak} ${latestSideText}** liên tiếp`;
  } else if (rounds.length >= 3 && rounds[0].side !== rounds[1].side && rounds[1].side !== rounds[2].side) {
    trendLine = `▸ **Xu hướng:** ⚡ Đang đi cầu **1-1** (mới nhất: **${latestSideText}**)`;
  }

  const summaryBlock = [
    `**Chuỗi ${rounds.length} cầu (Cũ → Mới):**`,
    roadIcons,
    '',
    `▸ 🔴 **Tài:** ${taiCount} (${taiPct}%)  •  🔵 **Xỉu:** ${xiuCount} (${xiuPct}%)  •  🟡 **Bộ Ba:** ${tripleCount}`,
    `▸ **Chẵn / Lẻ:** ${evenCount} / ${oddCount}  •  **Tổng TB:** ${avgSum}`,
    trendLine
  ].join('\n');

  const detailLines = rounds.map((r, idx) => {
    const icon = r.isTriple ? '🟡' : (r.side === 'tai' ? '🔴' : '🔵');
    const sideName = r.side === 'tai' ? 'Tài' : 'Xỉu';
    const parity = r.sum % 2 === 0 ? 'Chẵn' : 'Lẻ';
    const tripleNote = r.isTriple ? ' 💥BỘ BA' : '';
    const latestTag = idx === 0 ? ' *(mới)*' : '';
    return `\`#${r.id}\` ${icon} **${sideName} ${String(r.sum).padStart(2, ' ')}** \`[${r.dice.join('-')}]\` ${parity}${tripleNote}${latestTag}`;
  });

  const items = [
    text(`## 📊 SOI CẦU TÀI XỈU (${rounds.length} PHIÊN GẦN NHẤT)`),
    text(summaryBlock),
    sep(),
    text(`**Chi tiết (Mới → Cũ):**\n${detailLines.join('\n')}`),
    sep(),
    subtext(`💰 Hũ Tài Xỉu hiện tại: ${formatCoins(jackpotPool)} / ${formatCoins(TX_JACKPOT_CAP)} xu • 🟡 = Bộ Ba`),
    refreshRow
  ];
  return v2Payload({ components: [card(THEME.gold, items)] });
}

export function buildMyCoinsView({ username = 'Người chơi', coins = 0, activeStake = 0 } = {}) {
  const lines = [
    `▸ **Khả dụng:** **${formatCoins(coins)} xu**`
  ];
  if (activeStake > 0) {
    lines.push(`▸ **Đang cược trên bàn mở:** **${formatCoins(activeStake)} xu**`);
    lines.push(`▸ **Tổng xu hiện có:** **${formatCoins(coins + activeStake)} xu**`);
  }

  const items = [
    text(`## 💰 SỐ DƯ XU — ${shortName(username)}`),
    text(lines.join('\n')),
    sep(),
    subtext('Lệnh nhanh: `.tx <tai|xiu> <xu>` • `.bc <linhvat> <xu>` • `.sc` (soi cầu 20 phiên)')
  ];
  return v2Payload({ components: [card(THEME.teal, items)] });
}

export function buildMyBetsView({ round, userBets = [], balance = 0, maxBet = MAX_BET_PER_ROUND }) {
  const totalStaked = userBets.reduce((sum, b) => sum + b.amount, 0);
  const remainCap = Math.max(0, maxBet - totalStaked);

  let lines;
  let footer;
  if (round.status === 'settled') {
    const totalReturn = userBets.reduce((sum, b) => sum + (b.payout || 0) + (b.jackpot_payout || 0), 0);
    const net = totalReturn - totalStaked;
    lines = userBets.length === 0
      ? ['Bạn không tham gia đặt vé ở phiên này.']
      : userBets.map((b) => {
          const ret = (b.payout || 0) + (b.jackpot_payout || 0);
          const jpTag = (b.jackpot_payout || 0) > 0 ? ` (Hũ +${formatCoins(b.jackpot_payout)})` : '';
          const outcome = ret > 0 ? `✅ **+${formatCoins(ret)} xu**${jpTag}` : '❌ Trượt';
          return `• ${formatBetLabel(round.game_type, b.bet_kind, b.choice)}: **${formatCoins(b.amount)} xu** → ${outcome}`;
        });
    const netLabel = net >= 0 ? `+${formatCoins(net)}` : formatCoins(net);
    footer = `Kết quả: Cược ${formatCoins(totalStaked)} xu • Trả thưởng: **+${formatCoins(totalReturn)} xu** (Ròng: ${netLabel} xu)\nSố dư hiện tại: ${formatCoins(balance)} xu`;
  } else if (round.status === 'refunded') {
    lines = userBets.length === 0
      ? ['Bạn không tham gia đặt vé ở phiên này.']
      : userBets.map((b) => `• ${formatBetLabel(round.game_type, b.bet_kind, b.choice)}: **${formatCoins(b.amount)} xu** (Đã hoàn)`);
    footer = `Phiên đã đóng & hoàn 100% xu cược • Số dư hiện tại: ${formatCoins(balance)} xu`;
  } else if (round.status === 'revealing') {
    lines = userBets.length === 0
      ? ['Bạn chưa đặt vé nào trong phiên này.']
      : userBets.map((b) => `• ${formatBetLabel(round.game_type, b.bet_kind, b.choice)}: **${formatCoins(b.amount)} xu**`);
    footer = `⏳ Đang khui bát — kết quả sẽ cập nhật sau vài giây • Tổng cược: ${formatCoins(totalStaked)} xu`;
  } else {
    lines = userBets.length === 0
      ? ['Bạn chưa đặt vé nào trong phiên này.']
      : userBets.map((b) => `• ${formatBetLabel(round.game_type, b.bet_kind, b.choice)}: **${formatCoins(b.amount)} xu**`);
    footer = `Đã đặt: ${formatCoins(totalStaked)} / ${formatCoins(maxBet)} xu • Còn đặt được: ${formatCoins(remainCap)} xu\nSố dư hiện tại: ${formatCoins(balance)} xu`;
  }

  const items = [
    text(`## 📋 Vé của bạn — Bàn #${round.id}`),
    text(lines.join('\n')),
    sep(),
    subtext(footer)
  ];
  return v2Payload({ components: [card(THEME.teal, items)], ephemeral: true });
}

export function buildCasinoRulesView(gameType) {
  if (gameType === 'tx') {
    const sumRates = Object.entries(TX_SUM_MULTIPLIERS)
      .map(([k, v]) => `${k}:x${v}`)
      .join(' • ');
    const items = [
      text('## 📜 Luật & Tỷ lệ Tài Xỉu (`.tx`)'),
      text(
        `• **Cửa chính:** Xỉu \`3–10\`, Tài \`11–18\` — thắng nhận **x${TX_MAIN_MULTIPLIER}** (cấm đặt 2 đầu, không hủy cược sau khi đặt).\n` +
        '• **Cược Số (`1–6`):** Trúng 1/2/3 mặt trả **x2 / x3 / x4** (tối đa 2 cửa phụ/phiên).\n' +
        `• **Cược Tổng (\`4–17\`):** ${sumRates}.\n` +
        `• **Nổ Hũ Bộ Ba:** Trích **5%** tổng cược vào Hũ (tối đa ${formatCoins(TX_JACKPOT_CAP)} xu). Ra 3 mặt giống nhau nổ **50%–85%** Hũ theo quy mô bàn (chuẩn ${formatCoins(TX_JACKPOT_SCALE_POT)} xu), tối đa **x${TX_JACKPOT_WIN_CAP_MULT}** tiền cược thắng/người.\n` +
        `• **Hạn mức:** ${formatCoins(MIN_BET)} – ${formatCoins(MAX_BET_PER_ROUND)} xu/người/phiên. Lệnh nhanh: \`.tx tai 1000\`, \`.tx xiu all\`, \`.tx so 6 500\`, \`.tx tong 11 500\`.`
      )
    ];
    return v2Payload({ components: [card(THEME.gold, items)], ephemeral: true });
  }

  const items = [
    text('## 📜 Luật & Tỷ lệ Bầu Cua (`.bc`)'),
    text(
      '• **6 linh vật:** 🍐 Bầu • 🦀 Cua • 🦐 Tôm • 🐟 Cá • 🐓 Gà • 🦌 Nai.\n' +
      '• **Trả thưởng:** Trúng 1 / 2 / 3 mặt trả **x2 / x3 / x4** tiền cược.\n' +
      '• **Giới hạn:** Tối đa **3 cửa**/người/phiên, không hủy cược sau khi đặt.\n' +
      `• **Hạn mức:** ${formatCoins(MIN_BET)} – ${formatCoins(MAX_BET_PER_ROUND)} xu/người/phiên. Lệnh nhanh: \`.bc cua 1000\`, \`.bc bau all\`.`
    )
  ];
  return v2Payload({ components: [card(THEME.ocean, items)], ephemeral: true });
}

export function buildBetModal({ gameType, kind, choice = '', roundId, userId }) {
  const safeChoice = choice || 'pick';
  const modal = new ModalBuilder()
    .setCustomId(`casino:modal:${gameType}:${kind}:${safeChoice}:${roundId}:${userId}`);

  if (gameType === 'tx' && kind === 'num') {
    modal.setTitle('Đặt Cược Số Tài Xỉu (1–6)');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('choice')
          .setLabel('Chọn số từ 1 đến 6')
          .setPlaceholder('Ví dụ: 6')
          .setStyle(TextInputStyle.Short)
          .setMinLength(1)
          .setMaxLength(1)
          .setRequired(true)
      )
    );
  } else if (gameType === 'tx' && kind === 'sum') {
    modal.setTitle('Đặt Cược Tổng Tài Xỉu (4–17)');
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('choice')
          .setLabel('Chọn tổng điểm từ 4 đến 17')
          .setPlaceholder('Ví dụ: 11')
          .setStyle(TextInputStyle.Short)
          .setMinLength(1)
          .setMaxLength(2)
          .setRequired(true)
      )
    );
  } else if (gameType === 'tx') {
    const label = choice === 'tai' ? 'TÀI (11–18)' : 'XỈU (3–10)';
    modal.setTitle(`Đặt Cược ${label}`);
  } else {
    const face = BC_FACE_MAP[choice];
    modal.setTitle(`Đặt Cược ${face ? face.name.toUpperCase() : 'BẦU CUA'}`);
  }

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('amount')
        .setLabel('Số xu cược (100 - 50,000 hoặc all)')
        .setPlaceholder('Ví dụ: 1000, 5k, all')
        .setStyle(TextInputStyle.Short)
        .setMinLength(1)
        .setMaxLength(16)
        .setRequired(true)
    )
  );
  return modal;
}
