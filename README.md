<div align="center">

<img src="./docs/images/logo.png" width="112" height="112" alt="PokéCatch Kit Logo" style="border-radius: 24px;" />

# ⚡ PokéCatch Kit

**面向 [PokéCatch](https://pokecatch-online.app/) 的跨平台免刷新实时辅助工具箱**

稳定高倍速 · 全模式 100% 必闪必捕 · 收集解锁整合包 · 手机横屏全视野适配

<p>
  <a href="https://github.com/beaulooooooo/pokecatch-kit/releases"><img src="https://img.shields.io/badge/Version-v1.0.4-a9f57e?style=for-the-badge&logo=github&logoColor=0b1322&labelColor=132238" alt="Version v1.0.4" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3_扩展-5ee6a8?style=for-the-badge&logo=googlechrome&logoColor=0b1322&labelColor=132238" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/iPhone-Surge_在线更新-7cc4ff?style=for-the-badge&logo=apple&logoColor=0b1322&labelColor=132238" alt="iPhone Surge" />
  <img src="https://img.shields.io/badge/iOS-Scripting_全屏-ffd873?style=for-the-badge&logo=swift&logoColor=0b1322&labelColor=132238" alt="iOS Scripting" />
  <img src="https://img.shields.io/badge/Safari-用户脚本-ff8b7b?style=for-the-badge&logo=safari&logoColor=0b1322&labelColor=132238" alt="Safari Userscript" />
</p>

<p>
  <a href="#-界面预览">🖼️ 界面预览</a> •
  <a href="#-核心功能一览">✨ 核心功能</a> •
  <a href="#-快速安装指南">🚀 快速安装</a> •
  <a href="#-项目结构与构建">🛠️ 项目结构</a>
</p>

<br />

<img src="./docs/images/social-preview.jpg" width="100%" alt="PokéCatch Kit Banner" />

</div>

---

## 🖼️ 界面预览

> 全新 **暗夜霓虹 UI** · 4 大模块卡片总览 · iOS 风格滑动开关 · 修改记忆回显 · 全部操作**免刷新实时生效**

<div align="center">
  <img src="./docs/images/ui-showcase.png" width="100%" alt="PokéCatch Kit 插件界面预览" />
</div>

---

## ✨ 核心功能一览

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ 战斗与挂机</h3>
      <ul>
        <li><b>原生外观倍速栏</b>：内置 <code>×5 / ×8 / ×10</code> 三档稳定加速，与原生 <code>×1 / ×3</code> 互斥高亮；启动期扩容令牌桶，彻底消除抖动降速。</li>
        <li><b>一击必杀 & 自动推图</b>：敌方首次扣血直接击倒；自动跳过徽章与图鉴卡，新地区自动全图循环。</li>
        <li><b>后台持续推图</b>：Chrome 切标签/最小化保持 ×8 不断连（不篡改系统时钟与定时器）。</li>
        <li><b>普通野外必闪 / 必捕 100%</b>：兼容野生、群体战与定点静态怪。</li>
        <li><b>徘徊精灵必闪 / 必捕 100%</b>：游走神兽出场变闪光并 100% 捕获。</li>
        <li><b>传说副本 & 异色团体战 100%</b>：首领必闪必捕；团体战即时就绪大师球保底，首球 100% 必中。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎯 精灵与养成</h3>
      <ul>
        <li><b>添加精灵（免刷新入库）</b>：支持中文名 / 图鉴编号实时打字搜索、即时候选点击、<b>普通 / ★ 闪光</b>切换与自定义等级 <code>1–100</code>。</li>
        <li><b>培育屋蛋立即就绪</b>：玛纳菲、霏欧纳、燃烧虫等孵化中的蛋一键就绪，进培育屋直接孵化。</li>
        <li><b>智能分级调整等级</b>：自动按「当前队伍 → 当前地区仓库 → 其他地区仓库」中文分组，支持出战队 / 单只 / 全部一键调级。</li>
      </ul>
      <h3>🎒 资源与背包</h3>
      <ul>
        <li><b>自定义碎片 & 金币</b>：快捷档位 + 任意数值输入，实时写入并支持<b>一键实时撤销</b>。</li>
        <li><b>无限树果（12 种）</b>：库存自动维持在 <code>9,999+</code> 下限，不自动消耗。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🧭 任务与环境</h3>
      <ul>
        <li><b>收集与解锁整合包（5 项自由勾选）</b>：
          <br />① 当前地区收集与解锁道具（断牙、基格尔德细胞、灵魂、光明/黑暗石、现形镜、4 卡带、惩戒之壶、三宝珠、全化石）
          <br />② 全地区收集与计数任务（玛纳菲 20 蛋、哲尔尼亚斯 50 蛋、亚克诺姆 1,000 训练家、伊裴尔塔尔 30,000 击倒、精英挑战）
          <br />③ 一键开启 6 扇传说石碑门
          <br />④ 补齐 29 种进化与掉落道具 ×10
          <br />⑤ 一键补齐卡洛斯全部 Mega 进化石
        </li>
        <li><b>现象 / 群体战 100%</b>：合众现象怪与卡洛斯群体战（小碎钻）必出。</li>
        <li><b>昼夜 / 天气 / 季节强制切换</b>：实时切换清晨/白天/夜晚、全天气与春夏秋冬。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📱 移动端专项优化</h3>
      <ul>
        <li><b>手机横屏全视野布局适配</b>：横屏自动紧凑顶栏、单行侧栏菜单与完整图标、缩小顶部通知条与精灵卡片，6 只出战、战斗框与倍速栏完整同屏不裁切（可随时开关）。</li>
        <li><b>iOS 输入防放大</b>：移动端输入框统一 <code>16px</code> + <code>visualViewport</code> 实时贴合，彻底告别输入放大后找不到退出键的问题。</li>
        <li><b>高倍速防卡顿</b>：零高频轮询、MutationObserver 精准驱动，移动端开启高倍速自动精简高开销特效。</li>
        <li><b>重启/更新自动恢复</b>：退出游戏重进或更新插件版本后，自动记忆并恢复上次开启的全部开关、倍速与环境设置，无需重新逐一打开。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🚀 快速安装指南

### 🍎 方式一：iPhone 官方主屏幕 App（Surge 一键在线更新 · 推荐）

> 直接注入官方「添加到主屏幕」的 PokéCatch PWA，**保留原版登录态与云同步**，支持随时在线一键更新（5G / 电脑关机也能更新）。

1. 确保 Surge 已开启 **MitM** 与 **脚本**，并在 iOS `设置 → 通用 → 关于本机 → 证书信任设置` 中完全信任 Surge CA 证书。
2. 打开 Surge → **模块** → 右上角 `+` → **从 URL 安装**，粘贴永久地址（只需输入 1 次）：
   ```text
   https://raw.githubusercontent.com/beaulooooooo/pokecatch-kit/main/PokeCatch-x8.sgmodule
   ```
3. 勾选启用 **`PokéCatch Kit`**，上滑划掉后台的官方 PokéCatch 应用并重新打开即可看到浮钮与倍速栏。
4. **后续一键更新**：打开 Surge → 模块 → 长按 **`PokéCatch Kit`** → 点击 **「更新」**（内置版本戳，自动绕过缓存），然后重开官方 App。

<details>
<summary>🌐 <b>也支持局域网离线更新服务（点击展开）</b></summary>

本地脚本位于 [`iphone/surge/`](./iphone/surge/)：
- 双击 `后台静默启动更新服务.vbs`（无黑框后台常驻）或 `一键局域网安装到Surge.bat`。
- 在 Surge 从 URL 安装 `http://<电脑名>.local:8765/PokeCatch-x8.sgmodule` 即可。

</details>

---

### 🧩 方式二：Chrome / Edge 浏览器扩展

1. 下载或克隆本仓库：
   ```bash
   git clone https://github.com/beaulooooooo/pokecatch-kit.git
   ```
2. 打开浏览器扩展管理页 `chrome://extensions/`（Edge 为 `edge://extensions/`），开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择本仓库内的 [`chrome/`](./chrome/) 目录。
4. 打开或刷新 `https://pokecatch-online.app/`，右侧即出现悬浮控制球（快捷键 `Alt + Shift + P`）。

---

### 📱 方式三：iPhone Scripting 真全屏 / Safari 用户脚本

<details>
<summary>🎮 <b>Scripting App 真全屏 WebView（无地址栏）</b></summary>

1. 将 [`iphone/PokeCatch-Fullscreen.scripting`](./iphone/PokeCatch-Fullscreen.scripting) 发送到 iPhone（隔空投送 / 文件 App），选择用 **Scripting** 打开导入。
2. 点击运行即进入无地址栏真全屏模式（源码位于 [`iphone/scripting/`](./iphone/scripting/)）。

</details>

<details>
<summary>🧭 <b>Safari 扩展用户脚本（Stay / Userscripts / Scripting Safari）</b></summary>

1. 将 [`iphone/PokeCatch-iPhone-Fullscreen.user.js`](./iphone/PokeCatch-iPhone-Fullscreen.user.js) 导入你的 Safari 用户脚本扩展并启用。
2. 在 Safari 打开 `https://pokecatch-online.app/` 刷新即可生效。

</details>

---

## 🛠️ 项目结构与构建

以 [`chrome/editor.js`](./chrome/editor.js) 作为单一核心源码，修改后一条命令自动同步构建全部 4 端产物：

```text
pokecatch-kit/
├── PokeCatch-x8.sgmodule                # ⚡ Surge GitHub 永久在线更新模块入口
├── pokecatch_surge_inject.js            # ⚡ Surge 官方 PWA 注入脚本
├── package.json                         # 📦 项目元信息与脚本命令
├── docs/images/                         # 🖼️ Logo、Banner 与真实 UI 预览图
├── chrome/                              # 🧩 Chrome MV3 扩展源码
│   ├── editor.js                        #    核心修改引擎（单一事实来源）
│   ├── manifest.json / bridge.js
│   ├── popup.html / popup.js / popup.css
│   └── icons/
├── iphone/                              # 📱 iPhone 全平台交付产物
│   ├── PokeCatch-Fullscreen.scripting   #    Scripting 真全屏导入包
│   ├── PokeCatch-iPhone-Fullscreen.user.js
│   ├── scripting/                       #    Scripting 源码 (index.tsx / script.json)
│   └── surge/                           #    局域网更新服务与本地模块
└── scripts/
    ├── build.js                         # 🔨 一键同步构建全 4 端与在线更新模块
    └── check.js                         # ✅ 全文件语法与版本号一致性校验
```

### 本地构建与发布

```bash
# 1. 从 chrome/editor.js 同步生成全部 4 端产物（含自动版本戳）
node scripts/build.js

# 2. 校验所有 JS 语法、模块格式与多端版本号一致性
node scripts/check.js
```

---

<div align="center">

<sub>⚠️ 本项目仅用于个人单机体验研究与界面适配优化。请留意游戏规则与云同步风险，操作前建议自行备份存档。</sub>

</div>
