/**
 * 图鉴两页：乐手 / 曲风两个标签，以及曲风详情。
 * 未招募的乐手只显示剪影和「？？？」，拥有后才露出曲风和特点。
 */
import { SEAT_IDS } from '../game/config.ts';
import { CHARACTER_IDS, CHARACTERS, STYLES, STYLE_IDS } from '../game/content.ts';
import { discoveredStyles, styleMembers, styleOwned } from '../game/profile.ts';
import { COLORS, STYLE_COLORS } from './theme.ts';
import { text, paragraph } from './text.ts';
import { button, chip, chipWidth, label, panel, rect } from './ui.ts';
import { iconChevron } from './icons.ts';
import { drawMusician } from './sprites.ts';
import type { PageInput } from './lobby.ts';
import type { CodexTab } from '../shell/views.ts';
import type { PlayerProfile, StyleId } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

export function drawCodexPage(ctx: Ctx, p: PageInput, tab: CodexTab): void {
  const { profile } = p;
  const owned = Object.keys(profile.roster).length;
  const tabs: [CodexTab, string][] = [
    ['musicians', `乐手 ${owned}/${CHARACTER_IDS.length}`],
    ['styles', `曲风 ${discoveredStyles(profile).length}/${STYLE_IDS.length} 已发现`],
  ];
  tabs.forEach(([id, name], i) => {
    const r = rect(16 + i * 166, 62, 162, 34);
    const on = id === tab;
    button(ctx, r, { variant: on ? 'primary' : 'secondary', pressed: p.pressed === `tab:${id}`, label: name, size: 13 });
    p.hits.add(`tab:${id}`, r, `${name}，切换到${id === 'musicians' ? '乐手' : '曲风'}图鉴`);
  });

  if (tab === 'musicians') drawMusicianGrid(ctx, p);
  else drawStyleList(ctx, p);
}

function drawMusicianGrid(ctx: Ctx, p: PageInput): void {
  CHARACTER_IDS.forEach((id, i) => {
    const r = rect(16 + (i % 2) * 168, 108 + Math.floor(i / 2) * 92, 160, 88);
    const def = CHARACTERS[id];
    const owned = p.profile.roster[id] !== undefined;
    const deployed = owned && p.profile.lineup[def.seat] === id;
    const pressed = p.pressed === `char:${id}`;
    panel(ctx, r, COLORS.panel, pressed ? COLORS.fg : COLORS.border);
    if (deployed) {
      ctx.fillStyle = COLORS.accent;
      ctx.fillRect(r.x, r.y, 4, r.h);
    }
    drawMusician(ctx, id, r.x + 28, r.y + 16, 1.4, !owned);
    text(ctx, owned ? def.name : '？？？', r.x + 56, r.y + 34, { size: 15, weight: 900, color: owned ? COLORS.fg : COLORS.dimFg });
    text(ctx, owned ? `Lv.${p.profile.roster[id] ?? 1}${deployed ? ' · 上阵中' : ''}` : '未招募', r.x + 56, r.y + 54, {
      size: 11,
      weight: 700,
      color: owned ? COLORS.mutedFg : COLORS.dimFg,
    });
    p.hits.add(`char:${id}`, r, owned ? `${def.name} Lv.${p.profile.roster[id] ?? 1}` : '未招募的乐手');
  });
}

function styleStatus(profile: PlayerProfile, style: StyleId): { count: number; text: string } {
  const count = styleOwned(profile, style).length;
  return { count, text: count >= 2 ? '2/2 已集齐' : count === 1 ? '1/2 已发现' : '0/2 未发现' };
}

function drawStyleList(ctx: Ctx, p: PageInput): void {
  const found = discoveredStyles(p.profile).length;
  const full = STYLE_IDS.filter((s) => styleOwned(p.profile, s).length >= 2).length;
  text(ctx, `已发现 ${found}/${STYLE_IDS.length} · 已集齐 ${full}/${STYLE_IDS.length}`, 20, 116, { size: 13, weight: 800, color: COLORS.mutedFg });
  STYLE_IDS.forEach((style, i) => {
    const y = 132 + i * 88;
    const r = rect(16, y, 328, 82);
    const def = STYLES[style];
    const { count, text: status } = styleStatus(p.profile, style);
    const color = STYLE_COLORS[style];
    panel(ctx, r, COLORS.panel, p.pressed === `style:${style}` ? COLORS.fg : COLORS.border);
    ctx.fillStyle = count > 0 ? color : COLORS.border;
    ctx.fillRect(r.x, r.y, 6, r.h);
    text(ctx, def.name, 40, y + 24, { size: 18, weight: 900, color: count > 0 ? COLORS.fg : COLORS.dimFg });
    chip(ctx, status, 336 - chipWidth(ctx, status, { size: 10 }), y + 14, {
      size: 10,
      h: 20,
      fill: count >= 2 ? color : undefined,
      border: count === 1 ? color : COLORS.border,
      color: count >= 2 ? COLORS.onAccent : count === 1 ? color : COLORS.dimFg,
    });
    const members = styleMembers(style).map((id) => (p.profile.roster[id] ? CHARACTERS[id].name : '？？？'));
    text(ctx, members.join(' · '), 40, y + 48, { size: 12, weight: 700, color: count > 0 ? COLORS.mutedFg : COLORS.dimFg });
    paragraph(ctx, def.text, 40, y + 60, 284, { size: 11, color: COLORS.dimFg, lineHeight: 14, maxLines: 1 });
    iconChevron(ctx, 330, y + 41, 12, COLORS.mutedFg);
    p.hits.add(`style:${style}`, r, `${def.name}，${status}`);
  });
}

export function drawStylePage(ctx: Ctx, p: PageInput, style: StyleId): void {
  const def = STYLES[style];
  const color = STYLE_COLORS[style];
  const { count, text: status } = styleStatus(p.profile, style);

  ctx.fillStyle = count > 0 ? color : COLORS.border;
  ctx.fillRect(20, 72, 6, 34);
  text(ctx, def.name, 36, 90, { size: 28, weight: 900, color: count > 0 ? COLORS.fg : COLORS.dimFg });
  text(ctx, status, 340, 90, { size: 13, weight: 800, color: count >= 2 ? color : count === 1 ? COLORS.mutedFg : COLORS.dimFg, align: 'right' });

  label(ctx, '羁绊效果', 20, 150, COLORS.accent, 12);
  paragraph(ctx, def.text, 20, 166, 320, { size: 14, lineHeight: 20, maxLines: 3, color: count > 0 ? COLORS.fg : COLORS.mutedFg });

  label(ctx, '乐手', 20, 234, COLORS.accent, 12);
  styleMembers(style).forEach((id, i) => {
    const r = rect(16 + i * 168, 250, 160, 124);
    const c = CHARACTERS[id];
    const owned = p.profile.roster[id] !== undefined;
    panel(ctx, r, COLORS.panel, p.pressed === `char:${id}` ? COLORS.fg : COLORS.border);
    drawMusician(ctx, id, r.x + 80, r.y + 12, 1.8, !owned);
    text(ctx, owned ? c.name : '？？？', r.x + 80, r.y + 96, { size: 16, weight: 900, color: owned ? COLORS.fg : COLORS.dimFg, align: 'center' });
    text(ctx, owned ? `Lv.${p.profile.roster[id] ?? 1}` : '未招募', r.x + 80, r.y + 114, { size: 11, weight: 700, color: COLORS.dimFg, align: 'center' });
    p.hits.add(`char:${id}`, r, owned ? `${c.name} Lv.${p.profile.roster[id] ?? 1}` : '未招募的乐手');
  });

  // 当前阵容里这种曲风的激活情况。
  const inLineup = SEAT_IDS.filter((seat) => CHARACTERS[p.profile.lineup[seat]].style === style).map((seat) => CHARACTERS[p.profile.lineup[seat]].name);
  const active = inLineup.length >= def.threshold;
  const lineText = active
    ? `已激活：${inLineup.join('、')} 同阵`
    : inLineup.length === 1
      ? `未激活：阵容里只有 1 名${def.name}（${inLineup[0]}），再上一人即可`
      : `未激活：阵容里没有${def.name}乐手`;
  const r = rect(16, 388, 328, 62);
  panel(ctx, r, COLORS.panel, active ? color : COLORS.border);
  label(ctx, '当前阵容', 32, 406, COLORS.mutedFg, 11);
  paragraph(ctx, lineText, 32, 418, 296, { size: 13, weight: 700, lineHeight: 17, maxLines: 2, color: active ? COLORS.fg : COLORS.mutedFg });
}
