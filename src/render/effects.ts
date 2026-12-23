/**
 * 一次性视觉特效。只读结算事件，不参与任何战斗判定。
 * 没有素材时用线条和色块表达命中、标记、减速、强化和舞台受击。
 */
import { STAGE_LINEUP, STAGE_Y } from '../game/config.ts';
import { BAND_HAND_Y, COLORS, ENEMY_COLORS, SEAT_COLORS, SLOT_X, font } from './theme.ts';
import { drawEnemy } from './sprites.ts';
import type { EnemyKind, GameEvent, RunState, SeatId } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

interface Fx {
  t: number;
  life: number;
  kind: 'line' | 'burst' | 'num' | 'ghost' | 'ring' | 'slotPulse' | 'badgePop' | 'slotFlash';
  x: number;
  y: number;
  color: string;
  size: number;
  text: string;
  enemy?: EnemyKind;
  musician?: SeatId;
  strong?: boolean;
}

function blank(kind: Fx['kind'], life: number): Fx {
  return { t: 0, life, kind, x: 0, y: 0, color: COLORS.white, size: 0, text: '' };
}

export function slotX(id: SeatId): number {
  const i = STAGE_LINEUP.indexOf(id);
  return SLOT_X[i] ?? 180;
}

export class Effects {
  private items: Fx[] = [];
  /** 舞台受击抖动，0 到 1，渲染时映射为几逻辑单位的平移。 */
  shake = 0;
  /** 舞台边缘红闪，0 到 1。 */
  stageFlash = 0;
  /** 连续伤害数字左右错开，避免相邻目标的数字叠在一起。 */
  private numSeq = 0;

  private run: RunState;

  constructor(run: RunState) {
    this.run = run;
  }

  clear(): void {
    this.items = [];
    this.shake = 0;
    this.stageFlash = 0;
  }

  private push(f: Fx): void {
    this.items.push(f);
    if (this.items.length > 120) this.items.shift();
  }

  private enemyPos(id: number): { x: number; y: number } | null {
    const e = this.run.enemies.find((x) => x.id === id);
    return e ? { x: e.x, y: e.y } : null;
  }

  handle(e: GameEvent): void {
    switch (e.type) {
      case 'hit': {
        const strong = e.empowered || e.via === 'solo';
        this.push({ ...blank('line', strong ? 0.26 : 0.18), x: e.x, y: e.y, color: SEAT_COLORS[e.source], musician: e.source, strong });
        this.push({ ...blank('burst', 0.28), x: e.x, y: e.y, color: strong ? COLORS.accent : SEAT_COLORS[e.source], size: strong ? 18 : 11 });
        if (e.via !== 'spread' || strong) {
          this.numSeq = (this.numSeq + 1) % 3;
          const jitter = (this.numSeq - 1) * 14;
          this.push({ ...blank('num', 0.65), x: e.x + jitter, y: e.y - 12, color: strong ? COLORS.accent : COLORS.white, size: strong ? 15 : 12, text: `-${Math.round(e.amount)}` });
        }
        break;
      }
      case 'kill':
        this.push({ ...blank('ghost', 0.3), x: e.x, y: e.y, enemy: e.kind, color: ENEMY_COLORS[e.kind].body });
        break;
      case 'mark': {
        const p = this.enemyPos(e.enemyId);
        if (p) this.push({ ...blank('ring', 0.32), x: p.x, y: p.y, color: COLORS.mark });
        break;
      }
      case 'slow': {
        const p = this.enemyPos(e.enemyId);
        if (p) this.push({ ...blank('ring', 0.32), x: p.x, y: p.y, color: COLORS.slow });
        break;
      }
      case 'drumGrant':
        this.push({ ...blank('slotPulse', 0.4), x: slotX('drums'), y: BAND_HAND_Y, color: COLORS.buff, musician: 'drums' });
        this.push({ ...blank('badgePop', 0.55), x: slotX(e.to), y: 530, color: COLORS.buff, musician: e.to });
        break;
      case 'buffConsume':
        this.push({ ...blank('slotFlash', 0.25), x: slotX(e.musician), y: BAND_HAND_Y - 16, color: COLORS.buff, musician: e.musician });
        break;
      case 'stageHit':
        this.shake = 1;
        this.stageFlash = 1;
        this.push({ ...blank('num', 0.8), x: 180, y: STAGE_Y - 18, color: COLORS.danger, size: 16, text: `-${e.amount}` });
        break;
      default:
        break;
    }
  }

  update(dt: number): void {
    for (const f of this.items) f.t += dt;
    this.items = this.items.filter((f) => f.t < f.life);
    this.shake = Math.max(0, this.shake - dt * 7);
    this.stageFlash = Math.max(0, this.stageFlash - dt * 3);
  }

  /** 战场层：音波线、爆点、消散残影、状态环。 */
  drawField(ctx: Ctx): void {
    for (const f of this.items) {
      const k = 1 - f.t / f.life;
      if (f.kind === 'line') {
        ctx.globalAlpha = k * 0.9;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.strong ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.musician ? slotX(f.musician) : 180, BAND_HAND_Y);
        ctx.stroke();
      } else if (f.kind === 'burst') {
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * (1 - k * 0.6), 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === 'ghost') {
        ctx.globalAlpha = k * 0.7;
        drawEnemy(ctx, f.enemy!, f.x, f.y - (1 - k) * 6, 0.6 + k * 0.4);
      } else if (f.kind === 'ring') {
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 10 + (1 - k) * 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 舞台层：强化发放的脉冲和消耗时的闪。 */
  drawStage(ctx: Ctx): void {
    for (const f of this.items) {
      const k = 1 - f.t / f.life;
      if (f.kind === 'slotPulse') {
        ctx.globalAlpha = k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 8 + (1 - k) * 22, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.kind === 'slotFlash') {
        ctx.globalAlpha = k * 0.8;
        ctx.fillStyle = f.color;
        ctx.fillRect(f.x - 14, f.y, 28, 34);
      }
    }
    ctx.globalAlpha = 1;
    if (this.stageFlash > 0) {
      ctx.globalAlpha = this.stageFlash * 0.35;
      ctx.fillStyle = COLORS.dangerDeep;
      ctx.fillRect(0, STAGE_Y, 360, 40);
      ctx.globalAlpha = 1;
    }
  }

  /** 最上层：伤害数字。 */
  drawNumbers(ctx: Ctx): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.items) {
      if (f.kind !== 'num') continue;
      const k = 1 - f.t / f.life;
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = font(f.size, 900);
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLORS.bg;
      const y = f.y - (1 - k) * 18;
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** 徽章弹跳偏移，给受益乐手的强化次数用。 */
  badgePop(id: SeatId): number {
    let best = 0;
    for (const f of this.items) {
      if (f.kind === 'badgePop' && f.musician === id) best = Math.max(best, 1 - f.t / f.life);
    }
    return best;
  }
}
