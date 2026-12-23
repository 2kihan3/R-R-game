import { COLORS, font } from './theme.ts';
import { text } from './text.ts';

type Ctx = CanvasRenderingContext2D;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

export function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export interface HitItem {
  id: string;
  r: Rect;
  /** 给读屏和键盘用的说明，和界面上的文字一致。 */
  label: string;
  /** 点了只会得到原因说明的按钮（经费不够、已满级）。仍然可点。 */
  disabled: boolean;
}

/**
 * 每帧重登记的可点击区域，点击时按逻辑坐标反查。
 * minSize 由渲染器按当前缩放换算，保证命中区不小于 44 CSS 像素。
 */
export class HitRegions {
  readonly items: HitItem[] = [];
  minSize = 0;

  reset(): void {
    this.items.length = 0;
  }

  add(id: string, r: Rect, label = '', disabled = false): void {
    const min = this.minSize;
    if (min > 0 && (r.w < min || r.h < min)) {
      const w = Math.max(r.w, min);
      const h = Math.max(r.h, min);
      r = rect(r.x - (w - r.w) / 2, r.y - (h - r.h) / 2, w, h);
    }
    this.items.push({ id, r, label, disabled });
  }

  find(x: number, y: number): string | null {
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (contains(this.items[i].r, x, y)) return this.items[i].id;
    }
    return null;
  }
}

export function panel(ctx: Ctx, r: Rect, fill: string, border?: string, borderWidth = 2): void {
  ctx.fillStyle = fill;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = borderWidth;
    ctx.strokeRect(r.x + borderWidth / 2, r.y + borderWidth / 2, r.w - borderWidth, r.h - borderWidth);
  }
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonOpts {
  variant: ButtonVariant;
  pressed?: boolean;
  size?: number;
  icon?: (ctx: Ctx, cx: number, cy: number, color: string) => void;
  /** 只有图标时传 label 为空串。 */
  label?: string;
  /** 暂时不可用的样子：文字变暗。仍然登记命中区，点了给原因。 */
  dim?: boolean;
}

/** 按下时整块反色（zine 式 flood），不改变布局边界。 */
export function button(ctx: Ctx, r: Rect, opts: ButtonOpts): void {
  const pressed = opts.pressed ?? false;
  const dim = opts.dim ?? false;
  const label = opts.label ?? '';
  const size = opts.size ?? 18;
  let fill: string | null = null;
  let border: string | null = null;
  let fg: string = COLORS.fg;

  if (opts.variant === 'primary') {
    fill = pressed ? COLORS.white : COLORS.accent;
    fg = COLORS.onAccent;
  } else if (opts.variant === 'danger') {
    fill = pressed ? COLORS.danger : COLORS.dangerDeep;
    fg = COLORS.white;
  } else if (opts.variant === 'secondary') {
    if (pressed) {
      fill = COLORS.accent;
      fg = COLORS.onAccent;
    } else {
      border = COLORS.fg;
    }
  } else if (pressed) {
    fill = COLORS.panelRaised;
  }

  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  }

  const cy = r.y + r.h / 2;
  if (label === '') {
    opts.icon?.(ctx, r.x + r.w / 2, cy, fg);
    return;
  }
  ctx.font = font(size, 900);
  const tw = ctx.measureText(label).width;
  const iconW = opts.icon ? size + 8 : 0;
  const startX = r.x + (r.w - tw - iconW) / 2;
  if (opts.icon) opts.icon(ctx, startX + size / 2, cy, fg);
  text(ctx, label, startX + iconW, cy + 1, { size, weight: 900, color: dim ? COLORS.dimFg : fg, baseline: 'middle' });
}

export function bar(ctx: Ctx, r: Rect, ratio: number, fill: string, track = COLORS.panelRaised): void {
  ctx.fillStyle = track;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const w = Math.max(0, Math.min(1, ratio)) * r.w;
  if (w > 0) {
    ctx.fillStyle = fill;
    ctx.fillRect(r.x, r.y, w, r.h);
  }
}

/** 小号大写标签，zine 风格。 */
export function label(ctx: Ctx, str: string, x: number, y: number, color: string = COLORS.mutedFg, size = 11): void {
  text(ctx, str, x, y, { size, weight: 700, color });
}

export interface ChipOpts {
  size?: number;
  /** 实心：fill 作底、深色字；描边：color 作边和字。 */
  fill?: string;
  color?: string;
  border?: string;
  h?: number;
  padX?: number;
  weight?: number;
}

/** 标签块的宽度：文字宽加左右留白。 */
export function chipWidth(ctx: Ctx, str: string, opts: ChipOpts = {}): number {
  ctx.font = font(opts.size ?? 11, opts.weight ?? 800);
  return Math.ceil(ctx.measureText(str).width) + (opts.padX ?? 6) * 2;
}

/**
 * 画一个标签块，返回宽度。不传 fill 时为描边样式。
 */
export function chip(ctx: Ctx, str: string, x: number, y: number, opts: ChipOpts = {}): number {
  const size = opts.size ?? 11;
  const h = opts.h ?? 20;
  const w = chipWidth(ctx, str, opts);
  if (opts.fill) {
    ctx.fillStyle = opts.fill;
    ctx.fillRect(x, y, w, h);
    text(ctx, str, x + w / 2, y + h / 2 + 1, { size, weight: opts.weight ?? 800, color: opts.color ?? COLORS.onAccent, align: 'center' });
  } else {
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    }
    text(ctx, str, x + w / 2, y + h / 2 + 1, { size, weight: opts.weight ?? 800, color: opts.color ?? COLORS.fg, align: 'center' });
  }
  return w;
}

/** 键盘焦点框：白色虚线，画在命中区外侧。 */
export function focusRing(ctx: Ctx, r: Rect): void {
  ctx.strokeStyle = COLORS.white;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 3]);
  ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
  ctx.setLineDash([]);
}
