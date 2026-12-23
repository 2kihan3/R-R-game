/**
 * 应用壳的视图路由。子页用 from 记住来路，返回键据此回退。
 */
import { CHARACTERS } from '../game/content.ts';
import type { CharacterId, SeatId, StyleId } from '../game/types.ts';

export type NavTab = 'home' | 'lineup' | 'gacha' | 'codex';

export const NAV_TABS: readonly { id: NavTab; label: string }[] = [
  { id: 'home', label: '首页' },
  { id: 'lineup', label: '阵容' },
  { id: 'gacha', label: '抽卡' },
  { id: 'codex', label: '图鉴' },
];

export type CodexTab = 'musicians' | 'styles';

/** 角色详情是从哪一页点进来的。 */
export type CharacterFrom = 'lineup' | 'codex' | 'style' | 'gacha';

export type View =
  | { name: 'home' }
  | { name: 'stages' }
  | { name: 'lineup' }
  | { name: 'seat'; seat: SeatId }
  | { name: 'character'; id: CharacterId; from: CharacterFrom }
  | { name: 'gacha' }
  | { name: 'recruit'; id: CharacterId }
  | { name: 'codex'; tab: CodexTab }
  | { name: 'style'; id: StyleId }
  | { name: 'battle' };

export function homeView(): View {
  return { name: 'home' };
}

export function tabRoot(tab: NavTab): View {
  return tab === 'codex' ? { name: 'codex', tab: 'musicians' } : { name: tab };
}

/** 返回键的目标。一级页面（首页、阵容、抽卡、图鉴）没有上一级，返回 null 表示不画返回键。 */
export function backView(view: View): View | null {
  switch (view.name) {
    case 'home':
    case 'lineup':
    case 'gacha':
    case 'codex':
      return null;
    case 'stages':
      return { name: 'home' };
    case 'seat':
      return { name: 'lineup' };
    case 'character':
      if (view.from === 'lineup') return { name: 'seat', seat: seatOf(view.id) };
      if (view.from === 'codex') return { name: 'codex', tab: 'musicians' };
      if (view.from === 'style') return { name: 'codex', tab: 'styles' };
      return { name: 'gacha' };
    case 'recruit':
      return { name: 'gacha' };
    case 'style':
      return { name: 'codex', tab: 'styles' };
    case 'battle':
      return null;
  }
}

function seatOf(id: CharacterId): SeatId {
  return CHARACTERS[id].seat;
}

/** 当前视图属于哪个底部标签，用来高亮。 */
export function tabOf(view: View): NavTab | null {
  switch (view.name) {
    case 'home':
    case 'stages':
      return 'home';
    case 'lineup':
    case 'seat':
      return 'lineup';
    case 'character':
      return view.from === 'codex' || view.from === 'style' ? 'codex' : view.from === 'gacha' ? 'gacha' : 'lineup';
    case 'gacha':
    case 'recruit':
      return 'gacha';
    case 'codex':
    case 'style':
      return 'codex';
    case 'battle':
      return null;
  }
}
