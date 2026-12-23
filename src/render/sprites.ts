/**
 * 像素组精灵。字符行定义形状：`.` 透明，其余字符按调用方传入的调色板取色。
 * 乐手按角色区分发型和乐器，外套取曲风色；未招募的角色画成剪影。
 * 正式美术到位后把 drawSprite 换成贴图即可，其余调用点不用改。
 */
import { CHARACTERS, DEMO_ENEMIES } from '../game/content.ts';
import { ENEMY_COLORS, SPRITE_PX, STYLE_COLORS } from './theme.ts';
import type { PlatformCanvas } from '../platform/types.ts';
import type { CharacterDefinition, CharacterId, EnemyKind } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

export interface PixelSprite {
  w: number;
  rows: readonly string[];
}

type Palette = Readonly<Record<string, string>>;

// ---- 乐手：8 × 12，H 头发、S 皮肤、J 外套、D 裤子鞋 ----

type HairId = 'spiky' | 'flat' | 'beanie' | 'long' | 'mohawk' | 'bob' | 'curly' | 'cap' | 'shaggy' | 'bun';

/** 脸的眼睛行固定在第 4 行，发型只改头顶和两侧。 */
const HAIR: Readonly<Record<HairId, readonly string[]>> = {
  spiky: ['.H.HH.H.', 'HHHHHHHH', 'HSSSSSSH', 'HS.SS.SH', '.SSSSSS.'],
  flat: ['.HHHHHH.', 'HHHHHHHH', 'HSSSSSSH', 'HS.SS.SH', '.SSSSSS.'],
  beanie: ['..HHHH..', '.HHHHHH.', '.HHHHHH.', '.SSSSSS.', '.S.SS.S.'],
  long: ['.HHHHHH.', 'HHHHHHHH', 'HSSSSSSH', 'HS.SS.SH', 'HSSSSSSH'],
  mohawk: ['...HH...', '..HHHH..', '.HHHHHH.', 'HSSSSSSH', '.SS.SS.S.'],
  bob: ['.HHHHHH.', 'HHHHHHHH', 'HHSSSSHH', 'HSSSSSSH', 'HHSSSSHH'],
  curly: ['.H.HH.H.', 'HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', '.SSSSSS.'],
  cap: ['..HHHH..', '.HHHHHH.', 'HHHHHHHH', '.SS.SS.S.', '.SSSSSS.'],
  shaggy: ['HH.HH.HH', 'HHHHHHHH', 'HSSSSSSH', '.SS.SS.S.', 'HSSSSSS.'],
  bun: ['..HHH...', '.HHHHHH.', 'HHHHHHHH', 'HSSSSSSH', '.SSSSSS.'],
};

/** 十名角色各有一套发型和发色，配合乐器在台上能一眼分开。 */
const LOOKS: Readonly<Record<CharacterId, { hair: HairId; hairColor: string }>> = {
  liexian: { hair: 'spiky', hairColor: '#FAFAFA' },
  tieshou: { hair: 'mohawk', hairColor: '#E4E4E7' },
  houqiang: { hair: 'flat', hairColor: '#3F3F46' },
  shaxian: { hair: 'shaggy', hairColor: '#A8A29E' },
  dipin: { hair: 'beanie', hairColor: '#7C2D12' },
  huisheng: { hair: 'long', hairColor: '#C4B5FD' },
  kuaipai: { hair: 'cap', hairColor: '#FACC15' },
  zhongpai: { hair: 'curly', hairColor: '#52525B' },
  wujian: { hair: 'bob', hairColor: '#DDD6FE' },
  maobian: { hair: 'bun', hairColor: '#57534E' },
};

const BODY = ['.JJJJJJ.', 'JJJJJJJJ', 'JJJJJJJJ', '.JJJJJJ.', '.DDDDDD.', '.DD..DD.', '.DD..DD.'];
const SKIN = '#E8C39E';
const PANTS = '#27272A';

/** 乐器用色块画在身前：吉他 / 贝斯 / 鼓 / 键盘 / 大提琴各有轮廓。 */
export function drawInstrument(ctx: Ctx, def: CharacterDefinition, cx: number, cy: number, color: string): void {
  const dark = PANTS;
  const neck = '#A1A1AA';
  switch (def.instrument) {
    case 'guitar': {
      const len = def.seat === 'lead' ? 6 : 5;
      ctx.fillStyle = neck;
      ctx.fillRect(cx + 2, cy - len * 2, 2, len * 2);
      ctx.fillStyle = color;
      ctx.fillRect(cx - 6, cy - 2, 10, 6);
      ctx.fillStyle = dark;
      ctx.fillRect(cx - 3, cy, 2, 2);
      break;
    }
    case 'bass': {
      ctx.fillStyle = neck;
      ctx.fillRect(cx + 3, cy - 16, 2, 16);
      ctx.fillStyle = color;
      ctx.fillRect(cx - 7, cy - 1, 12, 7);
      ctx.fillStyle = dark;
      ctx.fillRect(cx - 4, cy + 1, 2, 2);
      break;
    }
    case 'drums': {
      ctx.fillStyle = dark;
      ctx.fillRect(cx - 8, cy + 4, 1.5, 6);
      ctx.fillRect(cx + 6.5, cy + 4, 1.5, 6);
      ctx.fillStyle = color;
      ctx.fillRect(cx - 8, cy, 16, 6);
      ctx.fillStyle = '#FAFAFA';
      ctx.fillRect(cx - 8, cy, 16, 1.5);
      break;
    }
    case 'keyboard': {
      ctx.fillStyle = dark;
      ctx.fillRect(cx - 9, cy + 3, 1.5, 7);
      ctx.fillRect(cx + 7.5, cy + 3, 1.5, 7);
      ctx.fillStyle = '#FAFAFA';
      ctx.fillRect(cx - 10, cy, 20, 5);
      ctx.fillStyle = color;
      ctx.fillRect(cx - 10, cy, 20, 1.5);
      ctx.fillStyle = dark;
      for (let i = -8; i <= 6; i += 4) ctx.fillRect(cx + i, cy + 2, 1.5, 3);
      break;
    }
    case 'cello': {
      // 大提琴抱在身侧，琴颈从肩上露出，不挡脸。
      const x = cx + 4;
      ctx.fillStyle = neck;
      ctx.fillRect(x - 1, cy - 17, 2, 15);
      ctx.fillStyle = '#7C4A21';
      ctx.fillRect(x - 5, cy - 5, 10, 15);
      ctx.fillStyle = '#5B3414';
      ctx.fillRect(x - 3, cy - 3, 6, 11);
      ctx.fillStyle = color;
      ctx.fillRect(x - 5, cy + 6, 10, 2);
      break;
    }
  }
}

// ---- 怪物：三种基础轮廓，精英复用厚血轮廓加尖刺和条纹 ----

const NORMAL: PixelSprite = {
  w: 8,
  rows: ['.######.', '########', '##o##o##', '########', '########', '########', '.######.', '..####..'],
};

const FAST: PixelSprite = {
  w: 7,
  rows: ['...#...', '..###..', '..###..', '.#####.', '.#o#o#.', '.#####.', '..###..', '..###..', '...#...'],
};

const TANK_ROWS = [
  '.##########.',
  '############',
  '##oo####oo##',
  '############',
  '############',
  '############',
  '############',
  '############',
  '.##########.',
  '.##########.',
  '..########..',
];

const ELITE_ROWS = [
  '.#..#..#..#.',
  '############',
  '##oo####oo##',
  '############',
  '#.#.#.#.#.#.',
  '############',
  '############',
  '#.#.#.#.#.#.',
  '############',
  '############',
  '.##########.',
  '.##########.',
  '..########..',
];

const SPRITE_BY_KIND: Readonly<Record<EnemyKind, PixelSprite>> = {
  normal: NORMAL,
  fast: FAST,
  tank: { w: 12, rows: TANK_ROWS },
  elite: { w: 12, rows: ELITE_ROWS },
};

export function drawSprite(
  ctx: Ctx,
  s: PixelSprite,
  cx: number,
  cy: number,
  px: number,
  colors: Palette,
): void {
  const x0 = cx - (s.w * px) / 2;
  const y0 = cy - (s.rows.length * px) / 2;
  for (let r = 0; r < s.rows.length; r++) {
    const row = s.rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = colors[row[c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x0 + c * px, y0 + r * px, px, px);
    }
  }
}

// ---- 预烘焙 ----

type OffscreenFactory = () => PlatformCanvas | null;

const SHADOW: Palette = { '#': 'rgba(0,0,0,0.45)' };
let factory: OffscreenFactory | null = null;
/** 一个逻辑单位对应的设备像素数，决定烘焙分辨率。 */
let deviceScale = 0;
const cache = new Map<string, PlatformCanvas>();

/**
 * 渲染器在初始化和每次 resize 后调用。传入离屏画布工厂后，精灵按设备分辨率烘焙一次，
 * 之后每帧只做 drawImage；没有工厂时退回逐格填充。
 */
export function setSpriteContext(f: OffscreenFactory | null, scale: number): void {
  factory = f;
  deviceScale = scale;
  cache.clear();
}

function bake(key: string, w: number, h: number, draw: (g: Ctx) => void): PlatformCanvas | null {
  const hit = cache.get(key);
  if (hit) return hit;
  if (!factory || deviceScale <= 0) return null;
  const c = factory();
  if (!c) return null;
  c.width = Math.max(1, Math.ceil(w * deviceScale));
  c.height = Math.max(1, Math.ceil(h * deviceScale));
  const g = c.getContext('2d');
  if (!g) return null;
  g.setTransform(deviceScale, 0, 0, deviceScale, 0, 0);
  draw(g);
  cache.set(key, c);
  return c;
}

function blit(ctx: Ctx, c: PlatformCanvas, x: number, y: number, w: number, h: number): void {
  ctx.drawImage(c as unknown as CanvasImageSource, x, y, w, h);
}

function enemySize(kind: EnemyKind): { s: PixelSprite; cw: number; ch: number } {
  const s = SPRITE_BY_KIND[kind];
  const px = (DEMO_ENEMIES[kind].radius * 2) / s.w;
  return { s, cw: s.w * px, ch: s.rows.length * px };
}

/** scale 用于出生 / 攻台的小动画。先画一层右下暗影和背景拉开层次。 */
export function drawEnemy(ctx: Ctx, kind: EnemyKind, cx: number, cy: number, scale = 1): void {
  const { s, cw, ch } = enemySize(kind);
  const colors = ENEMY_COLORS[kind];
  const img = bake(`enemy:${kind}`, cw + 3, ch + 3, (g) => {
    const px = cw / s.w;
    drawSprite(g, s, cw / 2 + 1.5, ch / 2 + 1.5, px, SHADOW);
    drawSprite(g, s, cw / 2, ch / 2, px, { '#': colors.body, o: colors.edge });
  });
  if (img) {
    blit(ctx, img, cx - (cw / 2) * scale, cy - (ch / 2) * scale, (cw + 3) * scale, (ch + 3) * scale);
    return;
  }
  const px = (cw / s.w) * scale;
  drawSprite(ctx, s, cx + 1.5, cy + 1.5, px, SHADOW);
  drawSprite(ctx, s, cx, cy, px, { '#': colors.body, o: colors.edge });
}

/** 乐手精灵不缩放时的宽高：8 × 12 像素。 */
export const MUSICIAN_SIZE = { w: 8 * SPRITE_PX, h: 12 * SPRITE_PX };

/**
 * 画一名乐手（含乐器），topY 为精灵顶部。返回精灵高度。
 * silhouette 为 true 时画成剪影，用于尚未招募的角色。
 */
export function drawMusician(ctx: Ctx, id: CharacterId, cx: number, topY: number, scale = 1, silhouette = false): number {
  const def = CHARACTERS[id];
  const look = LOOKS[id];
  const s: PixelSprite = { w: 8, rows: [...HAIR[look.hair], ...BODY] };
  const cw = MUSICIAN_SIZE.w;
  const ch = MUSICIAN_SIZE.h;
  const jacket = silhouette ? '#3F3F46' : STYLE_COLORS[def.style];
  const palette: Palette = silhouette
    ? { H: PANTS, S: '#3F3F46', J: jacket, D: PANTS }
    : { H: look.hairColor, S: SKIN, J: jacket, D: PANTS };
  const instrument = silhouette ? '#71717A' : jacket;
  const img = bake(`musician:${id}:${scale}:${silhouette ? 1 : 0}`, cw * scale, ch * scale, (g) => {
    g.scale(scale, scale);
    drawSprite(g, s, cw / 2, ch / 2, SPRITE_PX, palette);
    drawInstrument(g, def, cw / 2, 24, instrument);
  });
  if (img) {
    blit(ctx, img, cx - (cw / 2) * scale, topY, cw * scale, ch * scale);
    return ch * scale;
  }
  ctx.save();
  ctx.translate(cx - (cw / 2) * scale, topY);
  ctx.scale(scale, scale);
  drawSprite(ctx, s, cw / 2, ch / 2, SPRITE_PX, palette);
  drawInstrument(ctx, def, cw / 2, 24, instrument);
  ctx.restore();
  return ch * scale;
}
