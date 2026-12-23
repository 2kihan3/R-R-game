/**
 * 大厅公共框架：顶栏（返回 / 标题 / 钱包 / 音效）、底部导航、羁绊标签。
 * 以及首页和选择关卡。
 */
import { SEAT_IDS } from '../game/config.ts';
import { CHARACTERS, STAGES, STYLES, STYLE_IDS } from '../game/content.ts';
import { currentStage, isStageUnlocked } from '../game/profile.ts';
import { COLORS, FONT_STACK, NAV_H, NAV_Y, STYLE_COLORS, TOP_BAR_H } from './theme.ts';
import { text, paragraph, measure } from './text.ts';
import { button, chip, chipWidth as uiChipWidth, label, panel, rect, type HitRegions, type Rect } from './ui.ts';
import { iconBack, iconChevron, iconCoin, iconSpeaker, iconTicket, iconLock } from './icons.ts';
import { drawMusician } from './sprites.ts';
import { NAV_TABS, type NavTab } from '../shell/views.ts';
import type { PlayerProfile } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

export interface PageInput {
  profile: PlayerProfile;
  pressed: string | null;
  hits: HitRegions;
}

// ---- 顶栏 ----

export interface TopBarOpts {
  back: boolean;
  title: string;
  muted: boolean;
  wallet: boolean;
}

export function drawTopBar(ctx: Ctx, p: PageInput, o: TopBarOpts): void {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, 360, TOP_BAR_H);
  ctx.fillStyle = COLORS.border;
  ctx.fillRect(0, TOP_BAR_H - 1, 360, 1);

  let titleX = 20;
  if (o.back) {
    const r = rect(8, 6, 40, 40);
    button(ctx, r, { variant: 'ghost', pressed: p.pressed === 'back', label: '' , icon: (c, cx, cy, col) => iconBack(c, cx, cy, 18, col) });
    p.hits.add('back', r, '返回');
    titleX = 54;
  }

  // 钱包从右往左排：音效、招募券、经费。标题让出钱包的宽度。
  let right = 354;
  const soundR = rect(right - 36, 8, 36, 36);
  right -= 36 + 6;
  if (o.wallet) {
    const ticketW = walletBlock(ctx, p.profile.tickets, COLORS.accent, true);
    right -= ticketW;
    walletBlock(ctx, p.profile.tickets, COLORS.accent, true, right, 26);
    right -= 12;
    const coinW = walletBlock(ctx, p.profile.coins, COLORS.accent, false);
    right -= coinW;
    walletBlock(ctx, p.profile.coins, COLORS.accent, false, right, 26);
    right -= 10;
  }
  text(ctx, fit(ctx, o.title, right - 10 - titleX, 20, 900), titleX, 26, { size: 20, weight: 900 });

  button(ctx, soundR, {
    variant: 'ghost',
    pressed: p.pressed === 'sound',
    label: '',
    icon: (c, cx, cy, col) => iconSpeaker(c, cx, cy, 20, col, o.muted),
  });
  p.hits.add('sound', soundR, o.muted ? '音效关，点击打开' : '音效开，点击关闭');
}

/** 图标加数字的一小块。不传 x 只量宽度。返回宽度。 */
function walletBlock(ctx: Ctx, value: number, color: string, ticket: boolean, x?: number, y = 26): number {
  const str = String(value);
  const w = 16 + 4 + measure(ctx, str, 14, 800);
  if (x === undefined) return w;
  if (ticket) iconTicket(ctx, x + 7, y, 14, color);
  else iconCoin(ctx, x + 7, y, 14, color);
  text(ctx, str, x + 20, y + 1, { size: 14, weight: 800 });
  return w;
}

// ---- 底部导航 ----

export function drawNav(ctx: Ctx, active: NavTab | null, p: PageInput): void {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, NAV_Y, 360, NAV_H);
  ctx.fillStyle = COLORS.border;
  ctx.fillRect(0, NAV_Y, 360, 1);
  NAV_TABS.forEach((tab, i) => {
    const r = rect(i * 90, NAV_Y + 1, 90, NAV_H - 1);
    const on = tab.id === active;
    if (on) {
      ctx.fillStyle = COLORS.accent;
      ctx.fillRect(r.x, r.y, r.w, 3);
    }
    if (p.pressed === `nav:${tab.id}`) {
      ctx.fillStyle = COLORS.panelRaised;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    text(ctx, tab.label, r.x + r.w / 2, r.y + r.h / 2 + 1, { size: 15, weight: 900, color: on ? COLORS.accent : COLORS.mutedFg, align: 'center' });
    p.hits.add(`nav:${tab.id}`, r, tab.label === '首页' ? '首页' : `${tab.label}页`);
  });
}

// ---- 羁绊标签 ----

/** 五种曲风各一块：已激活实心，差一人描边，没人则变暗。 */
export function drawBondChips(ctx: Ctx, profile: PlayerProfile, y: number, p?: PageInput): void {
  const x0 = 12;
  const w = 64;
  STYLE_IDS.forEach((style, i) => {
    const count = SEAT_IDS.filter((seat) => CHARACTERS[profile.lineup[seat]].style === style).length;
    const active = count >= STYLES[style].threshold;
    const x = x0 + i * (w + 4);
    const r = rect(x, y, w, 32);
    const color = STYLE_COLORS[style];
    if (active) {
      panel(ctx, r, color);
    } else {
      ctx.strokeStyle = count > 0 ? color : COLORS.border;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, 32 - 1.5);
    }
    const fg = active ? COLORS.onAccent : count > 0 ? color : COLORS.dimFg;
    text(ctx, STYLES[style].name, x + w / 2, y + 11, { size: 11, weight: 900, color: fg, align: 'center' });
    text(ctx, active ? '已激活' : `${count}/${STYLES[style].threshold}`, x + w / 2, y + 23, { size: 10, weight: 700, color: fg, align: 'center' });
    if (p) p.hits.add(`style:${style}`, r, `${STYLES[style].name}羁绊，${active ? '已激活' : `上阵 ${count} 人`}`);
  });
}

// ---- 首页 ----

export function drawHome(ctx: Ctx, p: PageInput): void {
  const { profile } = p;
  const stage = currentStage(profile);
  const cleared = profile.cleared.includes(stage.id);

  label(ctx, `巡演 · 已通关 ${profile.cleared.length}/${STAGES.length}`, 20, 76, COLORS.accent, 12);

  // 当前关卡卡：名称、定位、怪物预告和奖励。
  const card = rect(16, 88, 328, 196);
  panel(ctx, card, COLORS.panel, COLORS.border);
  label(ctx, `第 ${stage.index} 关`, 32, 108, COLORS.mutedFg, 12);
  const status = cleared ? '已通关' : '新关卡';
  const sw = uiChipWidth(ctx, status);
  chip(ctx, status, 336 - sw, 98, { fill: cleared ? COLORS.buff : COLORS.accent, size: 11, h: 20 });
  text(ctx, stage.name, 32, 136, { size: 26, weight: 900 });
  paragraph(ctx, stage.tagline, 32, 156, 296, { size: 12.5, color: COLORS.mutedFg, lineHeight: 17, maxLines: 2 });
  ctx.fillStyle = COLORS.border;
  ctx.fillRect(32, 200, 296, 1);
  label(ctx, '怪物预告', 32, 216, COLORS.dimFg);
  paragraph(ctx, stage.preview, 32, 226, 296, { size: 12.5, lineHeight: 16, maxLines: 2 });
  const reward = cleared
    ? `通关奖励 ${stage.rewards.repeatCoins} 经费`
    : `首通奖励 ${stage.rewards.firstClearCoins} 经费 + ${stage.rewards.firstClearTickets} 张券`;
  text(ctx, reward, 32, 270, { size: 13, weight: 800, color: COLORS.accent });

  // 当前阵容。
  label(ctx, '当前阵容', 20, 302, COLORS.mutedFg, 12);
  text(ctx, '同曲风上阵两人激活羁绊', 340, 302, { size: 11, color: COLORS.dimFg, align: 'right' });
  drawLineupStrip(ctx, profile, rect(16, 312, 328, 74));
  drawBondChips(ctx, profile, 400, p);

  const primary = rect(24, 446, 312, 52);
  button(ctx, primary, { variant: 'primary', pressed: p.pressed === 'start', label: `开始闯关 · ${stage.name}`, size: 18 });
  p.hits.add('start', primary, `开始闯关，第 ${stage.index} 关 ${stage.name}`);
  const secondary = rect(24, 506, 312, 44);
  button(ctx, secondary, { variant: 'secondary', pressed: p.pressed === 'stages', label: '选择关卡', size: 15 });
  p.hits.add('stages', secondary, '选择关卡');
}

/** 五名上阵乐手横排：形象、名字、等级。 */
export function drawLineupStrip(ctx: Ctx, profile: PlayerProfile, r: Rect): void {
  panel(ctx, r, COLORS.panel);
  SEAT_IDS.forEach((seat, i) => {
    const id = profile.lineup[seat];
    const x = r.x + (r.w / SEAT_IDS.length) * (i + 0.5);
    drawMusician(ctx, id, x, r.y + 6, 1);
    text(ctx, CHARACTERS[id].name, x, r.y + 48, { size: 11, weight: 700, align: 'center' });
    text(ctx, `Lv.${profile.roster[id] ?? 1}`, x, r.y + 62, { size: 10, weight: 700, color: COLORS.dimFg, align: 'center' });
  });
}

// ---- 选择关卡 ----

export function drawStages(ctx: Ctx, p: PageInput): void {
  STAGES.forEach((stage, i) => {
    const y = 62 + i * 128;
    const r = rect(16, y, 328, 120);
    const unlocked = isStageUnlocked(p.profile, stage.id);
    const cleared = p.profile.cleared.includes(stage.id);
    const selected = p.profile.lastStage === stage.id && unlocked;
    panel(ctx, r, COLORS.panel, selected ? COLORS.accent : COLORS.border, selected ? 3 : 2);

    const main = unlocked ? COLORS.fg : COLORS.dimFg;
    const soft = unlocked ? COLORS.mutedFg : '#52525B';
    text(ctx, String(stage.index), 36, y + 44, { size: 40, weight: 900, color: unlocked ? COLORS.accent : COLORS.dimFg });
    label(ctx, `第 ${stage.index} 关`, 36, y + 76, soft, 11);
    text(ctx, stage.name, 88, y + 26, { size: 20, weight: 900, color: main });
    paragraph(ctx, stage.tagline, 88, y + 42, 236, { size: 12, color: soft, lineHeight: 16, maxLines: 2 });
    text(ctx, cleared ? `通关奖励 ${stage.rewards.repeatCoins} 经费` : `首通 ${stage.rewards.firstClearCoins} 经费 + ${stage.rewards.firstClearTickets} 券`, 88, y + 104, {
      size: 12,
      weight: 800,
      color: unlocked ? COLORS.accent : soft,
    });

    let status: string;
    let fill: string | undefined;
    let border: string | undefined;
    let color: string | undefined;
    if (cleared) {
      status = '已通关';
      fill = COLORS.buff;
    } else if (unlocked) {
      status = '可挑战';
      fill = COLORS.accent;
    } else {
      status = '未解锁';
      border = COLORS.border;
      color = COLORS.dimFg;
    }
    const sw = uiChipWidth(ctx, status);
    chip(ctx, status, 336 - sw, y + 98, { fill, border, color, size: 11, h: 20 });
    if (!unlocked) iconLock(ctx, 336 - sw - 22, y + 108, 14, COLORS.dimFg);
    if (unlocked) iconChevron(ctx, 326, y + 24, 12, COLORS.mutedFg);
    p.hits.add(`stage:${stage.id}`, r, unlocked ? `第 ${stage.index} 关 ${stage.name}，${status}` : `第 ${stage.index} 关 ${stage.name}，未解锁`);
  });
}

/** 标题放不下时截断加省略号，避免压到钱包。 */
function fit(ctx: Ctx, str: string, maxW: number, size: number, weight: number): string {
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  if (ctx.measureText(str).width <= maxW) return str;
  let out = str;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxW) out = str.slice(0, out.length - 1);
  return `${out}…`;
}
