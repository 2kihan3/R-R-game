/** 微信小游戏入口：注入 wx 适配。 */
import { createApp } from '../shell/app.ts';
import { createMiniGamePlatform } from '../platform/mini.ts';
import type { MiniGameApi } from '../platform/mini.ts';

// 小游戏运行时没有官方类型的 npm 依赖，这里按适配器需要的形状声明。
declare const wx: MiniGameApi;

createApp(createMiniGamePlatform(wx, 'wechat')).start();
