/**
 * 战场：顶部 HUD、推进区、舞台与乐队。读取 RunState 只做呈现。
 */
import { CARD_EFFECTS, LANE_X, LOGICAL_W, STAGE_LINEUP, STAGE_Y } from '../game/config.ts';
import { getWave, intervalOf } from '../game/run.ts';
import { CHARACTERS } from '../game/content.ts';
import { BAND_SPRITE_Y, COLORS, ENEMY_COLORS, HUD_H, SLOT_X, STYLE_COLORS } from './theme.ts';
import { measure, text } from './text.ts';
import { bar, panel, type HitRegions } from './ui.ts';
import { iconArrow, iconDrum, iconMark, iconPause, iconSlowRing } from './icons.ts';
import { drawEnemy, drawMusician } from './sprites.ts';
import type { Effects } from './effects.ts';
import type { RunState } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

export function hpColor(ratio: number): string {
  if (ratio > 0.5) return COLORS.buff;
  if (ratio > 0.25) return COLORS.accent;
  return COLORS.danger;
}

/**
 * 画乐队。名字取当前上阵的角色，Lv.2 起标出等级，曲风羁绊激活的队员名字下方有曲风色下划线。
 * 传入 run 时附带强化徽章、Solo 进度、双吉他待用和鼓手倒计时。
 */
export function drawBand(ctx: Ctx, run: RunState, topY: number, fx: Effects | null): void {
  for (const seat of STAGE_LINEUP) {
    const i = STAGE_LINEUP.indexOf(seat);
    const x = SLOT_X[i] ?? 180;
    const m = run.musicians[seat];
    const def = CHARACTERS[m.characterId];
    const level = run.config.musicians[seat].level;
    drawMusician(ctx, m.characterId, x, topY, 1);
    const name = level > 1 ? `${def.name} Lv${level}` : def.name;
    text(ctx, name, x, topY + 46, { size: 11, weight: 700, color: COLORS.mutedFg, align: 'center' });
    if (run.config.bonds.includes(def.style)) {
      ctx.fillStyle = STYLE_COLORS[def.style];
      ctx.fillRect(x - 12, topY + 55, 24, 2);
    }

    if (m.buffCharges > 0) {
      const pop = fx ? fx.badgePop(seat) : 0;
      const by = topY - 17 - pop * 6;
      panel(ctx, { x: x - 18, y: by, w: 36, h: 16 }, COLORS.buff);
      iconDrum(ctx, x - 10, by + 8, 12, COLORS.onAccent);
      text(ctx, `×${m.buffCharges}`, x + 6, by + 8, { size: 12, weight: 900, color: COLORS.onAccent, align: 'center' });
    }
    if (seat === 'rhythm' && m.twinGuitarReady) {
      iconArrow(ctx, x + 17, topY + 4, 12, COLORS.accent);
    }
    if (seat === 'lead' && run.mods.lead.solo) {
      const filled = m.soloCounter % CARD_EFFECTS.soloEvery;
      for (let d = 0; d < CARD_EFFECTS.soloEvery; d++) {
        ctx.fillStyle = d < filled ? COLORS.accent : COLORS.panelRaised;
        ctx.fillRect(x - 12 + d * 9, topY + 61, 6, 3);
      }
    }
    if (seat === 'drums') {
      const active = run.phase === 'battle' || run.phase === 'paused';
      const interval = intervalOf(run, 'drums');
      const ratio = active && interval > 0 ? 1 - Math.min(1, m.cooldown / interval) : 0;
      bar(ctx, { x: x - 14, y: topY + 61, w: 28, h: 3 }, ratio, COLORS.buff);
    }
  }
}

export function drawStage(ctx: Ctx, run: RunState, fx: Effects): void {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, STAGE_Y, LOGICAL_W, 640 - STAGE_Y);
  fx.drawStage(ctx);
  // 舞台边缘线同时是耐久指示。
  const total = run.config.stageHp;
  ctx.fillStyle = hpColor(run.stageHp / total);
  ctx.fillRect(0, STAGE_Y - 2, LOGICAL_W, 2);
  drawBand(ctx, run, BAND_SPRITE_Y, fx);
}

export function drawField(ctx: Ctx): void {
  ctx.fillStyle = COLORS.field;
  ctx.fillRect(0, HUD_H, LOGICAL_W, STAGE_Y - HUD_H);
  ctx.strokeStyle = COLORS.lane;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 8]);
  for (const x of Object.values(LANE_X)) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, HUD_H + 8);
    ctx.lineTo(x + 0.5, STAGE_Y - 8);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export function drawEnemies(ctx: Ctx, run: RunState): void {
  const list = [...run.enemies].sort((a, b) => a.y - b.y);
  for (const e of list) {
    const cfg = run.config.enemies[e.kind];
    if (e.slowRemaining > 0) iconSlowRing(ctx, e.x, e.y, cfg.radius + 4, COLORS.slow);
    let scale = 1;
    if (e.atStage && e.attackTimer < 0.25) scale = 1 + 0.18 * (1 - e.attackTimer / 0.25);
    drawEnemy(ctx, e.kind, e.x, e.y, scale);

    const bw = cfg.radius * 2;
    ctx.fillStyle = '#27272A';
    ctx.fillRect(e.x - bw / 2 - 1, e.y - cfg.radius - 9, bw + 2, 5);
    bar(ctx, { x: e.x - bw / 2, y: e.y - cfg.radius - 8, w: bw, h: 3 }, e.hp / e.maxHp, ENEMY_COLORS[e.kind].edge);
    if (e.markRemaining > 0) iconMark(ctx, e.x - cfg.radius - 6, e.y - cfg.radius - 6, 8, COLORS.mark);
  }
}

export function drawHud(ctx: Ctx, run: RunState, pressed: string | null, hits: HitRegions, nowMs: number): void {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, LOGICAL_W, HUD_H);
  ctx.fillStyle = COLORS.border;
  ctx.fillRect(0, HUD_H - 1, LOGICAL_W, 1);

  const wave = getWave(run);
  const waveText = `第 ${run.wave}/${run.config.waves.length} 波`;
  text(ctx, waveText, 12, HUD_H / 2, { size: 15, weight: 800 });
  text(ctx, wave.name, 12 + measure(ctx, waveText, 15, 800) + 8, HUD_H / 2 + 1, {
    size: 12,
    weight: 700,
    color: COLORS.mutedFg,
  });

  const total = run.config.stageHp;
  const ratio = Math.max(0, run.stageHp / total);
  const low = ratio <= 0.25;
  text(ctx, '舞台', 140, HUD_H / 2 + 1, { size: 11, weight: 700, color: COLORS.mutedFg });
  const blink = low && Math.floor(nowMs / 250) % 2 === 0;
  bar(ctx, { x: 168, y: 15, w: 84, h: 10 }, ratio, blink ? COLORS.dangerDeep : hpColor(ratio));
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(168.5, 15.5, 83, 9);
  text(ctx, `${Math.ceil(run.stageHp)}`, 258, HUD_H / 2 + 1, { size: 14, weight: 800, color: low ? COLORS.danger : COLORS.fg });

  if (pressed === 'pause') {
    ctx.fillStyle = COLORS.panelRaised;
    ctx.fillRect(314, 6, 36, 28);
  }
  iconPause(ctx, 332, HUD_H / 2, 16, COLORS.fg);
  hits.add('pause', { x: 308, y: 0, w: 52, h: 44 }, '暂停');
}

export function drawBattle(ctx: Ctx, run: RunState, fx: Effects, pressed: string | null, hits: HitRegions, nowMs: number): void {
  drawField(ctx);
  fx.drawField(ctx);
  drawEnemies(ctx, run);
  drawStage(ctx, run, fx);
  fx.drawNumbers(ctx);
  drawHud(ctx, run, pressed, hits, nowMs);
}
