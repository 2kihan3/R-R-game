import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frontMost } from './targeting.ts';
import { advance, arena, hits, only, put, steps } from './testkit.ts';


test('同屏两只怪时优先打离舞台最近者', () => {
  const run = arena();
  const far = put(run, 'normal', 75, 100);
  const near = put(run, 'normal', 285, 300);
  assert.equal(frontMost(run), near);
  near.alive = false;
  assert.equal(frontMost(run), far);
});

test('同距时取先生成的，结果稳定且不依赖遍历顺序', () => {
  const a = arena();
  const a1 = put(a, 'normal', 75, 200);
  put(a, 'normal', 285, 200);
  assert.equal(frontMost(a), a1);

  const b = arena();
  const b1 = put(b, 'normal', 285, 200);
  put(b, 'normal', 75, 200);
  assert.equal(frontMost(b), b1);
});

test('台边的怪仍在选敌范围内', () => {
  const run = arena();
  const atStage = put(run, 'normal', 180, 509);
  atStage.atStage = true;
  put(run, 'normal', 75, 400);
  assert.equal(frontMost(run), atStage);
});

test('快怪超车时下一次演奏转火', () => {
  const run = arena();
  only(run, 'lead');
  const tank = put(run, 'tank', 180, 250);
  tank.hp = tank.maxHp = 1e6;
  const fast = put(run, 'fast', 180, 60);
  fast.hp = fast.maxHp = 1e6;

  // 主音在 0 / 0.9 / 1.8 / 2.7 / 3.6 秒出手，快怪约 3.45 秒超过厚血怪。
  const h = hits(advance(run, 4.5), 'lead');
  assert.equal(h.length, 5);
  assert.deepEqual(
    h.map((x) => x.enemyId),
    [tank.id, tank.id, tank.id, tank.id, fast.id],
  );
});

test('每次演奏开始时重选目标：前方目标死亡后自动打下一个', () => {
  const run = arena();
  only(run, 'lead');
  const first = put(run, 'normal', 180, 300, 1);
  const second = put(run, 'normal', 285, 200);
  // 出手在第 0 步和第 54 步，跑 55 步覆盖第二次。
  const ev = steps(run, 55);
  assert.equal(run.enemies.length, 1);
  assert.equal(run.enemies[0], second);
  assert.deepEqual(
    hits(ev, 'lead').map((x) => x.enemyId),
    [first.id, second.id],
  );
});
