/**
 * 全部用路径画的图标，不依赖字体或图片，三端一致。
 * 约定：cx / cy 为中心，s 为图标边长（逻辑单位）。
 */
type Ctx = CanvasRenderingContext2D;

/** 硬币中间那道线的颜色，取背景色让它像镂空。 */
const COLORS_ICON_BG = '#09090B';

export function iconPause(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  const w = s * 0.3;
  ctx.fillStyle = color;
  ctx.fillRect(cx - s / 2, cy - s / 2, w, s);
  ctx.fillRect(cx + s / 2 - w, cy - s / 2, w, s);
}

export function iconPlay(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy - s / 2);
  ctx.lineTo(cx + s / 2, cy);
  ctx.lineTo(cx - s * 0.3, cy + s / 2);
  ctx.closePath();
  ctx.fill();
}

export function iconSpeaker(ctx: Ctx, cx: number, cy: number, s: number, color: string, muted: boolean): void {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const h = s * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.45, cy - h * 0.25);
  ctx.lineTo(cx - s * 0.25, cy - h * 0.25);
  ctx.lineTo(cx, cy - h / 2);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - s * 0.25, cy + h * 0.25);
  ctx.lineTo(cx - s * 0.45, cy + h * 0.25);
  ctx.closePath();
  ctx.fill();
  if (muted) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.1, cy - s * 0.2);
    ctx.lineTo(cx + s * 0.45, cy + s * 0.2);
    ctx.moveTo(cx + s * 0.45, cy - s * 0.2);
    ctx.lineTo(cx + s * 0.1, cy + s * 0.2);
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.arc(cx + s * 0.02, cy, s * 0.22, -Math.PI / 3.2, Math.PI / 3.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + s * 0.02, cy, s * 0.4, -Math.PI / 3.2, Math.PI / 3.2);
  ctx.stroke();
}

export function iconHome(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.45, cy);
  ctx.lineTo(cx, cy - s * 0.42);
  ctx.lineTo(cx + s * 0.45, cy);
  ctx.moveTo(cx - s * 0.3, cy - s * 0.08);
  ctx.lineTo(cx - s * 0.3, cy + s * 0.42);
  ctx.lineTo(cx + s * 0.3, cy + s * 0.42);
  ctx.lineTo(cx + s * 0.3, cy - s * 0.08);
  ctx.stroke();
}

export function iconRestart(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  const r = s * 0.38;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2 + 0.5, Math.PI * 1.25);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.75, cy - r * 1.15);
  ctx.lineTo(cx + r * 1.2, cy - r * 0.35);
  ctx.lineTo(cx + r * 0.25, cy - r * 0.45);
  ctx.closePath();
  ctx.fill();
}

/** Bass 标记：实心菱形。 */
export function iconMark(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s / 2);
  ctx.lineTo(cx + s / 2, cy);
  ctx.lineTo(cx, cy + s / 2);
  ctx.lineTo(cx - s / 2, cy);
  ctx.closePath();
  ctx.fill();
}

/** 键盘手减速：虚线圆环，环绕目标。 */
export function iconSlowRing(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** 鼓手强化：小鼓加两根鼓棒。 */
export function iconDrum(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  const w = s * 0.6;
  const h = s * 0.42;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.fillRect(cx - w / 2, cy - h * 0.1, w, h * 0.6);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy - h * 0.1);
  ctx.lineTo(cx + w / 2, cy - h * 0.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.55, cy - s * 0.45);
  ctx.lineTo(cx - w * 0.1, cy - h * 0.15);
  ctx.moveTo(cx + w * 0.55, cy - s * 0.45);
  ctx.lineTo(cx + w * 0.1, cy - h * 0.15);
  ctx.stroke();
}

/** 双吉他待用：向右的箭头。 */
export function iconArrow(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.4, cy);
  ctx.lineTo(cx + s * 0.35, cy);
  ctx.moveTo(cx + s * 0.05, cy - s * 0.3);
  ctx.lineTo(cx + s * 0.38, cy);
  ctx.lineTo(cx + s * 0.05, cy + s * 0.3);
  ctx.stroke();
}

export function scrim(ctx: Ctx, w: number, h: number, alpha = 0.72): void {
  ctx.fillStyle = `rgba(9, 9, 11, ${alpha})`;
  ctx.fillRect(0, 0, w, h);
}

/** 返回：向左的折角箭头。 */
export function iconBack(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.2, cy - s * 0.4);
  ctx.lineTo(cx - s * 0.2, cy);
  ctx.lineTo(cx + s * 0.2, cy + s * 0.4);
  ctx.stroke();
}

/** 列表项右侧的进入箭头。 */
export function iconChevron(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, cy - s * 0.35);
  ctx.lineTo(cx + s * 0.2, cy);
  ctx.lineTo(cx - s * 0.2, cy + s * 0.35);
  ctx.stroke();
}

/** 演出经费：实心圆加一道横线。 */
export function iconCoin(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS_ICON_BG;
  ctx.fillRect(cx - s * 0.22, cy - s * 0.08, s * 0.44, s * 0.16);
}

/** 招募券：带缺口的票根。 */
export function iconTicket(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  const w = s;
  const h = s * 0.66;
  const notch = s * 0.14;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy - notch);
  ctx.arc(cx + w / 2, cy, notch, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy + notch);
  ctx.arc(cx - w / 2, cy, notch, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
  ctx.fill();
}

/** 未解锁：挂锁。 */
export function iconLock(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  const w = s * 0.7;
  const h = s * 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.25, w * 0.3, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(cx - w / 2, cy - h * 0.2, w, h);
}
