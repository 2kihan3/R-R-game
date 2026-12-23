/**
 * 三端构建：web（静态目录）、wechat / douyin（小游戏 IIFE 单包 + 平台配置）。
 * 用法：node scripts/build.mjs [web] [wechat] [douyin]，不带参数则全部构建。
 */
import * as esbuild from 'esbuild';
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const targets = ['web', 'wechat', 'douyin'];
const requested = process.argv.slice(2).filter((t) => targets.includes(t));
const list = requested.length > 0 ? requested : targets;

async function hasAssets(dir) {
  const entries = await readdir(dir).catch(() => []);
  // 只有 .gitkeep 之类的占位文件时视为空目录。
  return entries.some((name) => !name.startsWith('.'));
}

async function buildOne(target) {
  const outdir = path.join(dist, target);
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });

  const t0 = Date.now();
  const result = await esbuild.build({
    entryPoints: [path.join(root, 'src', 'entries', `${target}.ts`)],
    bundle: true,
    minify: true,
    sourcemap: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2017'],
    outfile: path.join(outdir, 'game.js'),
    metafile: true,
    logLevel: 'warning',
  });
  const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0;

  // 资源目录有内容就一并拷贝（当前为空，音频与美术接入后放这里）。
  const assets = path.join(root, 'assets');
  if (await hasAssets(assets)) await cp(assets, outdir, { recursive: true });

  if (target === 'web') {
    await cp(path.join(root, 'index.html'), path.join(outdir, 'index.html'));
  } else {
    await cp(path.join(root, 'platform-files', target), outdir, { recursive: true });
  }
  console.log(`  ${target.padEnd(8)} dist/${target}/  game.js ${(bytes / 1024).toFixed(1)} KB  ${Date.now() - t0} ms`);
}

console.log(`构建 ${list.join(' / ')}`);
for (const t of list) await buildOne(t);
