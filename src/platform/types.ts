/**
 * 薄平台接口。只管画布、帧调度、触控、前后台、存储和日志，
 * 战斗与渲染代码通过它接触设备，不直接引用 DOM 或 wx / tt。
 */

export type PlatformId = 'web' | 'wechat' | 'douyin';

export interface PlatformCanvas {
  width: number;
  height: number;
  getContext(id: '2d'): CanvasRenderingContext2D | null;
}

/** 设备像素尺寸相关的视口信息，长度单位为 CSS 像素。 */
export interface Viewport {
  width: number;
  height: number;
  /** 已设上限的渲染像素比。 */
  pixelRatio: number;
  /** 系统安全区内边距（刘海、home 条）。 */
  insets: { top: number; bottom: number; left: number; right: number };
}

export type PointerKind = 'down' | 'up' | 'cancel';

/** 音效提示名。素材未接入时由 NullAudio 接住。 */
export type AudioCue =
  | 'hit'
  | 'solo'
  | 'kill'
  | 'mark'
  | 'slow'
  | 'drum'
  | 'buff'
  | 'stageHit'
  | 'waveClear'
  | 'cardChosen'
  | 'win'
  | 'lose'
  | 'click';

export interface AudioEngine {
  setMuted(muted: boolean): void;
  play(cue: AudioCue): void;
}

/**
 * 读存储的结果。ok:false 表示读不出来（隐私模式、权限、容量），
 * 和「没有存档」（value 为 null）是两回事，存档逻辑要分开处理。
 */
export type StorageRead = { ok: true; value: string | null } | { ok: false };

export interface PlatformStorage {
  get(key: string): StorageRead;
  /** 返回是否写入成功。 */
  set(key: string, value: string): boolean;
}

/** 语义控件：和画布上的命中区一一对应，供键盘和读屏使用。坐标是逻辑单位。 */
export interface A11yControl {
  id: string;
  label: string;
  rect: { x: number; y: number; w: number; h: number };
  disabled?: boolean;
}

export interface A11yLayer {
  /** 逻辑坐标到 CSS 像素的换算，随视口变化时更新。 */
  setLayout(scale: number, ox: number, oy: number): void;
  /** 每帧同步控件。内容没变时不会碰 DOM。 */
  sync(controls: readonly A11yControl[], onActivate: (id: string) => void): void;
  /** 当前键盘焦点所在的控件 id，没有则返回 null。 */
  focusedId(): string | null;
}

export interface Platform {
  readonly id: PlatformId;
  readonly canvas: PlatformCanvas;
  readonly audio: AudioEngine;
  /** 离屏画布，用于预烘焙精灵。不提供时精灵退回逐格绘制。 */
  createOffscreenCanvas?(): PlatformCanvas | null;
  /** 注册帧回调，参数为平台时间戳（毫秒）。 */
  onFrame(cb: (nowMs: number) => void): void;
  /** 触控坐标为相对画布左上角的 CSS 像素。 */
  onPointer(cb: (kind: PointerKind, x: number, y: number) => void): void;
  onVisibility(cb: (visible: boolean) => void): void;
  onResize(cb: () => void): void;
  getViewport(): Viewport;
  storage: PlatformStorage;
  /** 其他标签页改了存储时回调（仅 Web），用来发现旧档。 */
  onStorageChange?(cb: (key: string) => void): void;
  /** 键盘可达的语义控件层（仅 Web）。 */
  readonly a11y?: A11yLayer;
  log(...args: unknown[]): void;
}

/** 空音频实现：只记录静音状态，不发声。 */
export class NullAudio implements AudioEngine {
  muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  play(_cue: AudioCue): void {
    // 素材接入后替换为真实实现。
  }
}

/** 渲染像素比上限，兼顾清晰度和低端机性能。 */
export const MAX_PIXEL_RATIO = 2;

/** 触控命中区的最小边长，单位 CSS 像素。 */
export const MIN_TOUCH_PX = 44;
