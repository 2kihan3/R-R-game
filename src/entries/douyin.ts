/** 抖音小游戏入口：注入 tt 适配。 */
import { createApp } from '../shell/app.ts';
import { createMiniGamePlatform } from '../platform/mini.ts';
import type { MiniGameApi } from '../platform/mini.ts';

declare const tt: MiniGameApi;

createApp(createMiniGamePlatform(tt, 'douyin')).start();
