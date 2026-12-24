# gflow-panel

[English](./README.md) | **简体中文**

为 [gflow-cli](https://github.com/ffroliva/gflow-cli)（Google Flow）打造的 **Antigravity MCP App** 侧边栏图形化账号面板与多账号自动切号工具包。

无需离开 Antigravity 工作区，即可直观查看所有已登录 Google Flow 账号的剩余积分、近 24 小时生图次数、实时任务与锁定状态，并通过图形化按钮一键切换默认账号、解锁残留锁、无感续期和添加新账号。

> **免责声明与致谢**：本项目是面向 Antigravity 的独立开源 UI 插件（MIT），运行时仅**调用**用户本机安装的 [`gflow-cli`](https://github.com/ffroliva/gflow-cli)（MIT）命令行工具，**不包含** `gflow-cli` 的任何源码，也与 Google 及 `gflow-cli` 官方无隶属关系。

<p align="center">
  <img src="./docs/preview-zh-dark.png" alt="gflow-panel 预览（中文，暗色模式）" width="420" />
</p>

## 核心功能

- **秒开概览（打开不启动浏览器）**：打开面板仅读取本地缓存积分和 `gflow auth list --json`，只有手动点击「刷新 / 刷新全部」时才会连接 Google Flow 读取实时余额。
- **重置时间倒计时追踪**：
  - **生图 24 小时配额池重置（全自动）**：读取 `gflow data usage --json`（纯本地目录，零浏览器启动），自动展示各模型池（如 *Nano Banana 2.1 & 2 Lite*、*Nano Banana 3*）的已生成张数、剩余倒计时与预计重置时刻。
  - **视频积分月度重置日（支持自定义）**：由于 Google Flow 余额接口不返回订阅账单日，点击每行的「设月度重置日」（1–31）即可持久化记录并自动计算下次重置日期与剩余天数。
- **12 周使用情况热力图**：读取本地 `gflow.db` 统计近 12 周每日成功的生图与生视频次数，支持按全部/单个账号筛选、悬停/点击格子查看当日明细以及一键折叠。
- **图形化切换账号**：点击任意账号行的「切换使用」或右上角「切到最高」，立即执行 `gflow auth use <profile>`，MCP 与终端 CLI 同步生效。
- **智能任务与锁状态诊断**：
  - **任务中（`任务中 · i2v`）**：自动读取 `gflow.db` 中正在执行的 `processing`/`queued` 任务，不再误报登录失效；行内提供「等完刷新」并每 8 秒自动轮询直到结束。
  - **残留锁占用（`已锁定`）**：自动检测残留的专属 Chrome 进程与 `SingletonLock` 锁文件，点「一键解锁」即可安全清理并立刻刷新积分（绝不会误关你的普通 Chrome 或 `gflow mcp run`）。
  - **强制解锁（二次确认）**：任务运行中如需强行中止，可在 `⋯` 维护菜单内二次确认后执行。
- **续期、重登与新增账号**：
  - **无感续期**：调用 `gflow auth renew --profile <name>` 静默刷新会话，无需重新输密码。
  - **重新登录 / `+ 账号`**：直接弹出 Chrome 窗口重新登录过期账号或添加新账号。
- **中英双语 UI（`中文 / EN`）**：自动跟随宿主语言，并支持在标题栏一键切换中英文。
- **自适应明暗主题**：自动适配 Antigravity 主题变量，内置暗色模式兜底防白闪。
- **内置多账号自动切号套件**：包含 `skills/gflow-multi-account`（全局 Skill + `gflow_auto.py` 终端脚本），严格区分 `charged: yes/maybe`，避免重复扣费。

## 前置条件

1. 已安装 **[gflow-cli](https://github.com/ffroliva/gflow-cli)** 并至少登录过一个账号：
   ```bash
   uv tool install gflow-cli
   uv tool run --from gflow-cli playwright install chromium
   gflow auth login --browser chrome
   ```
2. **Node.js 18+**（用于运行 `server.mjs` 与打包单文件面板）。
3. **Antigravity**（支持 MCP Apps 的 `aux_pane` 与 `global` 入口）。

## 安装方式

将本仓库克隆到 Antigravity 全局插件目录并构建前端单文件：

```bash
git clone https://github.com/luoxiaolu1121/gflow-panel.git ~/.gemini/config/plugins/gflow-panel
cd ~/.gemini/config/plugins/gflow-panel
npm install
npm run build
```

> Windows（PowerShell）用户请克隆到 `$env:USERPROFILE\.gemini\config\plugins\gflow-panel`。

Antigravity 会自动发现 `~/.gemini/config/plugins/` 下的插件，可通过以下任意入口打开 **Flow Accounts**：
- 点击右侧辅助工作区标签栏的 **`+`** 菜单选择 **Flow Accounts**；
- 在左侧全局边栏直接打开；
- 在对话中让助手「打开 Google Flow 账号面板」。

## 代理与环境变量

本项目**不写死任何代理地址**，会自动继承环境变量中的 `GFLOW_CLI_BROWSER_PROXY`、`HTTPS_PROXY` 或 `HTTP_PROXY`。

如需通过本地代理访问 Google Flow，可在 `mcp_config.json` 中自行添加（端口按你的本地代理填写）：

```json
{
  "mcpServers": {
    "panel": {
      "command": "node",
      "args": ["${PLUGIN_ROOT}/server.mjs"],
      "env": {
        "GFLOW_PANEL_DATA_DIR": "${PLUGIN_DATA}",
        "GFLOW_CLI_BROWSER_PROXY": "http://127.0.0.1:7890"
      }
    }
  }
}
```

其他可选环境变量：
- `GFLOW_BIN`：显式指定 `gflow` 可执行文件路径。
- `GFLOW_CLI_HOME`：显式指定 `gflow-cli` 数据目录。

## 终端多账号自动切号脚本

内置的 `skills/gflow-multi-account/scripts/gflow_auto.py` 会在未传 `--profiles` 时自动通过 `gflow auth list --json` 发现所有已登录账号（默认账号排最前），仅在明确未扣费的限流、配额耗尽、积分不足或会话过期时切到下一个账号：

```bash
./skills/gflow-multi-account/scripts/gflow_auto.py image t2i "a sunlit studio desk" --aspect 16:9
./skills/gflow-multi-account/scripts/gflow_auto.py video t2v "slow dolly shot through pine trees" --aspect 16:9
./skills/gflow-multi-account/scripts/gflow_auto.py --profiles studio-main,team-backup image t2i "a paper lantern"
```

## 本地开发

```bash
npm run build   # 将 src/app.ts + src/template.html 打包为 dist/app.html 并通过 vm.Script 校验语法
```

服务端每次 `resources/read` 都会动态读取 `dist/app.html`，修改 UI 并重新构建后，关闭并重开面板标签即可生效。

## 许可证

[MIT](./LICENSE)
