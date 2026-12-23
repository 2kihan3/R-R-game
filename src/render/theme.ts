/**
 * 视觉方向：Kinetic Brutalism（street / zine / 高对比），配色取 Arcade 调色板。
 * 近黑底 + 酸黄主行动色 + 红（威胁）/ 蓝（减速）/ 绿（鼓手强化）。
 * 0 圆角、2 单位硬边框。颜色不是唯一指示：标记、减速、强化各有独立形状。
 */
import type { EnemyKind, SeatId, StyleId } from '../game/types.ts';

export const COLORS = {
  bg: '#09090B',
  field: '#0D0D10',
  lane: '#1C1C21',
  panel: '#141417',
  panelRaised: '#1C1C21',
  border: '#3F3F46',
  fg: '#FAFAFA',
  mutedFg: '#A1A1AA',
  dimFg: '#71717A',
  accent: '#DFE104',
  onAccent: '#09090B',
  danger: '#F87171',
  dangerDeep: '#DC2626',
  slow: '#60A5FA',
  buff: '#22C55E',
  mark: '#F472B6',
  white: '#FFFFFF',
} as const;

/** 席位色：场上位置、演奏特效和卡牌归属条。 */
export const SEAT_COLORS: Readonly<Record<SeatId, string>> = {
  lead: '#DFE104',
  rhythm: '#FB923C',
  bass: '#F472B6',
  drums: '#22C55E',
  special: '#60A5FA',
};

/** 曲风色：角色外套、曲风标签和图鉴色条。 */
export const STYLE_COLORS: Readonly<Record<StyleId, string>> = {
  punk: '#DFE104',
  hardrock: '#FB923C',
  metal: '#E4E4E7',
  psychedelic: '#A78BFA',
  grunge: '#2DD4BF',
};

export const ENEMY_COLORS: Readonly<Record<EnemyKind, { body: string; edge: string }>> = {
  normal: { body: '#DC2626', edge: '#F87171' },
  fast: { body: '#E5405E', edge: '#FDA4AF' },
  tank: { body: '#991B1B', edge: '#F87171' },
  elite: { body: '#7F1D1D', edge: '#DFE104' },
};

/** 小游戏运行时加载不了网络字体，先用系统粗体字族。Space Grotesk 留给素材阶段内嵌。 */
export const FONT_STACK =
  "'Helvetica Neue', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";

export function font(size: number, weight: number = 500): string {
  return `${weight} ${size}px ${FONT_STACK}`;
}

// ---- 布局 ----

/** 战斗顶部 HUD 高度，怪物从条下方钻出。 */
export const HUD_H = 40;
/** 舞台上五个席位的中心 x，顺序同 STAGE_LINEUP。 */
export const SLOT_X = [36, 108, 180, 252, 324] as const;
/** 精灵一个像素占的逻辑单位。 */
export const SPRITE_PX = 3;
/** 乐手精灵左上角的 y。 */
export const BAND_SPRITE_Y = 548;
/** 演奏特效（音波线）的起点 y。 */
export const BAND_HAND_Y = 566;

/** 大厅顶栏：返回 / 标题 / 钱包。 */
export const TOP_BAR_H = 52;
/** 底部导航高度。 */
export const NAV_H = 56;
export const NAV_Y = 640 - NAV_H;
/** 大厅内容区上下边界。 */
export const CONTENT_TOP = TOP_BAR_H + 20;
export const CONTENT_BOTTOM = NAV_Y - 8;
