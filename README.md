# PokéCatch 跨平台实时辅助工具 (`v2.0.5`)

面向 [PokéCatch](https://pokecatch-online.app/) 的多端一体化修改与体验优化项目，以 `chrome/editor.js` 作为唯一核心源码，一键同步构建并发布到 **Chrome 浏览器扩展**、**iPhone 官方 PWA（Surge 在线更新模块）**、**iOS Scripting 真全屏版** 以及 **Safari 用户脚本**。

---

## 核心特性

### 1. 稳定高倍速与防卡顿
- **原生外观倍速栏**：提供 `×5 / ×8 / ×10` 三档倍速，与游戏自带 `×1 / ×3` 互斥高亮；启动期扩容 Adventure 令牌桶，避免高倍速抖动掉速。
- **手机端防卡顿**：零高频轮询、MutationObserver 事件驱动，移动端高倍速自动通过游戏官方 `Perf` 接口精简高开销特效，停用即还原。
- **后台持续推图**：Chrome 切标签页或最小化时通过无声 Keepalive + 无头推图保持进度不断连（不篡改系统时钟/计时器）。

### 2. 战斗与必闪 / 100% 必捕（全免刷新实时开关）
- **一击必杀 / 自动下一关**：自动跳过徽章与捕获图鉴卡，新地区自动开启全图循环。
- **普通野外**：普通野外必闪、普通野外必捕 100%（兼容群体战与定点静态怪）。
- **徘徊精灵（游走神兽）**：独立「徘徊精灵必闪」与「徘徊精灵必捕 100%」开关，实时状态回显。
- **传说副本 & 异色团体战**：传说首领必闪、传说副本 100% 必捕（失败补收）、**异色团体战 100% 必捕**（即时触发大师球保底，首球必中）。

### 3. 精灵、资源与收集解锁
- **添加精灵**：支持中文名 / 图鉴编号实时打字搜索、即时候选列表、普通 / `★ 闪光` 切换与自定义等级，免刷新直接入库并录入图鉴。
- **调整等级 / 培育屋秒孵**：按「当前队伍 → 当前地区仓库 → 其他地区仓库」中文分组；支持培育屋蛋一键就绪。
- **自定义金币 / 碎片 / 无限树果**：实时修改并支持一键撤销。
- **收集与解锁整合包**：可按需勾选补齐各地区收集与解锁道具（含全化石）、收集/计数任务（玛纳菲/哲尔尼亚斯孵蛋、亚克诺姆、伊裴尔塔尔、精英挑战）、6 扇石碑门、29 种进化道具、卡洛斯全部 Mega 进化石；支持现象/群体战 100% 与昼夜/天气/季节强制切换。

### 4. 界面美化与移动端专项优化
- **4 大模块卡片总览 + 修改记忆**：暗夜霓虹 UI、滑动开关、自动记住各模块上次修改记录并支持一键直达。
- **手机横屏全视野布局适配**：针对手机横屏矮屏自动紧凑顶栏、单行侧栏菜单与完整图标、缩小顶部通知条与精灵卡片，完整同屏显示 6 只出战、战斗框与倍速栏（可在「任务与环境」随时开关）。
- **iOS 输入防放大**：手机端输入框统一 `16px` + `visualViewport` 视口跟踪，解决输入结束后画面放大找不到退出键的问题。

---

## 各平台安装方式

### 方式一：iPhone 官方主屏幕 App（Surge 在线更新，推荐）
1. 确保 Surge 已开启 **MitM** 与 **脚本**，并已在 iOS「设置 → 通用 → 关于本机 → 证书信任设置」信任 Surge CA 证书。
2. 在 Surge **模块** 页面点右上角 `+` → **从 URL 安装**，粘贴永久地址（只需输入一次）：
   ```text
   https://raw.githubusercontent.com/beaulooooooo/pokecatch-surge/main/PokeCatch-x8.sgmodule
   ```
3. 启用模块后，上滑划掉后台的官方 PokéCatch 应用再重新打开即可。
4. **后续一键更新**：打开 Surge → 模块 → 长按 **「PokeCatch x8 实时修改」** → 点击 **「更新」**，然后重开官方 App。

> 也提供局域网离线更新服务脚本，见 [`iphone/surge/`](./iphone/surge/)。

### 方式二：Chrome / Edge 浏览器扩展
1. 下载或克隆本仓库，打开 `chrome://extensions/` 并开启右上角 **开发者模式**。
2. 点击 **加载已解压的扩展程序**，选择仓库内的 [`chrome/`](./chrome/) 目录。
3. 打开或刷新 `https://pokecatch-online.app/` 即可看到右侧悬浮控制球。

### 方式三：iPhone Scripting App 真全屏模式
1. 将 [`iphone/PokeCatch-Fullscreen.scripting`](./iphone/PokeCatch-Fullscreen.scripting) 发送到 iPhone 并用 **Scripting** 打开导入（源码位于 [`iphone/scripting/`](./iphone/scripting/)）。
2. 在 Scripting 中运行即可进入无地址栏真全屏模式。

### 方式四：iPhone Safari 用户脚本
将 [`iphone/PokeCatch-iPhone-Fullscreen.user.js`](./iphone/PokeCatch-iPhone-Fullscreen.user.js) 导入 Stay / Userscripts / Scripting Safari 扩展并启用。

---

## 目录结构

```text
pokecatch-surge/
├── PokeCatch-x8.sgmodule                # Surge GitHub 在线更新模块（根目录固定入口）
├── pokecatch_surge_inject.js            # Surge 官方 PWA 注入脚本
├── package.json                         # 构建与校验命令
├── chrome/                              # Chrome MV3 扩展源码
│   ├── editor.js                        # 核心修改引擎（单一事实来源）
│   ├── manifest.json / bridge.js
│   ├── popup.html / popup.js / popup.css
│   └── icons/
├── iphone/
│   ├── PokeCatch-iPhone-Fullscreen.user.js
│   ├── PokeCatch-Fullscreen.scripting
│   ├── scripting/                       # iOS Scripting 源码 (index.tsx / script.json)
│   └── surge/                           # 局域网离线更新服务与 Surge 模块
└── scripts/
    ├── build.js                         # 从 chrome/editor.js 一键生成全端产物
    └── check.js                         # 语法与版本一致性校验
```

## 本地构建与校验

修改 [`chrome/editor.js`](./chrome/editor.js) 后，在项目根目录执行：

```bash
npm run build
npm run check
```

即可自动同步生成根目录 Surge 在线更新文件、`iphone/surge/`、`iphone/scripting/` 与 `iphone/PokeCatch-iPhone-Fullscreen.user.js`，推送到 `main` 后 Surge 即可直接点击更新。
