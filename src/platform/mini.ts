/**
 * 微信与抖音小游戏共用的适配器。两个平台的 Canvas、触控、前后台、存储接口形状一致，
 * 只差全局对象名，由入口把 wx 或 tt 传进来。
 */
import { MAX_PIXEL_RATIO, NullAudio } from './types.ts';
import type { Platform, PlatformCanvas, PlatformId, Viewport } from './types.ts';

export interface MiniWindowInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  safeArea?: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  screenWidth?: number;
  screenHeight?: number;
}

/** 适配器实际用到的接口子集。 */
export interface MiniGameApi {
  /** 第一次调用返回上屏主画布，之后是离屏画布。 */
  createCanvas(): PlatformCanvas;
  getWindowInfo?(): MiniWindowInfo;
  /** 旧基础库没有 getWindowInfo 时的回退。 */
  getSystemInfoSync(): MiniWindowInfo;
  onTouchStart(cb: (e: MiniTouchEvent) => void): void;
  onTouchEnd(cb: (e: MiniTouchEvent) => void): void;
  onTouchCancel(cb: (e: MiniTouchEvent) => void): void;
  onShow(cb: () => void): void;
  onHide(cb: () => void): void;
  onWindowResize?(cb: () => void): void;
  setKeepScreenOn?(opts: { keepScreenOn: boolean }): void;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: string): void;
}

export interface MiniTouchEvent {
  touches: { clientX: number; clientY: number }[];
  changedTouches: { clientX: number; clientY: number }[];
}

export function createMiniGamePlatform(api: MiniGameApi, id: PlatformId): Platform {
  // 第一次 createCanvas 返回的是屏幕上的主画布，之后才是离屏画布。
  const canvas = api.createCanvas();

  const windowInfo = (): MiniWindowInfo => (api.getWindowInfo ? api.getWindowInfo() : api.getSystemInfoSync());

  const measure = (): Viewport => {
    const info = windowInfo();
    const pixelRatio = Math.min(info.pixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.round(info.windowWidth * pixelRatio);
    canvas.height = Math.round(info.windowHeight * pixelRatio);
    const safe = info.safeArea;
    const insets = safe
      ? {
          top: Math.max(0, safe.top),
          bottom: Math.max(0, info.windowHeight - safe.bottom),
          left: Math.max(0, safe.left),
          right: Math.max(0, info.windowWidth - safe.left - safe.width),
        }
      : { top: 0, bottom: 0, left: 0, right: 0 };
    return { width: info.windowWidth, height: info.windowHeight, pixelRatio, insets };
  };

  let viewport = measure();
  api.setKeepScreenOn?.({ keepScreenOn: true });

  const firstTouch = (e: MiniTouchEvent) => e.touches[0] ?? e.changedTouches[0];

  return {
    id,
    canvas,
    audio: new NullAudio(),
    createOffscreenCanvas() {
      return api.createCanvas();
    },
    onFrame(cb) {
      const loop = (now: number) => {
        cb(now);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    },
    onPointer(cb) {
      api.onTouchStart((e) => {
        const t = firstTouch(e);
        if (t) cb('down', t.clientX, t.clientY);
      });
      api.onTouchEnd((e) => {
        const t = e.changedTouches[0];
        if (t) cb('up', t.clientX, t.clientY);
      });
      api.onTouchCancel((e) => {
        const t = e.changedTouches[0];
        if (t) cb('cancel', t.clientX, t.clientY);
      });
    },
    onVisibility(cb) {
      api.onShow(() => cb(true));
      api.onHide(() => cb(false));
    },
    onResize(cb) {
      if (api.onWindowResize) {
        api.onWindowResize(() => {
          viewport = measure();
          cb();
        });
      }
    },
    getViewport() {
      return viewport;
    },
    storage: {
      get(key) {
        try {
          const v = api.getStorageSync(key);
          // 小游戏端没有存档时返回空串或空值，抛错才算读不出来。
          return { ok: true, value: typeof v === 'string' && v !== '' ? v : null };
        } catch {
          return { ok: false };
        }
      },
      set(key, value) {
        try {
          api.setStorageSync(key, value);
          return true;
        } catch {
          return false;
        }
      },
    },
    log(...args) {
      console.log('[rrtd]', ...args);
    },
  };
}
