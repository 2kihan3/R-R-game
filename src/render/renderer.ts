/**
 * 渲染调度：把 360 × 640 的逻辑画布等比缩放并居中到安全区内，留白用背景色填。
 * 按视图分发到战斗画面或大厅页面；点击坐标按视口偏移和缩放逆映射回逻辑坐标，命中区按 CSS 像素兜底到 44。
 */
import { LOGICAL_H, LOGICAL_W } from '../game/config.ts';
import { SEAT_NAMES } from '../game/content.ts';
import { backView, tabOf, type View } from '../shell/views.ts';
import type { ProfileState } from '../shell/store.ts';
import { COLORS, font, HUD_H } from './theme.ts';
import { HitRegions, focusRing } from './ui.ts';
import { drawBattle } from './battlefield.ts';
import { type Banner, type Toast, drawBlocked, drawCardSelect, drawPause, drawResult, drawStale, drawToast, drawBanner } from './screens.ts';
import { setSpriteContext } from './sprites.ts';
import { drawHome, drawNav, drawStages, drawTopBar } from './lobby.ts';
import { drawCharacterPage, drawLineupPage, drawSeatPage } from './roster.ts';
import { drawGachaPage, drawRecruitPage } from './gacha.ts';
import { drawCodexPage, drawStylePage } from './codex.ts';
import type { Effects } from './effects.ts';
import { MIN_TOUCH_PX } from '../platform/types.ts';
import type { PlatformCanvas, Viewport } from '../platform/types.ts';
import type { RunState, SettlementReceipt } from '../game/types.ts';

export interface BattleUi {
  /** 开局时登记进档案的对局编号，结算和中止都认它。 */
  runId: string;
  run: RunState;
  effects: Effects;
  receipt: SettlementReceipt | null;
  /** 结算没写进存档时的原因文案。 */
  settleError: string | null;
  exitConfirm: boolean;
}

export interface Frame {
  view: View;
  store: ProfileState;
  stale: boolean;
  /** 清除旧存档的按钮已点过一次，正等第二次确认。 */
  resetArmed: boolean;
  battle: BattleUi | null;
  muted: boolean;
  pressed: string | null;
  /** 键盘焦点所在的命中区 id。 */
  focused: string | null;
  banner: Banner | null;
  toast: Toast | null;
  nowMs: number;
}

function titleOf(v: View): string {
  switch (v.name) {
    case 'home':
      return '巡演';
    case 'stages':
      return '选择关卡';
    case 'lineup':
      return '阵容';
    case 'seat':
      return SEAT_NAMES[v.seat];
    case 'character':
      return '乐手详情';
    case 'gacha':
      return '招募';
    case 'recruit':
      return '招募结果';
    case 'codex':
      return '图鉴';
    case 'style':
      return '曲风';
    case 'battle':
      return '';
  }
}

export class Renderer {
  readonly hits = new HitRegions();
  private readonly canvas: PlatformCanvas;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly offscreen: (() => PlatformCanvas | null) | null;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private viewW = 1;
  private viewH = 1;

  constructor(canvas: PlatformCanvas, offscreen?: () => PlatformCanvas | null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.offscreen = offscreen ?? null;
  }

  resize(v: Viewport): void {
    this.viewW = v.width;
    this.viewH = v.height;
    this.dpr = v.pixelRatio;
    const availW = Math.max(1, v.width - v.insets.left - v.insets.right);
    const availH = Math.max(1, v.height - v.insets.top - v.insets.bottom);
    this.scale = Math.min(availW / LOGICAL_W, availH / LOGICAL_H);
    this.ox = v.insets.left + (availW - LOGICAL_W * this.scale) / 2;
    this.oy = v.insets.top + (availH - LOGICAL_H * this.scale) / 2;
    // 44 CSS 像素换算成逻辑单位，窄屏上自动放大命中区。
    this.hits.minSize = MIN_TOUCH_PX / this.scale;
    // 精灵按设备分辨率重新烘焙。
    setSpriteContext(this.offscreen, this.dpr * this.scale);
  }

  toLogical(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.ox) / this.scale, y: (y - this.oy) / this.scale };
  }

  layout(): { scale: number; ox: number; oy: number } {
    return { scale: this.scale, ox: this.ox, oy: this.oy };
  }

  draw(f: Frame): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.clip();

    this.hits.reset();
    const hits = this.hits;
    const pressed = f.pressed;

    if (f.store.kind !== 'ready') {
      const reason = f.store.kind === 'blocked' ? f.store.reason : 'unavailable';
      const detail = f.store.kind === 'blocked' ? f.store.detail : '存档还没读完。';
      drawBlocked(ctx, reason, detail, f.resetArmed, pressed, hits);
    } else if (f.view.name === 'battle' && f.battle) {
      this.drawBattleScene(ctx, f, f.battle);
    } else {
      this.drawLobby(ctx, f);
    }

    const focus = f.focused ? hits.items.find((h) => h.id === f.focused) : undefined;
    if (focus) focusRing(ctx, focus.r);

    ctx.restore();
    this.drawMargins(ctx);
  }

  private drawBattleScene(ctx: CanvasRenderingContext2D, f: Frame, b: BattleUi): void {
    const hits = this.hits;
    const pressed = f.pressed;
    // 舞台受击时整块战场小幅抖动，HUD 和叠层不动。
    const shakeX = (Math.sin(f.nowMs * 0.09) * b.effects.shake * 2) | 0;
    ctx.save();
    ctx.translate(shakeX, 0);
    drawBattle(ctx, b.run, b.effects, pressed, hits, f.nowMs);
    ctx.restore();

    const phase = b.run.phase;
    if (f.banner && (phase === 'battle' || phase === 'paused')) drawBanner(ctx, f.banner);
    if (phase === 'card') drawCardSelect(ctx, b.run, pressed, hits);
    else if (phase === 'paused') drawPause(ctx, b.run, f.muted, b.exitConfirm, pressed, hits);
    else if (phase === 'won' || phase === 'lost') {
      const profile = f.store.kind === 'ready' ? f.store.profile : null;
      drawResult(ctx, { run: b.run, receipt: b.receipt, settleError: b.settleError, coins: profile?.coins ?? null, tickets: profile?.tickets ?? null }, pressed, hits);
    }
    if (f.stale) drawStale(ctx, HUD_H + 4, pressed, hits);
    if (f.toast) drawToast(ctx, f.toast, phase === 'card' || phase === 'paused' ? 124 : 440);
  }

  private drawLobby(ctx: CanvasRenderingContext2D, f: Frame): void {
    const s = f.store;
    if (s.kind !== 'ready') return;
    const v = f.view;
    const p = { profile: s.profile, pressed: f.pressed, hits: this.hits };
    drawTopBar(ctx, p, { back: backView(v) !== null, title: titleOf(v), muted: f.muted, wallet: true });

    switch (v.name) {
      case 'home':
        drawHome(ctx, p);
        break;
      case 'stages':
        drawStages(ctx, p);
        break;
      case 'lineup':
        drawLineupPage(ctx, p);
        break;
      case 'seat':
        drawSeatPage(ctx, p, v.seat);
        break;
      case 'character':
        drawCharacterPage(ctx, p, v.id);
        break;
      case 'gacha':
        drawGachaPage(ctx, p);
        break;
      case 'recruit':
        drawRecruitPage(ctx, p, v.id);
        break;
      case 'codex':
        drawCodexPage(ctx, p, v.tab);
        break;
      case 'style':
        drawStylePage(ctx, p, v.id);
        break;
      case 'battle':
        break;
    }

    drawNav(ctx, tabOf(v), p);
    // 旧档提示盖在内容区底部：这一带的按钮本来也会被拒绝提交。
    if (f.stale) drawStale(ctx, 584 - 34, f.pressed, this.hits);
    if (f.toast) drawToast(ctx, f.toast, 528);
  }

  /** 横屏时两侧留白很宽，提示竖屏更合适。画在逻辑画布之外，用 CSS 像素。 */
  private drawMargins(ctx: CanvasRenderingContext2D): void {
    const fieldW = LOGICAL_W * this.scale;
    if (this.viewW <= this.viewH || this.viewW - fieldW < 240) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.font = font(13, 700);
    ctx.fillStyle = COLORS.dimFg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const margin = (this.viewW - fieldW) / 2;
    const y = this.viewH / 2;
    ctx.save();
    ctx.translate(margin / 2, y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('竖屏玩更顺手', 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(this.viewW - margin / 2, y);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('竖屏玩更顺手', 0, 0);
    ctx.restore();
  }
}
