import { COLORS, font } from './theme.ts';

type Ctx = CanvasRenderingContext2D;

export interface TextOpts {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
}

export function measure(ctx: Ctx, text: string, size: number, weight = 500): number {
  ctx.font = font(size, weight);
  return ctx.measureText(text).width;
}

export function text(ctx: Ctx, str: string, x: number, y: number, opts: TextOpts): void {
  ctx.font = font(opts.size, opts.weight ?? 500);
  ctx.fillStyle = opts.color ?? COLORS.fg;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'middle';
  ctx.fillText(str, x, y);
}

/** 收尾标点不能出现在行首，宁可上一行稍微超宽一点。 */
const NO_LINE_START = /[，。、；：！？）》」』”’…]/;

/** 按当前 ctx.font 断行。中文逐字断，英文单词尽量不拆。 */
export function wrap(ctx: Ctx, str: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  const isWordChar = (c: string) => /[A-Za-z0-9%]/.test(c);
  for (const ch of str) {
    const test = line + ch;
    if (line === '' || ctx.measureText(test).width <= maxWidth) {
      line = test;
      continue;
    }
    if (NO_LINE_START.test(ch)) {
      line = test;
      continue;
    }
    if (isWordChar(ch) && isWordChar(line[line.length - 1])) {
      const sp = line.lastIndexOf(' ');
      if (sp > 0) {
        lines.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
        continue;
      }
    }
    lines.push(line);
    line = ch;
  }
  if (line !== '') lines.push(line);
  return lines;
}

/**
 * 画一段自动换行的文字，返回占用的高度。超出 maxLines 时末行补省略号。
 */
export function paragraph(
  ctx: Ctx,
  str: string,
  x: number,
  y: number,
  maxWidth: number,
  opts: TextOpts & { lineHeight: number; maxLines?: number },
): number {
  ctx.font = font(opts.size, opts.weight ?? 500);
  ctx.fillStyle = opts.color ?? COLORS.fg;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = 'top';
  let lines = wrap(ctx, str, maxWidth);
  if (opts.maxLines !== undefined && lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    let last = lines[lines.length - 1];
    while (last.length > 0 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * opts.lineHeight));
  return lines.length * opts.lineHeight;
}
