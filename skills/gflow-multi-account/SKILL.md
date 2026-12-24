---
name: gflow-multi-account
description: >-
  Manages and safely fails over across multiple authenticated Google Flow
  (`gflow-cli`) profiles when generating images or videos, checking credits,
  or switching accounts after uncharged quota/credit/session errors.
---

# Google Flow Multi-Account Failover

Dynamically discover saved `gflow-cli` profiles and fail over safely without double-billing.

## Pre-Flight Account Selection

1. **Discover saved profiles dynamically** (never hardcode account names):
   - Use `open_gflow_accounts` (if the `gflow-panel` MCP App is enabled), `gflow_get_credits(all_profiles=true)`, or `gflow auth list --json`.
2. **Respect the active default profile first**:
   - Prefer the current default profile (set via `gflow auth use <profile>` or the **Google Flow Accounts** side-pane panel) when it has sufficient credits or daily quota.
3. **Video generation / editing / extending** (spends Veo credits):
   - Check remaining balances with `gflow_get_credits(all_profiles=true)`.
   - Choose a signed-in profile with `status: "ok"` and enough credits (preferring the active default, or the highest balance if the default is insufficient).
4. **Image generation** (uses each profile's free daily image pool, spends 0 video credits):
   - Prefer the active default profile, or inspect `gflow_image_usage()` to pick the profile with the lowest recent 24-hour usage.
5. Pass `profile="<name>"` explicitly on `gflow_*` MCP calls after confirming which profile to use.

## Safe Automatic Failover Rules

- **Fail over to the next untried profile ONLY** when the error explicitly reports **`charged: "no"`** (not billed) AND is caused by:
  - Rate limit / daily quota exhaustion (`RateLimitError`, HTTP 429, exit code `4`).
  - Insufficient credits (`InsufficientCreditsError`).
  - Expired or revoked session (skip it, continue with the next profile, and remind the user to click **Renew** / **Sign In** in the panel or run `gflow auth login --browser chrome --profile <name>`).
- **Billing safety (NEVER double-spend)**:
  - If an error reports `charged: "yes"` or `charged: "maybe"`, do **NOT** retry on another profile. Call `gflow_reconcile_task` or report the exact status to the user first.
- **WAF / reCAPTCHA blocks**:
  - If a profile hits `WafRejectionError` / `PUBLIC_ERROR_UNUSUAL_ACTIVITY` (exit code `10`), do **NOT** attempt to bypass it and do **NOT** rapidly hammer remaining profiles from the same IP. Stop and report the block.
- Stop when a profile succeeds or all saved profiles are exhausted, and summarize which profile succeeded and which were skipped (with reasons).

## Pacing & Terminal Helper

- Run generations **sequentially** rather than bursting concurrently across profiles sharing one IP.
- For CLI / batch runs, use [gflow_auto.py](./scripts/gflow_auto.py). When `--profiles` is omitted, it automatically discovers signed-in profiles via `gflow auth list --json` (placing the current default first) and inherits any proxy environment variables (`GFLOW_CLI_BROWSER_PROXY`, `HTTPS_PROXY`, `HTTP_PROXY`).
  - Image: `./scripts/gflow_auto.py image t2i "a sunlit studio desk" --aspect 16:9`
  - Video: `./scripts/gflow_auto.py video t2v "slow dolly shot through pine trees" --aspect 16:9`
  - Custom order: `./scripts/gflow_auto.py --profiles studio-main,team-backup image t2i "a paper lantern"`
