/**
 * 战斗叠层：选卡、暂停与退出确认、波次横幅、结算。
 * 以及不依赖具体页面的系统层：存档故障页、旧档提示条、轻提示。
 */
import { CARDS } from '../game/cards.ts';
import { CHARACTERS, SEAT_NAMES, stageById } from '../game/content.ts';
import { LOGICAL_H as H, LOGICAL_W as W, REWARD_RULES } from '../game/config.ts';
import { nextStageId } from '../game/battle.ts';
import { COLORS, SEAT_COLORS } from './theme.ts';
import { text, paragraph, measure } from './text.ts';
import { button, label, panel, rect, type HitRegions } from './ui.ts';
import { iconHome, iconRestart, iconSpeaker, scrim } from './icons.ts';
import type { CardOwner, RunState, SettlementReceipt } from '../game/types.ts';
import type { BlockReason } from '../shell/store.ts';

type Ctx = CanvasRenderingContext2D;

export interface Banner {
  title: string;
  sub: string;
  t: number;
  life: number;
}

export interface Toast {
  text: string;
  /** 已显示秒数。 */
  t: number;
  life: number;
}

/** 卡牌归属条的颜色和说明：席位卡写「席位 · 当前角色」，配合卡写「配合」。 */
export function ownerColor(owner: CardOwner): string {
  return owner === 'synergy' ? COLORS.white : SEAT_COLORS[owner];
}

export function ownerName(owner: CardOwner, run: RunState): string {
  if (owner === 'synergy') return '配合';
  return `${SEAT_NAMES[owner]} · ${CHARACTERS[run.config.musicians[owner].characterId].name}`;
}

// ---- 选卡 ----

const CARD_RECTS = [rect(16, 160, 328, 128), rect(16, 300, 328, 128), rect(16, 440, 328, 128)];

function drawCard(ctx: Ctx, run: RunState, card: keyof typeof CARDS, r: ReturnType<typeof rect>, pressed: boolean, hits: HitRegions, id: string): void {
  const def = CARDS[card];
  const fill = pressed ? COLORS.accent : COLORS.panel;
  const fg = pressed ? COLORS.onAccent : COLORS.fg;
  const soft = pressed ? COLORS.onAccent : COLORS.mutedFg;
  panel(ctx, r, fill, pressed ? COLORS.accent : COLORS.border);
  ctx.fillStyle = pressed ? COLORS.onAccent : ownerColor(def.owner);
  ctx.fillRect(r.x, r.y, 4, r.h);
  text(ctx, ownerName(def.owner, run), r.x + 16, r.y + 18, { size: 12, weight: 700, color: soft });
  text(ctx, def.name, r.x + 16, r.y + 44, { size: 21, weight: 900, color: fg });
  paragraph(ctx, def.text, r.x + 16, r.y + 66, r.w - 32, { size: 13.5, color: soft, lineHeight: 19, maxLines: 3 });
  hits.add(id, r, `选牌：${def.name}，${ownerName(def.owner, run)}`);
}

export function drawCardSelect(ctx: Ctx, run: RunState, pressed: string | null, hits: HitRegions): void {
  scrim(ctx, W, H, 0.8);
  label(ctx, `第 ${run.wave} 波清空`, 24, 36, COLORS.accent);
  text(ctx, '选一张，整局生效', 24, 60, { size: 22, weight: 900 });

  const next = run.config.waves[run.wave] ?? run.config.waves[run.config.waves.length - 1];
  text(ctx, `下一波：第 ${next.index} 波「${next.name}」`, 24, 98, { size: 14, weight: 800 });
  paragraph(ctx, next.preview, 24, 118, 312, { size: 14, color: COLORS.mutedFg, lineHeight: 20, maxLines: 2 });

  (run.hand ?? []).forEach((cardId, i) => {
    const r = CARD_RECTS[i];
    if (r) drawCard(ctx, run, cardId, r, pressed === `card:${i}`, hits, `card:${i}`);
  });
}

// ---- 暂停 ----

export function drawPause(ctx: Ctx, run: RunState, muted: boolean, exitConfirm: boolean, pressed: string | null, hits: HitRegions): void {
  scrim(ctx, W, H, 0.72);
  panel(ctx, rect(48, 176, 264, 300), COLORS.panel, COLORS.fg);
  text(ctx, exitConfirm ? '退出演出？' : '暂停', W / 2, exitConfirm ? 214 : 230, { size: 26, weight: 900, align: 'center' });
  if (exitConfirm) {
    paragraph(ctx, '本局不计奖励，直接回首页。已经拿到的经费和阵容不受影响。', 76, 240, 208, {
      size: 13,
      color: COLORS.mutedFg,
      lineHeight: 19,
      maxLines: 3,
    });
  } else {
    text(ctx, run.pauseReason === 'background' ? '刚切出去过，回来接着演。' : '战斗时钟已停。', W / 2, 260, {
      size: 13,
      color: COLORS.mutedFg,
      align: 'center',
    });
  }

  const y = exitConfirm ? 300 : 286;
  if (exitConfirm) {
    button(ctx, rect(72, y, 216, 50), { variant: 'danger', pressed: pressed === 'exitConfirm', label: '确认退出，不要奖励', size: 16 });
    hits.add('exitConfirm', rect(72, y, 216, 50), '确认退出，本局不计奖励');
    button(ctx, rect(72, y + 60, 216, 46), { variant: 'secondary', pressed: pressed === 'exitCancel', label: '继续演出', size: 16 });
    hits.add('exitCancel', rect(72, y + 60, 216, 46), '继续演出');
  } else {
    button(ctx, rect(72, y, 216, 50), { variant: 'primary', pressed: pressed === 'resume', label: '继续演出', size: 18 });
    hits.add('resume', rect(72, y, 216, 50), '继续演出');
    button(ctx, rect(72, y + 60, 216, 44), { variant: 'secondary', pressed: pressed === 'exit', label: '退出演出', size: 15 });
    hits.add('exit', rect(72, y + 60, 216, 44), '退出演出');
  }

  const sy = exitConfirm ? 420 : 404;
  text(ctx, muted ? '音效 关' : '音效 开', 96, sy + 22, { size: 13, weight: 700, color: COLORS.mutedFg });
  button(ctx, rect(236, sy, 44, 44), {
    variant: 'ghost',
    pressed: pressed === 'sound',
    label: '',
    icon: (c, cx, cy, col) => iconSpeaker(c, cx, cy, 22, col, muted),
  });
  hits.add('sound', rect(236, sy, 44, 44), muted ? '音效关，点击打开' : '音效开，点击关闭');
  text(ctx, `seed ${run.seed}`, W / 2, sy + 62, { size: 11, color: COLORS.dimFg, align: 'center' });
}

// ---- 结算 ----

export interface ResultInfo {
  run: RunState;
  receipt: SettlementReceipt | null;
  /** 结算没写进存档时的原因，界面给出重试。 */
  settleError: string | null;
  /** 结算后的余额，用来在奖励下方显示。 */
  coins: number | null;
  tickets: number | null;
}

const fmtTime = (secs: number): string => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

export function drawResult(ctx: Ctx, info: ResultInfo, pressed: string | null, hits: HitRegions): void {
  const { run, receipt } = info;
  const won = run.phase === 'won';
  const stage = stageById(run.config.stageId);
  scrim(ctx, W, H, 0.86);
  const title = !receipt ? (won ? '舞台守住了' : '演出中断') : receipt.firstClear ? '首通成功' : won ? '舞台守住了' : '演出中断';
  text(ctx, title, W / 2, 64, { size: 32, weight: 900, align: 'center', color: won ? COLORS.accent : COLORS.danger });
  text(ctx, won ? `第 ${stage.index} 关 · ${stage.name}，六波全清。` : `第 ${stage.index} 关 · ${stage.name}，舞台在第 ${run.wave} 波倒了。`, W / 2, 104, {
    size: 14,
    color: COLORS.mutedFg,
    align: 'center',
  });

  const secs = Math.floor(run.runTime);
  const stats: [string, string][] = [
    ['到达波次', `${won ? run.config.waves.length : run.wave}/${run.config.waves.length}`],
    ['用时', fmtTime(secs)],
    ['击杀', `${run.stats.kills}`],
    ['舞台承伤', `${Math.round(run.stats.stageDamageTaken)}`],
  ];
  stats.forEach(([k, v], i) => {
    const x = 40 + (i % 2) * 150;
    const y = 134 + Math.floor(i / 2) * 48;
    label(ctx, k, x, y);
    text(ctx, v, x, y + 22, { size: 21, weight: 900 });
  });

  // 奖励区：三种奖励分别命名，结算没写进去时这里换成原因和重试。
  label(ctx, '奖励', 24, 246, COLORS.accent);
  if (info.settleError) {
    panel(ctx, rect(24, 258, 312, 96), COLORS.panel, COLORS.danger);
    paragraph(ctx, `奖励还没记进存档：${info.settleError}`, 40, 272, 280, { size: 13, color: COLORS.danger, lineHeight: 18, maxLines: 2 });
    button(ctx, rect(40, 300, 280, 40), { variant: 'primary', pressed: pressed === 'settleRetry', label: '重试保存', size: 15 });
    hits.add('settleRetry', rect(40, 300, 280, 40), '重试保存奖励');
  } else if (receipt) {
    const lines = rewardLines(receipt);
    const h = 20 + lines.length * 24 + 10;
    panel(ctx, rect(24, 258, 312, h), COLORS.panel, COLORS.border);
    lines.forEach(([k, v], i) => {
      const y = 258 + 20 + i * 24;
      label(ctx, k, 40, y + 8, COLORS.mutedFg);
      text(ctx, v, 300, y + 8, { size: 15, weight: 900, color: COLORS.accent, align: 'right' });
    });
    if (info.coins !== null && info.tickets !== null) {
      text(ctx, `现在有 ${info.coins} 经费 · ${info.tickets} 张券`, W / 2, 258 + h + 16, { size: 12, color: COLORS.mutedFg, align: 'center' });
    }
  } else {
    text(ctx, '正在结算…', 24, 274, { size: 14, color: COLORS.mutedFg });
  }

  const chosenTop = 508 - 12 - run.chosen.length * 22 - 16;
  label(ctx, '本局强化', 24, chosenTop, COLORS.accent);
  run.chosen.forEach((c, i) => {
    const def = CARDS[c.card];
    const y = chosenTop + 16 + i * 22;
    ctx.fillStyle = ownerColor(def.owner);
    ctx.fillRect(24, y, 4, 16);
    text(ctx, `W${c.wave}`, 36, y + 8, { size: 11, weight: 700, color: COLORS.dimFg });
    text(ctx, def.name, 66, y + 8, { size: 13, weight: 700 });
    text(ctx, ownerName(def.owner, run), 200, y + 8, { size: 12, color: COLORS.mutedFg });
  });

  const next = receipt && won ? nextStageId(receipt.stageId) : null;
  const primary: [string, string] = !receipt
    ? ['home', '回首页']
    : next
      ? ['next', `下一关 · ${stageById(next).name}`]
      : won
        ? ['home', '回首页']
        : ['retry', '再来一次'];
  button(ctx, rect(24, 508, 312, 52), {
    variant: 'primary',
    pressed: pressed === primary[0],
    label: primary[1],
    size: 18,
    icon: (c, cx, cy, col) => (primary[0] === 'retry' ? iconRestart(c, cx, cy, 18, col) : primary[0] === 'home' ? iconHome(c, cx, cy, 18, col) : undefined),
  });
  hits.add(primary[0], rect(24, 508, 312, 52), primary[1]);
  button(ctx, rect(24, 568, 152, 40), { variant: 'secondary', pressed: pressed === 'resultLineup', size: 14, label: '回阵容' });
  hits.add('resultLineup', rect(24, 568, 152, 40), '回阵容');
  button(ctx, rect(184, 568, 152, 40), { variant: 'secondary', pressed: pressed === 'resultGacha', size: 14, label: '去抽卡' });
  hits.add('resultGacha', rect(184, 568, 152, 40), '去抽卡');
  text(ctx, `seed ${run.seed}`, W / 2, 622, { size: 11, color: COLORS.dimFg, align: 'center' });
}

/** 三种奖励分别命名：首通、通关、完成波次。 */
function rewardLines(receipt: SettlementReceipt): [string, string][] {
  if (receipt.outcome === 'won' && receipt.firstClear) {
    const next = nextStageId(receipt.stageId);
    return [
      ['首通奖励', `${receipt.coins} 经费 + ${receipt.tickets} 张券`],
      ['解锁', next ? `第 ${stageById(next).index} 关 · ${stageById(next).name}` : '已是最后一关'],
    ];
  }
  if (receipt.outcome === 'won') return [['通关奖励', `${receipt.coins} 经费`]];
  return [['完成波次奖励', `${receipt.wavesCleared} 波 × ${REWARD_RULES.failCoinsPerWave} = ${receipt.coins} 经费`]];
}

// ---- 波次横幅 ----

export function drawBanner(ctx: Ctx, b: Banner): void {
  const k = b.t / b.life;
  const alpha = k < 0.12 ? k / 0.12 : k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
  ctx.globalAlpha = alpha;
  panel(ctx, rect(72, 150, 216, 62), COLORS.bg, COLORS.accent);
  text(ctx, b.title, W / 2, 172, { size: 21, weight: 900, align: 'center' });
  text(ctx, b.sub, W / 2, 198, { size: 13, weight: 700, color: COLORS.accent, align: 'center' });
  ctx.globalAlpha = 1;
}

// ---- 系统层 ----

/** 存档读不出来时的整页说明。原存档不会被改动，玩家自己选重开或先玩一局。 */
export function drawBlocked(ctx: Ctx, reason: BlockReason, detail: string, resetArmed: boolean, pressed: string | null, hits: HitRegions): void {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  label(ctx, 'LIVEHOUSE · 存档', 24, 96, COLORS.accent);
  const title = reason === 'corrupt' ? '存档读不出来' : reason === 'unsupported' ? '存档来自更新的版本' : '存档暂时读不到';
  text(ctx, title, 24, 126, { size: 28, weight: 900, baseline: 'top' });
  paragraph(ctx, detail, 24, 172, 312, { size: 13, color: COLORS.mutedFg, lineHeight: 20, maxLines: 3 });
  const notes: Record<BlockReason, string> = {
    corrupt: '原来的存档会一直留着，直到你确认清除。也可以先不存档玩一局。',
    unsupported: '更新游戏后存档可以继续用。现在的版本不会改动它。',
    unavailable: '可能是浏览器隐私模式或禁用了站点数据。可以稍后再试，或者先不存档玩一局。',
  };
  paragraph(ctx, notes[reason], 24, 244, 312, { size: 13, color: COLORS.fg, lineHeight: 20, maxLines: 3 });

  let y = 340;
  if (reason === 'corrupt') {
    button(ctx, rect(24, y, 312, 52), {
      variant: resetArmed ? 'danger' : 'primary',
      pressed: pressed === 'reset',
      label: resetArmed ? '再点一次，清除旧存档' : '重新开始（清除旧存档）',
      size: 17,
    });
    hits.add('reset', rect(24, y, 312, 52), resetArmed ? '确认清除旧存档并重新开始' : '重新开始，需要点两次确认');
    y += 62;
  } else if (reason === 'unavailable') {
    button(ctx, rect(24, y, 312, 52), { variant: 'primary', pressed: pressed === 'retryLoad', label: '再试一次', size: 17 });
    hits.add('retryLoad', rect(24, y, 312, 52), '再试一次读取存档');
    y += 62;
  }
  button(ctx, rect(24, y, 312, 48), { variant: 'secondary', pressed: pressed === 'session', label: '先玩一局（不存档）', size: 15 });
  hits.add('session', rect(24, y, 312, 48), '不读不写存档，先玩一局');
}

/** 别的标签页写过存档：横条提示并阻止继续提交，直到重载。 */
export function drawStale(ctx: Ctx, y: number, pressed: string | null, hits: HitRegions): void {
  ctx.fillStyle = COLORS.dangerDeep;
  ctx.fillRect(0, y, W, 34);
  text(ctx, '其他标签页更新了存档，已暂停保存', 12, y + 17, { size: 12, weight: 800, color: COLORS.white });
  button(ctx, rect(280, y + 4, 68, 26), { variant: 'ghost', pressed: pressed === 'reload', label: '重载档案', size: 12 });
  hits.add('reload', rect(280, y + 4, 68, 26), '重载档案，读取其他标签页保存的进度');
}

/** 轻提示：一句话，自动消失。 */
export function drawToast(ctx: Ctx, toast: Toast, y: number): void {
  const remain = toast.life - toast.t;
  ctx.globalAlpha = remain < 0.4 ? Math.max(0, remain / 0.4) : Math.min(1, toast.t / 0.1);
  const w = measure(ctx, toast.text, 13, 800) + 32;
  const r = rect(W / 2 - w / 2, y, w, 36);
  panel(ctx, r, COLORS.panelRaised, COLORS.fg);
  text(ctx, toast.text, W / 2, y + 18, { size: 13, weight: 800, align: 'center' });
  ctx.globalAlpha = 1;
}
