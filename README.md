# gflow-panel

**English** | [简体中文](./README.zh-CN.md)

An **Antigravity MCP App** side-pane panel and multi-account failover bundle for [gflow-cli](https://github.com/ffroliva/gflow-cli) (Google Flow).

Inspect all of your signed-in Google Flow profiles, monitor remaining Veo credits and 24-hour image counts, switch the active default profile with one click, and recover locked or expired profiles visually — without leaving the workspace.

> **Disclaimer & Attribution:** This is an independent MIT-licensed UI plugin built for Antigravity. It **calls** a user-installed [`gflow-cli`](https://github.com/ffroliva/gflow-cli) (MIT) executable at runtime and ships **zero** code from `gflow-cli`. Not affiliated with or endorsed by Google or `gflow-cli`.

<p align="center">
  <img src="./docs/preview-en-dark.png" alt="gflow-panel preview (English, dark mode)" width="420" />
</p>

## Features

- **Instant Credit Overview (Zero Browser Launches on Open):** Reads cached balances and `gflow auth list --json` immediately when opened. Launches a browser only when you click **Refresh** or **Refresh All**.
- **Quota & Credit Reset Tracking:**
  - **24h Image Pool Reset (Automatic):** Reads `gflow data usage --json` (local catalog, zero browser launch) to display each account's open image model pool (e.g. *Nano Banana 2.1 & 2 Lite*, *Nano Banana 3*) with live reset countdown and timestamp.
  - **Monthly Video Credit Reset Day (Configurable):** Because Google Flow's balance endpoint does not expose billing dates, click **Set reset day** on any profile (1–31) to track next refill date and days remaining.
- **12-Week Usage Heatmap:** Visualizes daily succeeded image & video generations from `gflow.db` in a collapsible calendar grid with per-profile filtering and click/hover day breakdown.
- **Visual Account Switching:** Click **Use** on any profile (or **Highest** in the header) to run `gflow auth use <profile>`, syncing both MCP and CLI immediately.
- **Smart Lock & Task Diagnostics:**
  - **Busy (`Busy · i2v`):** Detects active `processing`/`queued` jobs in `gflow.db` instead of falsely warning about sign-in failures. Offers **Wait & Refresh** and auto-polls until completion.
  - **Stale Lock (`Locked`):** Detects lingering profile-scoped Chrome processes or stale `SingletonLock` files. Click **Unlock** to clean them up safely and verify credits immediately (never touches your regular browser or `gflow mcp run`).
  - **Force Unlock (Guarded):** Available inside the `⋯` maintenance menu with inline confirmation when a task is still marked active.
- **Session Renewal & Sign-In:**
  - **Renew:** Runs headless `gflow auth renew --profile <name>` with no password prompt.
  - **Sign In / `+ Account`:** Pops open Chrome to re-authenticate an expired profile or add a brand-new account.
- **Bilingual UI (`EN / 中文`):** Automatically follows host locale and includes a one-click header toggle.
- **Adaptive Light & Dark Theme:** Inherits Antigravity theme tokens with native dark-mode fallback.
- **Included Multi-Account Failover Bundle:** Ships `skills/gflow-multi-account` (`SKILL.md` + `gflow_auto.py`) for safe cross-account failover that refuses to double-bill on `charged: yes/maybe`.

## Prerequisites

1. **[gflow-cli](https://github.com/ffroliva/gflow-cli)** installed and on `PATH` (or `~/.local/bin/gflow`):
   ```bash
   uv tool install gflow-cli
   uv tool run --from gflow-cli playwright install chromium
   gflow auth login --browser chrome
   ```
2. **Node.js 18+** (to run `server.mjs` and build the single-file UI bundle).
3. **Antigravity** (supports MCP Apps with `aux_pane` and `global` entrypoints).

## Installation

Clone this repository directly into your Antigravity global plugins directory and build the UI bundle:

```bash
git clone https://github.com/luoxiaolu1121/gflow-panel.git ~/.gemini/config/plugins/gflow-panel
cd ~/.gemini/config/plugins/gflow-panel
npm install
npm run build
```

> On Windows (PowerShell), clone into `$env:USERPROFILE\.gemini\config\plugins\gflow-panel`.

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/`. Open **Flow Accounts** from:
- The **`+`** menu in the right-hand auxiliary pane, or
- The left global sidebar, or
- Asking the agent: *"Open the Google Flow accounts panel"*.

## Proxy & Environment Variables

`gflow-panel` does **not** hardcode any proxy. It automatically inherits `GFLOW_CLI_BROWSER_PROXY`, `HTTPS_PROXY`, or `HTTP_PROXY` from your environment.

If you route Google Flow traffic through a local proxy, add it to `mcp_config.json`:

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

Optional overrides:
- `GFLOW_BIN`: explicit path to the `gflow` executable.
- `GFLOW_CLI_HOME`: explicit path to the `gflow-cli` data directory.

## Multi-Account Failover Script (CLI)

The bundled `skills/gflow-multi-account/scripts/gflow_auto.py` automatically discovers all signed-in profiles via `gflow auth list --json` (starting with the active default) and safely fails over to the next profile only on uncharged quota, credit, rate-limit, or expired-session errors:

```bash
./skills/gflow-multi-account/scripts/gflow_auto.py image t2i "a sunlit studio desk" --aspect 16:9
./skills/gflow-multi-account/scripts/gflow_auto.py video t2v "slow dolly shot through pine trees" --aspect 16:9
./skills/gflow-multi-account/scripts/gflow_auto.py --profiles studio-main,team-backup image t2i "a paper lantern"
```

## Development

```bash
npm run build   # Bundles src/app.ts + src/template.html -> dist/app.html and validates syntax via vm.Script
```

The server reads `dist/app.html` dynamically on every `resources/read`, so closing and reopening the panel tab picks up UI edits immediately.

## License

[MIT](./LICENSE)
