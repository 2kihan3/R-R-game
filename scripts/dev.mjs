/**
 * 开发预览：监听改动 + 静态服务，默认监听所有网卡，方便手机在同一局域网内试玩。
 * 用法：node scripts/dev.mjs [--port 5173]
 */
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outdir = path.join(root, 'dist', 'web');

const portArg = process.argv.indexOf('--port');
const port = portArg > 0 ? Number(process.argv[portArg + 1]) : 5173;

await mkdir(outdir, { recursive: true });

// 开发页多挂一段 esbuild 的变更事件，改代码后自动刷新。生产页没有这段。
const html = await readFile(path.join(root, 'index.html'), 'utf8');
await writeFile(
  path.join(outdir, 'index.html'),
  html.replace(
    '</body>',
    "<script>new EventSource('/esbuild').addEventListener('change', () => location.reload());</script></body>",
  ),
);

const ctx = await esbuild.context({
  entryPoints: [path.join(root, 'src', 'entries', 'web.ts')],
  bundle: true,
  sourcemap: true,
  format: 'iife',
  target: ['es2017'],
  outfile: path.join(outdir, 'game.js'),
  logLevel: 'warning',
});

await ctx.watch();
const { port: actual } = await ctx.serve({ servedir: outdir, host: '0.0.0.0', port });

console.log('');
console.log('  本机   http://localhost:' + actual);
for (const list of Object.values(os.networkInterfaces())) {
  for (const net of list ?? []) {
    if (net.family === 'IPv4' && !net.internal) {
      console.log('  手机   http://' + net.address + ':' + actual + '   （同一 Wi-Fi 下）');
    }
  }
}
console.log('');
