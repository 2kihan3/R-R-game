import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, nextFloat, nextInt, shuffleInPlace } from './rng.ts';

test('相同 seed 产生相同序列', () => {
  const a = createRng(20261222);
  const b = createRng(20261222);
  for (let i = 0; i < 100; i++) {
    assert.equal(nextFloat(a), nextFloat(b));
  }
});

test('不同 seed 序列不同', () => {
  const a = createRng(1);
  const b = createRng(2);
  const seqA = Array.from({ length: 10 }, () => nextFloat(a));
  const seqB = Array.from({ length: 10 }, () => nextFloat(b));
  assert.notDeepEqual(seqA, seqB);
});

test('nextFloat 落在 [0, 1)，nextInt 落在 [0, n)', () => {
  const rng = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const f = nextFloat(rng);
    assert.ok(f >= 0 && f < 1);
    const n = nextInt(rng, 4);
    assert.ok(Number.isInteger(n) && n >= 0 && n < 4);
  }
});

test('nextInt 四个取值都能出现（鼓手等概率抽人依赖这一点）', () => {
  const rng = createRng(99);
  const seen = new Set<number>();
  for (let i = 0; i < 400; i++) seen.add(nextInt(rng, 4));
  assert.equal(seen.size, 4);
});

test('shuffleInPlace 不丢元素且结果可复现', () => {
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = shuffleInPlace(createRng(5), [...src]);
  const b = shuffleInPlace(createRng(5), [...src]);
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort((x, y) => x - y), src);
});
