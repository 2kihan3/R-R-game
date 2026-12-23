/** 浏览器入口：注入 DOM 适配，支持 ?seed= 固定随机序列，?debug 暴露调参钩子。 */
import { createApp } from '../shell/app.ts';
import { createWebPlatform } from '../platform/web.ts';

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const fixedSeed = params.has('seed') && Number.isFinite(seedParam) ? seedParam >>> 0 : undefined;

const app = createApp(createWebPlatform(), { fixedSeed });
app.start();

if (params.has('debug')) {
  (window as unknown as { __rrtd: typeof app.debug }).__rrtd = app.debug;
}
