/**
 * 浏览器适配器：DOM Canvas、Pointer Events、页面可见性、localStorage。
 */
import { createA11yLayer } from './a11y.ts';
import { MAX_PIXEL_RATIO, NullAudio } from './types.ts';
import type { Platform, PlatformCanvas, Viewport } from './types.ts';

export function createWebPlatform(): Platform {
  let canvas = document.querySelector<HTMLCanvasElement>('canvas#game');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'game';
    document.body.appendChild(canvas);
  }

  const measure = (): Viewport => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    // 安全区通过 CSS 自定义属性读取，见 index.html 的 :root。
    const cs = getComputedStyle(document.documentElement);
    const px = (name: string) => parseFloat(cs.getPropertyValue(name)) || 0;
    return {
      width,
      height,
      pixelRatio,
      insets: { top: px('--sat'), bottom: px('--sab'), left: px('--sal'), right: px('--sar') },
    };
  };

  const apply = (): Viewport => {
    const v = measure();
    canvas.width = Math.round(v.width * v.pixelRatio);
    canvas.height = Math.round(v.height * v.pixelRatio);
    canvas.style.width = `${v.width}px`;
    canvas.style.height = `${v.height}px`;
    return v;
  };

  let viewport = apply();

  return {
    id: 'web',
    canvas: canvas as unknown as PlatformCanvas,
    audio: new NullAudio(),
    onFrame(cb) {
      const loop = (now: number) => {
        cb(now);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    },
    onPointer(cb) {
      const toLocal = (kind: 'down' | 'up' | 'cancel', e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        cb(kind, e.clientX - r.left, e.clientY - r.top);
      };
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        // 触屏和鼠标操作后收起键盘焦点框。
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // 个别浏览器不支持指针捕获，忽略即可。
        }
        toLocal('down', e);
      });
      canvas.addEventListener('pointerup', (e) => {
        e.preventDefault();
        toLocal('up', e);
      });
      canvas.addEventListener('pointercancel', (e) => toLocal('cancel', e));
      // 阻止 iOS 旧版的双击缩放和长按菜单。
      canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    },
    onVisibility(cb) {
      document.addEventListener('visibilitychange', () => cb(document.visibilityState === 'visible'));
    },
    onStorageChange(cb) {
      window.addEventListener('storage', (e) => cb(e.key ?? ''));
    },
    onResize(cb) {
      const handler = () => {
        viewport = apply();
        cb();
      };
      window.addEventListener('resize', handler);
      window.addEventListener('orientationchange', handler);
      // iOS 地址栏收放不一定触发 resize，visualViewport 更可靠。
      window.visualViewport?.addEventListener('resize', handler);
    },
    getViewport() {
      return viewport;
    },
    createOffscreenCanvas() {
      const c = document.createElement('canvas');
      return c as unknown as PlatformCanvas;
    },
    a11y: createA11yLayer(canvas),
    storage: {
      get(key) {
        try {
          return { ok: true, value: window.localStorage.getItem(key) };
        } catch {
          // 隐私模式或禁用站点数据时 localStorage 会抛错。
          return { ok: false };
        }
      },
      set(key, value) {
        try {
          window.localStorage.setItem(key, value);
          return true;
        } catch {
          // 存不了（空间满或被禁用），由调用方决定怎么提示。
          return false;
        }
      },
    },
    log(...args) {
      console.log('[rrtd]', ...args);
    },
  };
}
