/**
 * Web 无障碍层：在画布上盖一层透明的原生按钮，位置和标签每帧跟随 Canvas 命中区。
 * 键盘 Tab / Enter 走这一层；指针事件全部穿透回画布，触屏和鼠标的行为不变。
 */
import type { A11yControl, A11yLayer } from './types.ts';

function describe(c: A11yControl): string {
  const r = c.rect;
  return [c.id, c.label, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h), c.disabled ? 1 : 0].join(' ');
}

export function createA11yLayer(canvas: HTMLCanvasElement): A11yLayer {
  const root = document.createElement('div');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', '游戏操作');
  // 样式写在脚本里，开发页和生产页都不用改 HTML。
  Object.assign(root.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  canvas.parentElement?.appendChild(root);

  let scale = 1;
  let ox = 0;
  let oy = 0;
  let activate: ((id: string) => void) | null = null;
  let lastKey = '';
  const buttons = new Map<string, HTMLButtonElement>();

  return {
    setLayout(s, x, y) {
      scale = s;
      ox = x;
      oy = y;
      lastKey = '';
    },

    sync(controls, onActivate) {
      activate = onActivate;
      const key = `${scale.toFixed(4)}|${ox.toFixed(1)}|${oy.toFixed(1)}|` + controls.map(describe).join(';');
      if (key === lastKey) return;
      lastKey = key;

      const seen = new Set<string>();
      for (const c of controls) {
        seen.add(c.id);
        let b = buttons.get(c.id);
        if (!b) {
          b = document.createElement('button');
          b.type = 'button';
          const id = c.id;
          b.addEventListener('click', () => activate?.(id));
          Object.assign(b.style, {
            position: 'absolute',
            left: '0',
            top: '0',
            margin: '0',
            padding: '0',
            border: '0',
            opacity: '0',
            background: 'transparent',
            color: 'transparent',
            font: 'inherit',
            pointerEvents: 'none',
          });
          root.appendChild(b);
          buttons.set(c.id, b);
        }
        b.textContent = c.label;
        if (c.disabled) b.setAttribute('aria-disabled', 'true');
        else b.removeAttribute('aria-disabled');
        b.style.transform = `translate(${(ox + c.rect.x * scale).toFixed(2)}px, ${(oy + c.rect.y * scale).toFixed(2)}px)`;
        b.style.width = `${(c.rect.w * scale).toFixed(2)}px`;
        b.style.height = `${(c.rect.h * scale).toFixed(2)}px`;
      }
      for (const [id, b] of buttons) {
        if (seen.has(id)) continue;
        b.remove();
        buttons.delete(id);
      }
    },

    focusedId() {
      const el = document.activeElement;
      if (!el || el.parentElement !== root) return null;
      for (const [id, b] of buttons) if (b === el) return id;
      return null;
    },
  };
}
