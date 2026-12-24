import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_URI = 'ui://gflow-panel/app.html';
const APP_HTML_PATH = process.env.GFLOW_PANEL_APP_HTML || path.join(__dirname, 'dist', 'app.html');
const DATA_DIR = process.env.GFLOW_PANEL_DATA_DIR || path.join(__dirname, '.data');
const CACHE_PATH = path.join(DATA_DIR, 'credits-cache.json');

const LOCKED_RE = /profile(?:\s+is)?\s+locked|ProfileLockedError|SingletonLock|held\s+by\s+another\s+process/i;
const AUTH_ERROR_RE =
  /signed[\s_-]?out|not\s+signed\s+in|session\s+(?:expired|revoked|missing|invalid)|auth(?:entication)?\s+(?:expired|failed|required|revoked)|re-?authenticate|gflow\s+auth\s+login|invalid\s+cookie/i;
const PROFILE_NAME_RE = /^[a-zA-Z0-9_-]{1,32}$/;

function resolveGflowBin() {
  if (process.env.GFLOW_BIN && existsSync(process.env.GFLOW_BIN)) {
    return process.env.GFLOW_BIN;
  }
  const exe = process.platform === 'win32' ? 'gflow.exe' : 'gflow';
  const localBin = path.join(os.homedir(), '.local', 'bin', exe);
  if (existsSync(localBin)) {
    return localBin;
  }
  return 'gflow';
}

function resolveGflowHome() {
  if (process.env.GFLOW_CLI_HOME) {
    return process.env.GFLOW_CLI_HOME;
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'gflow-cli');
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'gflow-cli');
  }
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgData, 'gflow-cli');
}

const GFLOW_BIN = resolveGflowBin();
const GFLOW_HOME = resolveGflowHome();
const GFLOW_DB_PATH = path.join(GFLOW_HOME, 'gflow.db');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function gflowEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!env.GFLOW_CLI_BROWSER_PROXY) {
    const inheritedProxy =
      env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || '';
    if (inheritedProxy) {
      env.GFLOW_CLI_BROWSER_PROXY = inheritedProxy;
    }
  }
  return env;
}

async function runGflow(args, timeoutMs = 180000, extraEnv = {}) {
  const { stdout, stderr } = await execFileAsync(GFLOW_BIN, args, {
    env: gflowEnv(extraEnv),
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  return { stdout, stderr };
}

function parseJsonOutput(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    throw new Error('gflow returned empty output');
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const startObj = trimmed.indexOf('{');
    const startArr = trimmed.indexOf('[');
    let start = -1;
    if (startObj !== -1 && startArr !== -1) {
      start = Math.min(startObj, startArr);
    } else {
      start = Math.max(startObj, startArr);
    }
    if (start !== -1) {
      return JSON.parse(trimmed.slice(start));
    }
    throw new Error(`Unable to parse JSON from gflow output: ${trimmed.slice(0, 200)}`);
  }
}

function loadCache() {
  if (!existsSync(CACHE_PATH)) {
    return { updatedAt: null, profiles: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(CACHE_PATH, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.profiles && typeof parsed.profiles === 'object') {
      return {
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
        profiles: { ...parsed.profiles },
      };
    }
  } catch {
    // Ignore corrupt cache and start clean
  }
  return { updatedAt: null, profiles: {} };
}

function saveCache(cache) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // Non-fatal: cache write failure should not crash the panel
  }
}

async function getAuthProfiles() {
  const { stdout } = await runGflow(['auth', 'list', '--json'], 30000);
  const parsed = parseJsonOutput(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error('Unexpected response format from gflow auth list --json');
  }
  return parsed;
}

async function querySqliteJson(sql) {
  if (!existsSync(GFLOW_DB_PATH)) {
    return [];
  }
  try {
    const { stdout } = await execFileAsync('sqlite3', ['-readonly', '-json', GFLOW_DB_PATH, sql], {
      timeout: 5000,
    });
    const trimmed = (stdout || '').trim();
    if (!trimmed) return [];
    const rows = JSON.parse(trimmed);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function getRecentImageCounts() {
  const sql =
    "SELECT profile_name, COUNT(*) AS cnt FROM operations WHERE datetime(started_at) >= datetime('now', '-1 day') AND lower(command) LIKE '%image%' AND status = 'succeeded' GROUP BY profile_name;";
  const rows = await querySqliteJson(sql);
  const counts = {};
  for (const row of rows) {
    if (row && typeof row.profile_name === 'string') {
      counts[row.profile_name] = Number(row.cnt) || 0;
    }
  }
  return counts;
}

async function getImageUsageWindows() {
  try {
    const { stdout } = await runGflow(['data', 'usage', '--json'], 15000);
    const parsed = parseJsonOutput(stdout);
    const rows = Array.isArray(parsed?.windows) ? parsed.windows : [];
    const byProfile = {};
    for (const row of rows) {
      if (!row || typeof row.profile !== 'string' || typeof row.resets_at !== 'string') continue;
      const list = byProfile[row.profile] || [];
      list.push({
        pool: String(row.pool || 'default'),
        images: Number(row.images) || 0,
        firstUse: typeof row.first_use === 'string' ? row.first_use : null,
        resetsAt: row.resets_at,
      });
      byProfile[row.profile] = list;
    }
    for (const key of Object.keys(byProfile)) {
      byProfile[key].sort((a, b) => Date.parse(a.resetsAt) - Date.parse(b.resetsAt));
    }
    return { ok: true, byProfile };
  } catch {
    return { ok: false, byProfile: {} };
  }
}

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function getUsageHeatmap(days = 84) {
  const sql =
    "SELECT profile_name, strftime('%Y-%m-%d', started_at, 'localtime') AS day, COUNT(*) AS total, " +
    "SUM(CASE WHEN lower(command) LIKE '%image%' THEN 1 ELSE 0 END) AS images, " +
    "SUM(CASE WHEN lower(command) LIKE '%video%' OR lower(mode) IN ('t2v','i2v','r2v','edit','extend') THEN 1 ELSE 0 END) AS videos " +
    "FROM operations WHERE datetime(started_at) >= datetime('now', '-95 days') AND status = 'succeeded' " +
    "GROUP BY profile_name, day ORDER BY day ASC;";
  const rows = await querySqliteJson(sql);
  const byDay = {};
  const byProfile = {};
  for (const row of rows) {
    if (!row || typeof row.day !== 'string' || !row.day) continue;
    const total = Number(row.total) || 0;
    const images = Number(row.images) || 0;
    const videos = Number(row.videos) || 0;
    const dayEntry = byDay[row.day] || { total: 0, images: 0, videos: 0 };
    dayEntry.total += total;
    dayEntry.images += images;
    dayEntry.videos += videos;
    byDay[row.day] = dayEntry;

    if (typeof row.profile_name === 'string' && row.profile_name) {
      const pMap = byProfile[row.profile_name] || {};
      const pEntry = pMap[row.day] || { total: 0, images: 0, videos: 0 };
      pEntry.total += total;
      pEntry.images += images;
      pEntry.videos += videos;
      pMap[row.day] = pEntry;
      byProfile[row.profile_name] = pMap;
    }
  }
  return {
    days,
    today: getLocalTodayIso(),
    byDay,
    byProfile,
  };
}

async function getActiveTasks() {
  const sql =
    "SELECT task_id, profile_name, task_type, status, updated_at FROM generation_queue WHERE status IN ('processing', 'queued') ORDER BY updated_at DESC;";
  const rows = await querySqliteJson(sql);
  const map = {};
  for (const row of rows) {
    if (row && typeof row.profile_name === 'string' && !map[row.profile_name]) {
      map[row.profile_name] = {
        taskId: String(row.task_id || ''),
        taskType: String(row.task_type || 'task'),
        status: String(row.status || 'processing'),
        updatedAt: row.updated_at ? String(row.updated_at) : null,
      };
    }
  }
  return map;
}

async function getRunningBrowserPidMap() {
  const map = new Map();
  if (process.platform === 'win32') {
    return map;
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,command='], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    for (const rawLine of (stdout || '').split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = line.match(/^(\d+)\s+(.*)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      const cmd = match[2];
      if (!Number.isFinite(pid) || pid <= 0 || pid === process.pid) continue;
      // Strictly match browser processes bound to a gflow-cli profile dir.
      if (!/(?:Google Chrome|Chromium|chrome-headless-shell)/i.test(cmd)) continue;
      if (/\bgflow\s+mcp\s+run\b/i.test(cmd)) continue;
      const dirMatch = cmd.match(/--user-data-dir=(.+?)(?=\s+--|$)/);
      if (!dirMatch) continue;
      const userDataDir = dirMatch[1].trim().replace(/^["']|["']$/g, '');
      if (!userDataDir.startsWith(GFLOW_HOME + path.sep)) continue;
      const dirName = path.basename(userDataDir);
      if (!dirName.startsWith('profile_')) continue;
      const list = map.get(dirName) || [];
      list.push(pid);
      map.set(dirName, list);
    }
  } catch {
    // Non-fatal
  }
  return map;
}

function getProfileChromePidsFromMap(pidMap, profileDir) {
  return pidMap.get(path.basename(profileDir)) || [];
}

function pathExistsOrSymlink(filePath) {
  try {
    lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
}

function hasStaleSingletonLock(profileDir) {
  if (!profileDir) return false;
  return pathExistsOrSymlink(path.join(profileDir, 'SingletonLock'));
}

function classifyError(rawMsg, hasActiveTask) {
  const msg = String(rawMsg || '').trim();
  if (LOCKED_RE.test(msg)) {
    if (hasActiveTask) {
      return { status: 'busy', errorCode: null, error: null };
    }
    return { status: 'locked', errorCode: 'locked_by_process', error: 'Profile is locked by a background process.' };
  }
  if (AUTH_ERROR_RE.test(msg)) {
    return { status: 'auth_error', errorCode: 'session_expired', error: 'Session expired or signed out.' };
  }
  return { status: 'error', errorCode: 'unknown_error', error: msg || 'Failed to read credits.' };
}

function sortAccounts(accounts) {
  return [...accounts].sort((a, b) => {
    const aCredits = typeof a.credits === 'number' ? a.credits : -1;
    const bCredits = typeof b.credits === 'number' ? b.credits : -1;
    if (bCredits !== aCredits) return bCredits - aCredits;
    return a.name.localeCompare(b.name);
  });
}

async function buildPanelState(options = {}) {
  const {
    notice = null,
    noticeCode = null,
    noticeMeta = null,
    error = null,
    errorCode = null,
    errorMeta = null,
    refreshing = false,
    refreshingProfile = null,
  } = options;
  const [authList, imageCounts, imageUsage, usageHeatmap, activeTasks, pidMap] = await Promise.all([
    getAuthProfiles(),
    getRecentImageCounts(),
    getImageUsageWindows(),
    getUsageHeatmap(84),
    getActiveTasks(),
    getRunningBrowserPidMap(),
  ]);
  const cache = loadCache();

  const accounts = authList.map((entry) => {
    const cached = cache.profiles[entry.name] || {};
    const credits = typeof cached.credits === 'number' ? cached.credits : null;
    const activeTask = activeTasks[entry.name] || null;
    const profileDir = entry.profile_dir || path.join(GFLOW_HOME, `profile_${entry.name}`);
    const browserPids = getProfileChromePidsFromMap(pidMap, profileDir);
    const browserRunning = browserPids.length > 0;
    const staleSingleton = hasStaleSingletonLock(profileDir);
    const cookiesPresent = Boolean(entry.cookies_present);
    const imageWindows = imageUsage.byProfile[entry.name] || [];
    const windowSum = imageWindows.reduce((sum, w) => sum + (Number(w.images) || 0), 0);
    const imageCount24h = imageUsage.ok ? windowSum : (imageCounts[entry.name] || 0);
    const monthlyResetDay =
      typeof cached.monthlyResetDay === 'number' &&
      Number.isInteger(cached.monthlyResetDay) &&
      cached.monthlyResetDay >= 1 &&
      cached.monthlyResetDay <= 31
        ? cached.monthlyResetDay
        : null;

    let lockState = 'ok';
    if (activeTask) {
      lockState = 'busy';
    } else if (!cookiesPresent || cached.status === 'auth_error') {
      lockState = 'auth_error';
    } else if (cached.status === 'locked' || browserRunning || staleSingleton) {
      lockState = 'locked';
    }

    let creditStatus = cached.status || (cookiesPresent ? 'unknown' : 'auth_error');
    let lastError = cached.error || null;
    let lastErrorCode = cached.errorCode || null;

    if (lockState === 'busy') {
      creditStatus = 'busy';
      lastError = null;
      lastErrorCode = null;
    } else if (lockState === 'locked' && !lastError) {
      creditStatus = 'locked';
      lastErrorCode = browserRunning ? 'stale_browser' : 'stale_singleton';
      lastError = browserRunning
        ? 'Detected a lingering browser process holding this profile.'
        : 'Detected a stale SingletonLock file.';
    } else if (lockState === 'auth_error' && !cookiesPresent) {
      creditStatus = 'auth_error';
      lastErrorCode = 'missing_session';
      lastError = 'No saved session found for this profile.';
    } else if (creditStatus === 'locked' && !browserRunning && !staleSingleton) {
      lastErrorCode = 'lock_released';
      lastError = 'Lock is now released. Click Refresh to update credits.';
    }

    return {
      name: entry.name,
      email: entry.google_account || cached.email || '',
      isDefault: Boolean(entry.is_default),
      cookiesPresent,
      lastUsedAt: entry.last_used_at || null,
      credits,
      creditStatus,
      creditsUpdatedAt: cached.updatedAt || null,
      lastError,
      lastErrorCode,
      imageCount24h,
      imageWindows,
      monthlyResetDay,
      activeTask,
      browserRunning,
      lockState,
    };
  });

  const sorted = sortAccounts(accounts);
  const totalCredits = sorted.reduce(
    (sum, item) => sum + (typeof item.credits === 'number' ? item.credits : 0),
    0,
  );
  const hasAnyCredits = sorted.some((item) => typeof item.credits === 'number');
  const active = sorted.find((item) => item.isDefault) || null;

  return {
    activeProfile: active ? active.name : null,
    totalCredits,
    hasAnyCredits,
    accountCount: sorted.length,
    lastUpdated: cache.updatedAt,
    refreshing,
    refreshingProfile,
    notice,
    noticeCode,
    noticeMeta,
    error,
    errorCode,
    errorMeta,
    usageHeatmap,
    accounts: sorted,
  };
}

function formatErrorMessage(err) {
  const raw = [err?.stderr, err?.stdout, err?.message].filter(Boolean).join('\n').trim();
  if (!raw) return 'Operation failed. Please try again.';
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const summary = lines.slice(-3).join(' ');
  return summary.length > 320 ? `${summary.slice(0, 320)}…` : summary;
}

function summarizeStateText(state) {
  const lines = [
    `Google Flow accounts (${state.accountCount} profiles, total ${state.totalCredits.toLocaleString('en-US')} credits)`,
    `Default profile: ${state.activeProfile || 'none'}`,
  ];
  for (const acc of state.accounts) {
    const marker = acc.isDefault ? ' [default]' : '';
    const stateTag =
      acc.lockState === 'busy'
        ? ` [busy:${acc.activeTask?.taskType || 'task'}]`
        : acc.lockState === 'locked'
          ? ' [locked]'
          : acc.lockState === 'auth_error'
            ? ' [auth_error]'
            : '';
    const creditsText = typeof acc.credits === 'number' ? `${acc.credits}` : 'unknown';
    lines.push(
      `- ${acc.name}${marker}${stateTag} (${acc.email || 'unknown'}): ${creditsText} credits, ${acc.imageCount24h} images (24h)`,
    );
    if (Array.isArray(acc.imageWindows) && acc.imageWindows.length > 0) {
      for (const w of acc.imageWindows) {
        lines.push(`  · ${w.pool}: ${w.images} img(s), resets at ${w.resetsAt}`);
      }
    }
    if (typeof acc.monthlyResetDay === 'number') {
      lines.push(`  · Monthly credit reset day: ${acc.monthlyResetDay}`);
    }
  }
  if (state.notice) lines.push(state.notice);
  if (state.error) lines.push(`Error: ${state.error}`);
  return lines.join('\n');
}

function toolReply(state, isError = false) {
  return {
    isError,
    content: [{ type: 'text', text: summarizeStateText(state) }],
    structuredContent: state,
  };
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function fetchOneCreditsAndUpdateCache(profile, { waitForLock = false } = {}) {
  const now = new Date().toISOString();
  const cache = loadCache();
  const activeTasks = await getActiveTasks();
  const hasActiveTask = Boolean(activeTasks[profile]);

  const timeoutMs = waitForLock ? 240000 : 180000;
  const extraEnv = waitForLock ? { GFLOW_CLI_LEASE_WAIT_SECONDS: '180' } : {};

  try {
    const { stdout } = await runGflow(['credits', 'user', '--profile', profile, '--json'], timeoutMs, extraEnv);
    const info = parseJsonOutput(stdout);
    const credits = typeof info.credits === 'number' ? info.credits : Number(info.credits);
    const ok = info.status === 'ok' || Number.isFinite(credits);
    if (ok) {
      cache.profiles[profile] = {
        ...(cache.profiles[profile] || {}),
        credits: Number.isFinite(credits) ? credits : (cache.profiles[profile]?.credits ?? null),
        status: 'ok',
        email: info.email || cache.profiles[profile]?.email || '',
        updatedAt: now,
        error: null,
        errorCode: null,
      };
      cache.updatedAt = now;
      saveCache(cache);
      return { ok: true, credits, status: 'ok', error: null, errorCode: null };
    }
    const rawErr = info.error || info.message || 'Failed to read credits.';
    const cls = classifyError(rawErr, hasActiveTask);
    cache.profiles[profile] = {
      ...(cache.profiles[profile] || {}),
      status: cls.status,
      error: cls.error,
      errorCode: cls.errorCode,
      updatedAt: now,
    };
    saveCache(cache);
    return { ok: false, credits: null, status: cls.status, error: cls.error, errorCode: cls.errorCode };
  } catch (err) {
    const rawMsg = formatErrorMessage(err);
    const cls = classifyError(rawMsg, hasActiveTask);
    cache.profiles[profile] = {
      ...(cache.profiles[profile] || {}),
      status: cls.status,
      error: cls.error,
      errorCode: cls.errorCode,
      updatedAt: now,
    };
    saveCache(cache);
    return { ok: false, credits: null, status: cls.status, error: cls.error, errorCode: cls.errorCode };
  }
}

let refreshLock = false;

async function handleRefreshCredits(profile, waitForLock = false) {
  if (refreshLock) {
    const state = await buildPanelState({
      refreshing: true,
      errorCode: 'operation_in_progress',
      error: 'Another refresh or sign-in task is already running.',
    });
    return toolReply(state, false);
  }

  refreshLock = true;
  try {
    const authList = await getAuthProfiles();
    const validNames = new Set(authList.map((p) => p.name));

    if (profile) {
      if (!validNames.has(profile)) {
        const state = await buildPanelState({
          errorCode: 'profile_not_found',
          errorMeta: { profile },
          error: `Profile "${profile}" was not found.`,
        });
        return toolReply(state, true);
      }
      const res = await fetchOneCreditsAndUpdateCache(profile, { waitForLock });
      if (res.ok) {
        const state = await buildPanelState({
          noticeCode: 'refreshed_one',
          noticeMeta: { profile, credits: res.credits },
          notice: `Refreshed ${profile}: ${Number.isFinite(res.credits) ? res.credits.toLocaleString('en-US') : 'unknown'} credits.`,
        });
        return toolReply(state, false);
      }
      if (res.status === 'busy') {
        const state = await buildPanelState({
          noticeCode: 'profile_busy',
          noticeMeta: { profile },
          notice: `${profile} is currently running a task. Click "Wait & Refresh" to update when it finishes.`,
        });
        return toolReply(state, false);
      }
      const state = await buildPanelState({
        errorCode: res.errorCode || 'refresh_failed',
        errorMeta: { profile, detail: res.error },
        error: `Failed to refresh ${profile}: ${res.error}`,
      });
      return toolReply(state, true);
    }

    const activeTasks = await getActiveTasks();
    const now = new Date().toISOString();
    const cache = loadCache();
    try {
      const { stdout } = await runGflow(['credits', 'list', '--json'], 300000);
      const data = parseJsonOutput(stdout);
      const list = Array.isArray(data.profiles) ? data.profiles : [];
      const busyNames = [];
      const lockedNames = [];
      const authErrorNames = [];
      const otherFailedNames = [];

      for (const item of list) {
        const name = item.profile || item.name;
        if (!name) continue;
        const credits = typeof item.credits === 'number' ? item.credits : Number(item.credits);
        const ok = item.status === 'ok';
        if (ok) {
          cache.profiles[name] = {
            ...(cache.profiles[name] || {}),
            credits: Number.isFinite(credits) ? credits : (cache.profiles[name]?.credits ?? null),
            status: 'ok',
            email: item.email || cache.profiles[name]?.email || '',
            updatedAt: now,
            error: null,
            errorCode: null,
          };
          continue;
        }
        const rawErr = item.error || item.message || `status: ${item.status}`;
        const hasTask = Boolean(activeTasks[name]);
        const cls = classifyError(rawErr, hasTask);
        cache.profiles[name] = {
          ...(cache.profiles[name] || {}),
          status: cls.status,
          email: item.email || cache.profiles[name]?.email || '',
          updatedAt: now,
          error: cls.error,
          errorCode: cls.errorCode,
        };
        if (cls.status === 'busy') {
          busyNames.push(`${name} (${activeTasks[name]?.taskType || 'task'})`);
        } else if (cls.status === 'locked') {
          lockedNames.push(name);
        } else if (cls.status === 'auth_error') {
          authErrorNames.push(name);
        } else {
          otherFailedNames.push(name);
        }
      }
      cache.updatedAt = now;
      saveCache(cache);

      const okCount =
        list.length - busyNames.length - lockedNames.length - authErrorNames.length - otherFailedNames.length;
      const summaryMeta = { okCount, totalCount: list.length, busyNames, lockedNames, authErrorNames, otherFailedNames };

      const noticeParts = [];
      const errorParts = [];
      if (busyNames.length === 0 && lockedNames.length === 0 && authErrorNames.length === 0 && otherFailedNames.length === 0) {
        noticeParts.push(`Refreshed credits for all ${list.length} profiles.`);
      } else if (okCount > 0) {
        noticeParts.push(`Refreshed ${okCount} profile(s).`);
      }
      if (busyNames.length > 0) {
        noticeParts.push(`Skipped active task profile(s): ${busyNames.join(', ')}.`);
      }
      if (lockedNames.length > 0) {
        errorParts.push(`Locked: ${lockedNames.join(', ')}.`);
      }
      if (authErrorNames.length > 0) {
        errorParts.push(`Session expired: ${authErrorNames.join(', ')}.`);
      }
      if (otherFailedNames.length > 0) {
        errorParts.push(`Failed: ${otherFailedNames.join(', ')}.`);
      }

      const state = await buildPanelState({
        noticeCode: noticeParts.length > 0 ? 'refreshed_all_summary' : null,
        noticeMeta: summaryMeta,
        notice: noticeParts.length > 0 ? noticeParts.join(' ') : null,
        errorCode: errorParts.length > 0 ? 'refreshed_all_errors' : null,
        errorMeta: summaryMeta,
        error: errorParts.length > 0 ? errorParts.join(' ') : null,
      });
      return toolReply(state, false);
    } catch (err) {
      const msg = formatErrorMessage(err);
      const state = await buildPanelState({
        errorCode: 'refresh_all_failed',
        errorMeta: { detail: msg },
        error: `Refresh all failed: ${msg}`,
      });
      return toolReply(state, true);
    }
  } finally {
    refreshLock = false;
  }
}

async function handleUnlockProfile(profile, force = false) {
  if (refreshLock) {
    const state = await buildPanelState({
      refreshing: true,
      errorCode: 'operation_in_progress',
      error: 'Another refresh or sign-in task is already running.',
    });
    return toolReply(state, false);
  }

  const authList = await getAuthProfiles();
  const target = authList.find((p) => p.name === profile);
  if (!target) {
    const state = await buildPanelState({
      errorCode: 'profile_not_found',
      errorMeta: { profile },
      error: `Profile "${profile}" was not found.`,
    });
    return toolReply(state, true);
  }

  const activeTasks = await getActiveTasks();
  if (activeTasks[profile] && !force) {
    const state = await buildPanelState({
      errorCode: 'unlock_requires_force',
      errorMeta: { profile, taskType: activeTasks[profile].taskType || 'task' },
      error: `${profile} has an active task. Confirm force unlock or use Wait & Refresh.`,
    });
    return toolReply(state, false);
  }

  refreshLock = true;
  try {
    const profileDir = target.profile_dir || path.join(GFLOW_HOME, `profile_${profile}`);
    const pidMap = await getRunningBrowserPidMap();
    const pids = getProfileChromePidsFromMap(pidMap, profileDir);

    for (const pid of pids) {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // Already exited
      }
    }

    if (pids.length > 0) {
      const deadline = Date.now() + 2500;
      while (Date.now() < deadline) {
        if (pids.every((pid) => !isPidAlive(pid))) break;
        await sleep(250);
      }
      for (const pid of pids) {
        if (isPidAlive(pid)) {
          try {
            process.kill(pid, 'SIGKILL');
          } catch {
            // Already exited
          }
        }
      }
      await sleep(300);
    }

    const postPidMap = await getRunningBrowserPidMap();
    const remainingPids = getProfileChromePidsFromMap(postPidMap, profileDir);
    if (remainingPids.length === 0) {
      for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
        const lockFile = path.join(profileDir, name);
        if (pathExistsOrSymlink(lockFile)) {
          try {
            unlinkSync(lockFile);
          } catch {
            // Ignore unlink error
          }
        }
      }
    } else {
      const state = await buildPanelState({
        errorCode: 'unlock_remaining_pids',
        errorMeta: { profile, pids: remainingPids },
        error: `Lingering browser PID(s) still hold ${profile}: ${remainingPids.join(', ')}.`,
      });
      return toolReply(state, true);
    }

    const cache = loadCache();
    if (cache.profiles[profile]) {
      cache.profiles[profile] = {
        ...cache.profiles[profile],
        status: 'unknown',
        error: null,
        errorCode: null,
      };
      saveCache(cache);
    }

    try {
      const { stdout } = await runGflow(
        ['credits', 'user', '--profile', profile, '--json'],
        60000,
        { GFLOW_CLI_LEASE_WAIT_SECONDS: '15' },
      );
      const info = parseJsonOutput(stdout);
      const credits = typeof info.credits === 'number' ? info.credits : Number(info.credits);
      const ok = info.status === 'ok' || Number.isFinite(credits);
      const now = new Date().toISOString();
      if (ok) {
        cache.profiles[profile] = {
          ...(cache.profiles[profile] || {}),
          credits: Number.isFinite(credits) ? credits : (cache.profiles[profile]?.credits ?? null),
          status: 'ok',
          email: info.email || cache.profiles[profile]?.email || '',
          updatedAt: now,
          error: null,
          errorCode: null,
        };
        cache.updatedAt = now;
        saveCache(cache);
        const state = await buildPanelState({
          noticeCode: 'unlocked_and_refreshed',
          noticeMeta: { profile, credits },
          notice: `Unlocked ${profile} and refreshed credits: ${Number.isFinite(credits) ? credits.toLocaleString('en-US') : 'unknown'}.`,
        });
        return toolReply(state, false);
      }
    } catch (err) {
      const cls = classifyError(formatErrorMessage(err), false);
      cache.profiles[profile] = {
        ...(cache.profiles[profile] || {}),
        status: cls.status,
        error: cls.error,
        errorCode: cls.errorCode,
        updatedAt: new Date().toISOString(),
      };
      saveCache(cache);
      const state = await buildPanelState({
        noticeCode: 'unlocked_only',
        noticeMeta: { profile, cleaned: pids.length },
        notice: `Cleaned ${pids.length} stale process(es) for ${profile}.`,
        errorCode: cls.errorCode || 'refresh_failed',
        errorMeta: { profile, detail: cls.error },
        error: cls.error,
      });
      return toolReply(state, false);
    }

    const state = await buildPanelState({
      noticeCode: 'unlocked_only',
      noticeMeta: { profile, cleaned: pids.length },
      notice: `Unlocked ${profile}.`,
    });
    return toolReply(state, false);
  } finally {
    refreshLock = false;
  }
}

async function handleRenewProfile(profile) {
  if (refreshLock) {
    const state = await buildPanelState({
      refreshing: true,
      errorCode: 'operation_in_progress',
      error: 'Another refresh or sign-in task is already running.',
    });
    return toolReply(state, false);
  }

  const authList = await getAuthProfiles();
  const target = authList.find((p) => p.name === profile);
  if (!target) {
    const state = await buildPanelState({
      errorCode: 'profile_not_found',
      errorMeta: { profile },
      error: `Profile "${profile}" was not found.`,
    });
    return toolReply(state, true);
  }

  refreshLock = true;
  try {
    try {
      await runGflow(['auth', 'renew', '--profile', profile, '--json'], 120000);
    } catch (err) {
      const rawMsg = formatErrorMessage(err);
      const activeTasks = await getActiveTasks();
      const cls = classifyError(rawMsg, Boolean(activeTasks[profile]));
      const cache = loadCache();
      cache.profiles[profile] = {
        ...(cache.profiles[profile] || {}),
        status: cls.status === 'error' ? 'auth_error' : cls.status,
        errorCode: cls.status === 'error' ? 'renew_failed' : cls.errorCode,
        error:
          cls.status === 'locked'
            ? cls.error
            : cls.status === 'busy'
              ? null
              : 'Headless renewal failed. Please click Sign In.',
        updatedAt: new Date().toISOString(),
      };
      saveCache(cache);
      const state = await buildPanelState({
        errorCode: cls.status === 'locked' ? 'locked_by_process' : cls.status === 'busy' ? 'profile_busy' : 'renew_failed',
        errorMeta: { profile },
        error:
          cls.status === 'locked'
            ? `${profile} is locked. Unlock it first.`
            : cls.status === 'busy'
              ? `${profile} is running a task.`
              : `Headless renewal failed for ${profile}. Please click Sign In.`,
      });
      return toolReply(state, true);
    }

    const cache = loadCache();
    if (cache.profiles[profile]) {
      cache.profiles[profile] = {
        ...cache.profiles[profile],
        status: 'unknown',
        error: null,
        errorCode: null,
      };
      saveCache(cache);
    }

    const creditRes = await fetchOneCreditsAndUpdateCache(profile, { waitForLock: false });
    if (creditRes.ok) {
      const state = await buildPanelState({
        noticeCode: 'renewed_and_refreshed',
        noticeMeta: { profile, credits: creditRes.credits },
        notice: `Renewed ${profile} and refreshed credits: ${Number.isFinite(creditRes.credits) ? creditRes.credits.toLocaleString('en-US') : 'unknown'}.`,
      });
      return toolReply(state, false);
    }
    const state = await buildPanelState({
      noticeCode: 'renewed_only',
      noticeMeta: { profile },
      notice: `Renewed session for ${profile}.`,
      error: creditRes.error || null,
    });
    return toolReply(state, false);
  } finally {
    refreshLock = false;
  }
}

async function handleLoginProfile(profile) {
  if (!PROFILE_NAME_RE.test(profile)) {
    const state = await buildPanelState({
      errorCode: 'invalid_profile_name',
      error: 'Profile name must be 1-32 characters using letters, numbers, _ or -.',
    });
    return toolReply(state, true);
  }

  if (refreshLock) {
    const state = await buildPanelState({
      refreshing: true,
      errorCode: 'operation_in_progress',
      error: 'Another refresh or sign-in task is already running.',
    });
    return toolReply(state, false);
  }

  refreshLock = true;
  try {
    await runGflow(['auth', 'login', '--browser', 'chrome', '--profile', profile], 300000);
    const cache = loadCache();
    cache.profiles[profile] = {
      ...(cache.profiles[profile] || {}),
      status: 'unknown',
      error: null,
      errorCode: null,
    };
    saveCache(cache);

    const creditRes = await fetchOneCreditsAndUpdateCache(profile, { waitForLock: false });
    if (creditRes.ok) {
      const state = await buildPanelState({
        noticeCode: 'logged_in_and_refreshed',
        noticeMeta: { profile, credits: creditRes.credits },
        notice: `Signed in ${profile}: ${Number.isFinite(creditRes.credits) ? creditRes.credits.toLocaleString('en-US') : 'unknown'} credits.`,
      });
      return toolReply(state, false);
    }
    const state = await buildPanelState({
      noticeCode: 'logged_in_only',
      noticeMeta: { profile },
      notice: `Signed in ${profile}.`,
      error: creditRes.error || null,
    });
    return toolReply(state, false);
  } catch (err) {
    const msg = formatErrorMessage(err);
    const state = await buildPanelState({
      errorCode: 'login_failed',
      errorMeta: { profile, detail: msg },
      error: `Sign-in failed for ${profile}: ${msg}`,
    });
    return toolReply(state, true);
  } finally {
    refreshLock = false;
  }
}

async function handleSwitchProfile(profile) {
  const authList = await getAuthProfiles();
  const target = authList.find((p) => p.name === profile);
  if (!target) {
    const state = await buildPanelState({
      errorCode: 'profile_not_found',
      errorMeta: { profile },
      error: `Profile "${profile}" was not found.`,
    });
    return toolReply(state, true);
  }
  try {
    await runGflow(['auth', 'use', profile], 30000);
    const state = await buildPanelState({
      noticeCode: 'switched',
      noticeMeta: { profile },
      notice: `Switched default profile to ${profile} (MCP & CLI synced).`,
    });
    return toolReply(state, false);
  } catch (err) {
    const state = await buildPanelState({
      errorCode: 'switch_failed',
      errorMeta: { profile, detail: formatErrorMessage(err) },
      error: `Failed to switch profile: ${formatErrorMessage(err)}`,
    });
    return toolReply(state, true);
  }
}

async function handleSelectHighest() {
  const current = await buildPanelState();
  const candidates = current.accounts.filter(
    (a) =>
      a.cookiesPresent &&
      typeof a.credits === 'number' &&
      a.lockState !== 'auth_error' &&
      a.creditStatus !== 'error',
  );
  if (candidates.length === 0) {
    const state = await buildPanelState({
      errorCode: 'no_highest_candidate',
      error: 'No signed-in profile has cached credits yet. Click Refresh All first.',
    });
    return toolReply(state, true);
  }
  const best = candidates[0];
  if (best.isDefault) {
    return toolReply({
      ...current,
      noticeCode: 'already_highest',
      noticeMeta: { profile: best.name, credits: best.credits },
      notice: `${best.name} already has the highest credits (${best.credits.toLocaleString('en-US')}).`,
    });
  }
  return handleSwitchProfile(best.name);
}

async function handleSetResetDay(profile, day) {
  const authList = await getAuthProfiles();
  const target = authList.find((p) => p.name === profile);
  if (!target) {
    const state = await buildPanelState({
      errorCode: 'profile_not_found',
      errorMeta: { profile },
      error: `Profile "${profile}" was not found.`,
    });
    return toolReply(state, true);
  }

  let normalized = null;
  if (day !== null && day !== undefined) {
    const n = Number(day);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      const state = await buildPanelState({
        errorCode: 'invalid_reset_day',
        errorMeta: { profile },
        error: 'Monthly reset day must be an integer between 1 and 31.',
      });
      return toolReply(state, true);
    }
    normalized = n;
  }

  const cache = loadCache();
  cache.profiles[profile] = {
    ...(cache.profiles[profile] || {}),
    monthlyResetDay: normalized,
  };
  saveCache(cache);

  if (normalized === null) {
    const state = await buildPanelState({
      noticeCode: 'reset_day_cleared',
      noticeMeta: { profile },
      notice: `Cleared monthly reset day for ${profile}.`,
    });
    return toolReply(state, false);
  }
  const state = await buildPanelState({
    noticeCode: 'reset_day_saved',
    noticeMeta: { profile, day: normalized },
    notice: `Saved monthly reset day for ${profile}: day ${normalized}.`,
  });
  return toolReply(state, false);
}

const server = new Server(
  {
    name: 'gflow-panel',
    version: '1.3.0',
  },
  {
    capabilities: {
      resources: {},
      tools: {},
    },
  },
);

const APP_ONLY_META = { ui: { visibility: ['app'] } };

const TOOLS = [
  {
    name: 'open_gflow_accounts',
    title: 'Flow Accounts',
    description:
      'Open the Google Flow accounts panel in the side pane or global view to inspect credits, 24h image usage, live task/lock status, switch default profiles, unlock stale locks, renew sessions, and sign in to accounts.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: {
          type: 'boolean',
          description: 'When true, refresh all profile credits from Google Flow before rendering (default false).',
        },
      },
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Flow Accounts', hideFloatingComposer: true },
          { type: 'global', title: 'Flow Accounts' },
        ],
      },
    },
  },
  {
    name: 'app_get_state',
    title: 'Get gflow panel state',
    description: 'Read live gflow auth list merged with cached credits, 24h image usage, and lock/task state.',
    inputSchema: { type: 'object', properties: {} },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_switch_profile',
    title: 'Switch default gflow profile',
    description: 'Run gflow auth use <profile> to switch the active default account.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Target profile name from auth list.' },
      },
      required: ['profile'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_refresh_credits',
    title: 'Refresh gflow credits',
    description: 'Refresh live Flow credit balance for one profile or all profiles.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Optional profile name to refresh.' },
        waitForLock: {
          type: 'boolean',
          description: 'When true, wait up to 180s for an active generation task to release the profile lock.',
        },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_select_highest',
    title: 'Switch to highest-credit gflow profile',
    description: 'Select the signed-in profile with the highest cached credit balance.',
    inputSchema: { type: 'object', properties: {} },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_unlock_profile',
    title: 'Unlock gflow profile',
    description: 'Clean up stale Chrome processes and SingletonLock files for a profile, then refresh its credits.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Profile name to unlock.' },
        force: {
          type: 'boolean',
          description: 'Confirm unlocking even if gflow.db still shows an active processing/queued task.',
        },
      },
      required: ['profile'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_renew_profile',
    title: 'Renew gflow profile session',
    description: 'Run gflow auth renew headlessly for a profile, then refresh its credits.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Profile name to renew.' },
      },
      required: ['profile'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_login_profile',
    title: 'Interactive login for gflow profile',
    description: 'Launch Chrome for interactive Google Flow sign-in on an existing or new profile.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Existing or new profile name (letters, numbers, _ or -).' },
      },
      required: ['profile'],
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_set_reset_day',
    title: 'Set monthly credit reset day',
    description: 'Persist a custom monthly credit reset day (1-31) or clear it (null) for a profile.',
    inputSchema: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Target profile name.' },
        day: {
          type: ['integer', 'null'],
          minimum: 1,
          maximum: 31,
          description: 'Day of month (1-31), or null to clear.',
        },
      },
      required: ['profile', 'day'],
    },
    _meta: APP_ONLY_META,
  },
];

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Google Flow Accounts Panel',
      description: 'Interactive panel showing Google Flow account credits and switch/recovery buttons.',
      mimeType: 'text/html;profile=mcp-app',
      _meta: { ui: { prefersBorder: false } },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  if (request.params.uri !== APP_URI) {
    throw new Error(`Unknown resource: ${request.params.uri}`);
  }
  const html = readFileSync(APP_HTML_PATH, 'utf8');
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: html,
        _meta: { ui: { prefersBorder: false } },
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS,
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  try {
    switch (name) {
      case 'open_gflow_accounts': {
        if (args && args.refresh === true) {
          return await handleRefreshCredits(undefined, false);
        }
        const state = await buildPanelState();
        return toolReply(state, false);
      }
      case 'app_get_state': {
        const state = await buildPanelState();
        return toolReply(state, false);
      }
      case 'app_switch_profile': {
        const profile = typeof args?.profile === 'string' ? args.profile.trim() : '';
        if (!profile) {
          const state = await buildPanelState({
            errorCode: 'missing_profile',
            error: 'Profile name is required.',
          });
          return toolReply(state, true);
        }
        return await handleSwitchProfile(profile);
      }
      case 'app_refresh_credits': {
        const profile =
          typeof args?.profile === 'string' && args.profile.trim() ? args.profile.trim() : undefined;
        const waitForLock = Boolean(args?.waitForLock);
        return await handleRefreshCredits(profile, waitForLock);
      }
      case 'app_select_highest': {
        return await handleSelectHighest();
      }
      case 'app_unlock_profile': {
        const profile = typeof args?.profile === 'string' ? args.profile.trim() : '';
        if (!profile) {
          const state = await buildPanelState({
            errorCode: 'missing_profile',
            error: 'Profile name is required.',
          });
          return toolReply(state, true);
        }
        return await handleUnlockProfile(profile, Boolean(args?.force));
      }
      case 'app_renew_profile': {
        const profile = typeof args?.profile === 'string' ? args.profile.trim() : '';
        if (!profile) {
          const state = await buildPanelState({
            errorCode: 'missing_profile',
            error: 'Profile name is required.',
          });
          return toolReply(state, true);
        }
        return await handleRenewProfile(profile);
      }
      case 'app_login_profile': {
        const profile = typeof args?.profile === 'string' ? args.profile.trim() : '';
        if (!profile) {
          const state = await buildPanelState({
            errorCode: 'missing_profile',
            error: 'Profile name is required.',
          });
          return toolReply(state, true);
        }
        return await handleLoginProfile(profile);
      }
      case 'app_set_reset_day': {
        const profile = typeof args?.profile === 'string' ? args.profile.trim() : '';
        if (!profile) {
          const state = await buildPanelState({
            errorCode: 'missing_profile',
            error: 'Profile name is required.',
          });
          return toolReply(state, true);
        }
        const day = args?.day === null || args?.day === undefined ? null : args.day;
        return await handleSetResetDay(profile, day);
      }
      default:
        return {
          isError: true,
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
        };
    }
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: formatErrorMessage(err) }],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
