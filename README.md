# 摇滚肉鸽塔防

竖屏单屏的摇滚肉鸽塔防。乐队在舞台固定站位自动演奏，怪物从上方冲向舞台；每清空一波三选一强化，守住六波算赢，舞台耐久归零算输。

局外有闯关和养成：4 关、10 名乐手、5 种曲风。招募新的乐手、升级、换人，同曲风上阵两人激活羁绊，都从下一局生效。

TypeScript + 原生 Canvas 2D + esbuild，没有运行时依赖。规则与数值、应用壳、渲染、平台四层分开，同一套代码构建出 H5、微信小游戏、抖音小游戏三个目标。

## 运行

```bash
npm install
npm run dev
```

终端会打印两个地址：`localhost` 给本机，另一个是局域网地址，手机连同一个 Wi-Fi 打开即可试玩。改动源码后页面自动刷新。

地址栏参数：

| 参数 | 作用 |
|---|---|
| `?seed=123` | 固定随机序列。同一个 seed 下选卡、鼓手发放和招募结果完全一致，用来复现和对比。 |
| `?debug=1` | 在 `window.__rrtd` 暴露调试钩子，见下文。 |

调试钩子：`state()` 读对局，`view()` 读当前页面，`profile()` 读档案，`storeState()` 读存档状态，`receipt()` 读结算凭证，`hits()` 读当前全部可点区域，`layout()` 读缩放，`advance(秒)` 不渲染地快进（遇到选卡会停下）。

## 构建与测试

```bash
npm run typecheck   # tsc --noEmit，另有一份只编译 src/game 且不带 DOM 的配置
npm test            # node --test，规则层和档案仓库的单测
npm run build       # 三端一起
npm run build:web   # dist/web，静态目录，可自托管
npm run build:wechat
npm run build:douyin
```

## 调参

角色、曲风、关卡和波次在 `src/game/content.ts`，卡牌效果、升级、羁绊和奖励规则在 `src/game/config.ts`。卡面文案从同一份配置取数，改数值时文字会跟着变。

先跑模拟再上手玩，几秒钟就能看一个改动的效果：

```bash
npm run simulate -- --stage all --seeds 100
# 换阵容和等级：五个席位依次是主音、节奏、Bass、鼓、特殊乐器
npm run simulate -- --stage 4 --level 3 --lineup tieshou,shaxian,huisheng,zhongpai,maobian
# 临时覆盖数值，不改源码
npm run simulate -- --stage 1 --set enemy.elite.hp=520 --set char.liexian.damage=16 --stage-hp 120
# 临时替换某一波的出怪表，对照编排；可以写多组 --wave / --spawns
npm run simulate -- --stage 2 --wave 6 --spawns "0:4:0.3:fast:left:6+0:4:0.3:fast:right:6+5:5:0.3:normal:left:8+5:5:0.3:normal:right:8"
# 每个策略在每一波的平均承伤
npm run simulate -- --stage 3 --per-wave
```

`--spawns` 每段是 `起点:数量:间隔:种类:车道[:左右错位]`，多段用 `+` 连接。输出六种选牌策略的通关率、用时、剩余耐久和失败所在的波。

单局追踪看某一波里每只怪的出场、到台和离场时间：

```bash
node scripts/trace-wave.ts --stage 2 --wave 6 --seed 3 --strategy 范围控场 --level 1 --timeline
```

## 目录

```text
src/
  game/       规则与数值：类型、内容表、配置、战斗快照、卡牌、对局、档案、领域动作。不碰 DOM、画布和平台全局对象
  shell/      应用壳：档案仓库（读档、故障态、提交、旧档检测）、视图路由、主循环
  render/     Canvas 页面：大厅各页、战斗画面与叠层、命中区、精灵、特效
  platform/   薄平台接口，web 适配（含键盘可达的语义控件层），微信 / 抖音共用适配器
  entries/    三个入口，只做适配注入
scripts/      dev、build、simulate、trace-wave
platform-files/  微信和抖音的 game.json 与工程配置模板
assets/       预留，当前为空
dist/         构建产物，不进版本管理
```

逻辑坐标 360 × 640，等比缩放并居中到安全区内。固定步长每秒 60 步，每帧最多补 5 步。

几条贯穿全局的约定：

- **战斗快照。** 开局时把阵容、等级、羁绊、关卡敌人和波次写成整局只读的配置，养成和换阵只影响下一局。
- **局外改动。** 招募、升级、换人、选关、开局、结算都走同一条路：先在当前档案上计算，保存成功后才生效。任一步失败都不留痕迹，界面拿到原因再提示。
- **存档。** 存在 `rrtd.profile`。读不出来、内容损坏、版本更新三种情况都保留原存档，玩家可以不读不写先玩一局，或二次确认后重开。别的标签页写过之后，本页会拒绝提交并提示重载。
- **对局。** 开局登记、结算销账，按 runId 只结算一次。主动退出或中途刷新都按中断处理，不发奖励。

## 小游戏端

`dist/wechat`、`dist/douyin` 各自是一个可直接导入开发者工具的工程目录（`game.js` + `game.json` + `project.config.json`）。`project.config.json` 里的 `appid` 目前是占位的 `touristappid`，导入后换成真实 AppID。

## 当前状态

- 音频未接入。音频接口、静音开关和偏好持久化都在，实现是空发声的 `NullAudio`，素材放进 `assets/` 后替换即可。
- 美术是占位：乐手和怪物用像素组画，图标用路径画。接口已预留贴图替换。
- 小游戏端只完成了构建，没有在开发者工具和真机上验证过。
- 「范围控场」选法在确认的卡牌数值下偏弱，连成团的怪群也不占优。这是数值结构的问题，待方案侧决定，数值没有擅自改动。
