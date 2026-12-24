import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

type Lang = 'en' | 'zh';

interface ActiveTask {
  taskId: string;
  taskType: string;
  status: string;
  updatedAt: string | null;
}

interface AccountItem {
  name: string;
  email: string;
  isDefault: boolean;
  cookiesPresent: boolean;
  lastUsedAt: string | null;
  credits: number | null;
  creditStatus: string;
  creditsUpdatedAt: string | null;
  lastError: string | null;
  lastErrorCode?: string | null;
  imageCount24h: number;
  activeTask?: ActiveTask | null;
  browserRunning?: boolean;
  lockState?: 'busy' | 'locked' | 'auth_error' | 'ok';
}

interface PanelState {
  activeProfile: string | null;
  totalCredits: number;
  hasAnyCredits?: boolean;
  accountCount: number;
  lastUpdated: string | null;
  notice?: string | null;
  noticeCode?: string | null;
  noticeMeta?: Record<string, unknown> | null;
  error?: string | null;
  errorCode?: string | null;
  errorMeta?: Record<string, unknown> | null;
  accounts: AccountItem[];
}

const I18N = {
  en: {
    loading: 'Loading Google Flow accounts…',
    retry: 'Retry',
    title: 'Google Flow Accounts',
    addAccount: '+ Account',
    collapse: 'Hide',
    addPlaceholder: 'Profile name, e.g. render-node',
    openChromeLogin: 'Sign in with Chrome',
    cancel: 'Cancel',
    highest: 'Highest',
    switching: 'Switching',
    refreshAll: 'Refresh All',
    refreshing: 'Refreshing',
    creditsUnit: 'credits',
    defaultLabel: 'Default',
    updatedLabel: 'Updated',
    never: 'never',
    none: 'none',
    empty: 'No Google Flow profiles found yet. Click "+ Account" to sign in via Chrome.',
    firstLoadHint: 'First time opening — click "Refresh All" to fetch live credits from Google Flow.',
    activePill: 'Active',
    busyPill: (t: string) => `Busy · ${t}`,
    lockedPill: 'Locked',
    authErrorPill: 'Sign-in needed',
    shareLabel: (pct: number) => `${pct}% share`,
    unread: 'unread',
    unknownEmail: 'unknown email',
    images24h: (n: number) => `24h images: ${n}`,
    busyMsg: (t: string) => `Running ${t} task in background. Click "Wait & Refresh" to update credits automatically when it finishes.`,
    staleBrowserMsg: 'A lingering browser process is holding this profile. Click "Unlock" to clean up and refresh.',
    staleSingletonMsg: 'A stale SingletonLock file was found. Click "Unlock" to clear it and refresh.',
    lockedByProcMsg: 'Profile is locked by a background process. Click "Unlock" to recover.',
    lockReleasedMsg: 'Lock is released. Click "Refresh" to fetch latest credits.',
    missingSessionMsg: 'No saved session found. Click "Sign In" to open Chrome.',
    sessionExpiredMsg: 'Session expired. Try "Renew" or "Sign In" again.',
    renewFailedMsg: 'Headless renewal failed. Please click "Sign In".',
    waitRefresh: 'Wait & Refresh',
    waiting: 'Waiting',
    unlock: 'Unlock',
    unlocking: 'Unlocking',
    forceUnlock: 'Force Unlock',
    confirmForceUnlock: 'Force Unlock',
    forceUnlockWarn: (t: string) => `This profile is running a ${t} task. Force unlocking closes its background browser and may interrupt it.`,
    renew: 'Renew',
    renewing: 'Renewing',
    signIn: 'Sign In',
    signingIn: 'Signing in',
    refresh: 'Refresh',
    use: 'Use',
    selected: 'Active',
    moreTitle: 'Maintenance actions',
    drawerLabel: 'Maintenance',
    footer: 'Switching immediately updates the default gflow profile for both MCP and CLI. Images use each account’s free daily quota, not video credits.',
    invalidName: 'Profile name must be 1–32 chars (letters, numbers, _ or -).',
    refreshingAllProgress: 'Reading live credit balances sequentially. Active task profiles will be skipped…',
    refreshingOneProgress: (p: string) => `Reading live credits for ${p}…`,
    waitingOneProgress: (p: string) => `Waiting for ${p} task to finish, then refreshing credits (up to 3 min)…`,
    unlockingProgress: (p: string) => `Unlocking ${p} and verifying credits…`,
    renewingProgress: (p: string) => `Renewing ${p} session headlessly…`,
    loginProgress: (p: string) => `Chrome opened for ${p}. Complete Google Flow sign-in to finish…`,
    switchedNotice: (p: string) => `Switched default profile to ${p} (MCP & CLI synced).`,
    alreadyHighestNotice: (p: string, c: number) => `${p} already has the highest credits (${c.toLocaleString('en-US')}).`,
    refreshedOneNotice: (p: string, c: number) => `Refreshed ${p}: ${c.toLocaleString('en-US')} credits.`,
    profileBusyNotice: (p: string) => `${p} is running a task. Click "Wait & Refresh" to update once done.`,
    unlockedRefreshedNotice: (p: string, c: number) => `Unlocked ${p} and refreshed credits: ${c.toLocaleString('en-US')}.`,
    unlockedOnlyNotice: (p: string, n: number) => `Cleaned ${n} stale process(es) for ${p}.`,
    renewedRefreshedNotice: (p: string, c: number) => `Renewed ${p} and refreshed credits: ${c.toLocaleString('en-US')}.`,
    renewedOnlyNotice: (p: string) => `Renewed session for ${p}.`,
    loggedInRefreshedNotice: (p: string, c: number) => `Signed in ${p}: ${c.toLocaleString('en-US')} credits.`,
    loggedInOnlyNotice: (p: string) => `Signed in ${p}.`,
    langToggle: '中文',
  },
  zh: {
    loading: '正在读取 Google Flow 账号状态…',
    retry: '重新读取',
    title: 'Google Flow 账号',
    addAccount: '+ 账号',
    collapse: '收起',
    addPlaceholder: '新账号名，如 render-node',
    openChromeLogin: '打开 Chrome 登录',
    cancel: '取消',
    highest: '切到最高',
    switching: '切换中',
    refreshAll: '刷新全部',
    refreshing: '刷新中',
    creditsUnit: '积分',
    defaultLabel: '当前默认',
    updatedLabel: '更新',
    never: '未刷新',
    none: '未设置',
    empty: '暂未检测到已登录的 Google Flow 账号，点击右上角「+ 账号」即可打开 Chrome 登录。',
    firstLoadHint: '首次打开暂无缓存余额，请点击右上角「刷新全部」读取实时积分。',
    activePill: '当前使用',
    busyPill: (t: string) => `任务中 · ${t}`,
    lockedPill: '已锁定',
    authErrorPill: '需重登',
    shareLabel: (pct: number) => `占 ${pct}%`,
    unread: '未读取',
    unknownEmail: '未知邮箱',
    images24h: (n: number) => `近 24h 生图：${n} 次`,
    busyMsg: (t: string) => `正在后台执行 ${t} 任务，完成后会自动释放；可点「等完刷新」自动更新积分。`,
    staleBrowserMsg: '检测到残留浏览器进程占用该账号，可点「一键解锁」清理并刷新积分。',
    staleSingletonMsg: '检测到残留锁文件（SingletonLock），可点「一键解锁」清理并刷新积分。',
    lockedByProcMsg: '账号被后台进程占用，可点「一键解锁」恢复。',
    lockReleasedMsg: '此前被占用，当前锁已释放，可点「刷新」获取最新积分。',
    missingSessionMsg: '缺少登录会话，请点击「重新登录」打开 Chrome 完成登录。',
    sessionExpiredMsg: '登录会话已失效，可点「无感续期」或「重新登录」。',
    renewFailedMsg: '无感续期未通过，请点击「重新登录」打开 Chrome 登录。',
    waitRefresh: '等完刷新',
    waiting: '等待中',
    unlock: '一键解锁',
    unlocking: '解锁中',
    forceUnlock: '强制解锁',
    confirmForceUnlock: '确认强制解锁',
    forceUnlockWarn: (t: string) => `该账号正在执行 ${t} 任务，强制解锁会关闭对应后台浏览器（可能中断当前任务）。`,
    renew: '无感续期',
    renewing: '续期中',
    signIn: '重新登录',
    signingIn: '登录中',
    refresh: '刷新',
    use: '切换使用',
    selected: '已选中',
    moreTitle: '更多维护操作',
    drawerLabel: '账号维护',
    footer: '切换后会立即更新 gflow 默认账号，MCP 与终端同步生效。生图不扣视频积分，仅消耗各账号独立每日配额。',
    invalidName: '账号名仅支持字母、数字、下划线和短横线（1–32 位）。',
    refreshingAllProgress: '正在顺序读取全部账号积分，正在运行任务的账号会自动跳过…',
    refreshingOneProgress: (p: string) => `正在读取 ${p} 的实时积分…`,
    waitingOneProgress: (p: string) => `正在等待 ${p} 的当前任务结束后自动刷新积分（最长 3 分钟）…`,
    unlockingProgress: (p: string) => `正在解锁 ${p}（清理残留进程与锁文件）并验证积分…`,
    renewingProgress: (p: string) => `正在为 ${p} 无感续期会话…`,
    loginProgress: (p: string) => `已为 ${p} 弹出 Chrome 登录窗口，请在窗口内登录并进入 Flow 主界面…`,
    switchedNotice: (p: string) => `已切换默认账号为 ${p}（MCP 与 CLI 已同步生效）`,
    alreadyHighestNotice: (p: string, c: number) => `当前账号 ${p} 已是积分最高（${c.toLocaleString('en-US')} 积分）`,
    refreshedOneNotice: (p: string, c: number) => `已刷新 ${p} 的积分：${c.toLocaleString('en-US')}`,
    profileBusyNotice: (p: string) => `${p} 正在执行生成任务，请点击该行的「等完刷新」自动等待完成后更新积分。`,
    unlockedRefreshedNotice: (p: string, c: number) => `已解锁 ${p} 并刷新积分：${c.toLocaleString('en-US')}`,
    unlockedOnlyNotice: (p: string, n: number) => `已清理 ${p} 的 ${n} 个残留进程与锁文件`,
    renewedRefreshedNotice: (p: string, c: number) => `${p} 已无感续期并刷新积分：${c.toLocaleString('en-US')}`,
    renewedOnlyNotice: (p: string) => `${p} 会话续期完成`,
    loggedInRefreshedNotice: (p: string, c: number) => `${p} 登录成功并已读取积分：${c.toLocaleString('en-US')}`,
    loggedInOnlyNotice: (p: string) => `${p} 登录成功`,
    langToggle: 'EN',
  },
} as const;

const SEGMENT_COLORS = ['var(--seg-0)', 'var(--seg-1)', 'var(--seg-2)', 'var(--seg-3)', 'var(--seg-4)'];
const POLL_INTERVAL_MS = 8000;

function detectInitialLang(hostLocale?: string): Lang {
  const candidate = (hostLocale || navigator.language || '').toLowerCase();
  return candidate.startsWith('zh') ? 'zh' : 'en';
}

const app = new App({ name: 'gflow-panel', version: '1.1.0' }, {});

let lang: Lang = detectInitialLang();
let state: PanelState | null = null;
let busyAll = false;
let busyAction: { type: string; profile?: string } | null = null;
let receivedInitialResult = false;
let localNotice: string | null = null;
let localError: string | null = null;

let showAddBar = false;
let addProfileName = '';
let expandedToolsProfile: string | null = null;
let confirmForceUnlockProfile: string | null = null;
let pollTimer: number | null = null;

function t() {
  return I18N[lang];
}

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function formatTime(iso: string | null): string {
  if (!iso) return t().never;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return t().never;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function localizeNotice(s: PanelState): string | null {
  const m = (s.noticeMeta || {}) as Record<string, unknown>;
  const dict = t();
  switch (s.noticeCode) {
    case 'switched':
      return dict.switchedNotice(String(m.profile || ''));
    case 'already_highest':
      return dict.alreadyHighestNotice(String(m.profile || ''), Number(m.credits || 0));
    case 'refreshed_one':
      return dict.refreshedOneNotice(String(m.profile || ''), Number(m.credits || 0));
    case 'profile_busy':
      return dict.profileBusyNotice(String(m.profile || ''));
    case 'unlocked_and_refreshed':
      return dict.unlockedRefreshedNotice(String(m.profile || ''), Number(m.credits || 0));
    case 'unlocked_only':
      return dict.unlockedOnlyNotice(String(m.profile || ''), Number(m.cleaned || 0));
    case 'renewed_and_refreshed':
      return dict.renewedRefreshedNotice(String(m.profile || ''), Number(m.credits || 0));
    case 'renewed_only':
      return dict.renewedOnlyNotice(String(m.profile || ''));
    case 'logged_in_and_refreshed':
      return dict.loggedInRefreshedNotice(String(m.profile || ''), Number(m.credits || 0));
    case 'logged_in_only':
      return dict.loggedInOnlyNotice(String(m.profile || ''));
    case 'refreshed_all_summary': {
      const okCount = Number(m.okCount || 0);
      const totalCount = Number(m.totalCount || 0);
      const busyNames = Array.isArray(m.busyNames) ? m.busyNames : [];
      const lockedNames = Array.isArray(m.lockedNames) ? m.lockedNames : [];
      const authErrorNames = Array.isArray(m.authErrorNames) ? m.authErrorNames : [];
      const otherFailedNames = Array.isArray(m.otherFailedNames) ? m.otherFailedNames : [];
      if (lang === 'zh') {
        const parts: string[] = [];
        if (!busyNames.length && !lockedNames.length && !authErrorNames.length && !otherFailedNames.length) {
          parts.push(`已刷新全部 ${totalCount} 个账号的积分`);
        } else if (okCount > 0) {
          parts.push(`已刷新 ${okCount} 个账号`);
        }
        if (busyNames.length > 0) parts.push(`${busyNames.join('、')} 正在执行任务，已跳过刷新（可点「等完刷新」）`);
        return parts.length > 0 ? parts.join('；') : null;
      }
      return s.notice || null;
    }
    default:
      return s.notice || null;
  }
}

function localizeError(s: PanelState): string | null {
  const m = (s.errorMeta || {}) as Record<string, unknown>;
  if (s.errorCode === 'refreshed_all_errors' && lang === 'zh') {
    const lockedNames = Array.isArray(m.lockedNames) ? m.lockedNames : [];
    const authErrorNames = Array.isArray(m.authErrorNames) ? m.authErrorNames : [];
    const otherFailedNames = Array.isArray(m.otherFailedNames) ? m.otherFailedNames : [];
    const parts: string[] = [];
    if (lockedNames.length > 0) parts.push(`以下账号被占用：${lockedNames.join('、')}（可点「一键解锁」）`);
    if (authErrorNames.length > 0) parts.push(`以下账号登录失效：${authErrorNames.join('、')}（可点「无感续期」或「重新登录」）`);
    if (otherFailedNames.length > 0) parts.push(`以下账号读取异常：${otherFailedNames.join('、')}`);
    return parts.length > 0 ? parts.join('；') : s.error || null;
  }
  if (s.errorCode === 'renew_failed' && lang === 'zh') {
    return `${String(m.profile || '')} 无感续期未通过，请点击「重新登录」。`;
  }
  if (s.errorCode === 'operation_in_progress' && lang === 'zh') {
    return '已有刷新或登录任务正在运行，请稍候完成后再试。';
  }
  if (s.errorCode === 'no_highest_candidate' && lang === 'zh') {
    return '没有可用的已登录且含积分记录的账号，请先点击「刷新全部」。';
  }
  return s.error || null;
}

function localizeAccountError(acc: AccountItem): string | null {
  const dict = t();
  switch (acc.lastErrorCode) {
    case 'stale_browser':
      return dict.staleBrowserMsg;
    case 'stale_singleton':
      return dict.staleSingletonMsg;
    case 'locked_by_process':
      return dict.lockedByProcMsg;
    case 'lock_released':
      return dict.lockReleasedMsg;
    case 'missing_session':
      return dict.missingSessionMsg;
    case 'session_expired':
      return dict.sessionExpiredMsg;
    case 'renew_failed':
      return dict.renewFailedMsg;
    default:
      return acc.lastError || null;
  }
}

function suggestNextProfileName(): string {
  const existing = new Set((state?.accounts || []).map((a) => a.name));
  for (let i = 2; i <= 20; i += 1) {
    const candidate = `acc${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `acc${existing.size + 1}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isAnyBusy(): boolean {
  return busyAll || busyAction !== null;
}

function isActionBusy(type: string, profile?: string): boolean {
  return busyAction?.type === type && (profile === undefined || busyAction.profile === profile);
}

function createSpinner(): HTMLElement {
  return el('span', 'spinner');
}

function makeLabelButton(label: string, busyLabel: string, isBusy: boolean, className: string): HTMLButtonElement {
  const btn = el('button', className);
  if (isBusy) {
    btn.appendChild(createSpinner());
    btn.appendChild(document.createTextNode(busyLabel));
  } else {
    btn.textContent = label;
  }
  return btn;
}

function syncBusyPoll() {
  const hasBusyAccount = Boolean(state?.accounts.some((a) => a.lockState === 'busy'));
  if (hasBusyAccount && pollTimer === null) {
    pollTimer = window.setInterval(() => {
      if (isAnyBusy()) return;
      void app
        .callServerTool({ name: 'app_get_state', arguments: {} })
        .then((res) => {
          const r = res as { structuredContent?: unknown };
          if (r?.structuredContent && typeof r.structuredContent === 'object') {
            state = r.structuredContent as PanelState;
            syncBusyPoll();
            render();
          }
        })
        .catch(() => {
          // Silent background poll error
        });
    }, POLL_INTERVAL_MS);
  } else if (!hasBusyAccount && pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function syncModelContext(activeProfile: string | null) {
  if (!activeProfile) return;
  try {
    const caps = app.getHostCapabilities();
    if (!caps?.updateModelContext) return;
    await app.updateModelContext({
      content: [
        {
          type: 'text',
          text: `User selected Google Flow active default profile: ${activeProfile}. Use profile="${activeProfile}" unless it hits an uncharged quota/credit limit.`,
          _meta: {
            'com.google.antigravity/ui': {
              label: `Flow profile: ${activeProfile}`,
              description: `Default Google Flow profile switched to ${activeProfile}`,
            },
          },
        },
      ],
    });
  } catch {
    // Non-fatal on surfaces without updateModelContext
  }
}

function applyResult(result: {
  structuredContent?: unknown;
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
}) {
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    state = result.structuredContent as PanelState;
    localNotice = localizeNotice(state);
    localError = localizeError(state);
    receivedInitialResult = true;
    syncBusyPoll();
    render();
    return;
  }
  const text = result?.content?.find((c) => c.type === 'text' && c.text)?.text;
  if (text && result?.isError) {
    localError = text;
    render();
  }
}

async function callPanelTool(name: string, args: Record<string, unknown>) {
  const result = await app.callServerTool({ name, arguments: args });
  applyResult(
    result as {
      structuredContent?: unknown;
      isError?: boolean;
      content?: Array<{ type: string; text?: string }>;
    },
  );
  return result;
}

async function onRefreshAll() {
  if (isAnyBusy()) return;
  busyAll = true;
  localError = null;
  localNotice = t().refreshingAllProgress;
  render();
  try {
    await callPanelTool('app_refresh_credits', {});
  } catch (err) {
    localNotice = null;
    localError = err instanceof Error ? err.message : 'Refresh failed.';
  } finally {
    busyAll = false;
    render();
  }
}

async function onRefreshOne(profile: string, waitForLock = false) {
  if (isAnyBusy()) return;
  busyAction = { type: waitForLock ? 'wait_refresh' : 'refresh', profile };
  localError = null;
  localNotice = waitForLock ? t().waitingOneProgress(profile) : t().refreshingOneProgress(profile);
  render();
  try {
    await callPanelTool('app_refresh_credits', { profile, waitForLock });
  } catch (err) {
    localNotice = null;
    localError = err instanceof Error ? err.message : `Failed to refresh ${profile}.`;
  } finally {
    busyAction = null;
    render();
  }
}

async function onSwitchProfile(profile: string) {
  if (isAnyBusy()) return;
  busyAction = { type: 'switch', profile };
  localError = null;
  localNotice = null;
  render();
  try {
    await callPanelTool('app_switch_profile', { profile });
    if (state?.activeProfile === profile) {
      await syncModelContext(profile);
    }
  } catch (err) {
    localError = err instanceof Error ? err.message : `Failed to switch to ${profile}.`;
  } finally {
    busyAction = null;
    render();
  }
}

async function onSelectHighest() {
  if (isAnyBusy()) return;
  busyAction = { type: 'highest' };
  localError = null;
  localNotice = null;
  render();
  try {
    await callPanelTool('app_select_highest', {});
    if (state?.activeProfile) {
      await syncModelContext(state.activeProfile);
    }
  } catch (err) {
    localError = err instanceof Error ? err.message : 'Failed to switch to highest profile.';
  } finally {
    busyAction = null;
    render();
  }
}

async function onUnlockProfile(profile: string, force = false) {
  if (isAnyBusy()) return;
  confirmForceUnlockProfile = null;
  expandedToolsProfile = null;
  busyAction = { type: 'unlock', profile };
  localError = null;
  localNotice = t().unlockingProgress(profile);
  render();
  try {
    await callPanelTool('app_unlock_profile', { profile, force });
  } catch (err) {
    localNotice = null;
    localError = err instanceof Error ? err.message : `Failed to unlock ${profile}.`;
  } finally {
    busyAction = null;
    render();
  }
}

async function onRenewProfile(profile: string) {
  if (isAnyBusy()) return;
  expandedToolsProfile = null;
  busyAction = { type: 'renew', profile };
  localError = null;
  localNotice = t().renewingProgress(profile);
  render();
  try {
    await callPanelTool('app_renew_profile', { profile });
  } catch (err) {
    localNotice = null;
    localError = err instanceof Error ? err.message : `Failed to renew ${profile}.`;
  } finally {
    busyAction = null;
    render();
  }
}

async function onLoginProfile(profile: string, fromAddBar = false) {
  const target = profile.trim();
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(target)) {
    localError = t().invalidName;
    render();
    return;
  }
  if (isAnyBusy()) return;
  expandedToolsProfile = null;
  if (fromAddBar) showAddBar = false;
  busyAction = { type: 'login', profile: target };
  localError = null;
  localNotice = t().loginProgress(target);
  render();
  try {
    await callPanelTool('app_login_profile', { profile: target });
    addProfileName = '';
  } catch (err) {
    localNotice = null;
    localError = err instanceof Error ? err.message : `Sign-in failed for ${target}.`;
  } finally {
    busyAction = null;
    render();
  }
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;
  const dict = t();
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  root.replaceChildren();

  if (!state) {
    if (localError) {
      root.appendChild(el('div', 'banner banner-error', localError));
      const retry = el('button', 'btn-subtle', dict.retry);
      retry.style.marginTop = '8px';
      retry.addEventListener('click', () => {
        localError = null;
        void callPanelTool('app_get_state', {});
      });
      root.appendChild(retry);
      return;
    }
    root.appendChild(el('div', 'empty', dict.loading));
    return;
  }

  const busy = isAnyBusy();

  // Header
  const header = el('div', 'header');
  const titleRow = el('div', 'title-row');
  titleRow.appendChild(el('h1', 'title', dict.title));

  const langBtn = el('button', 'btn-lang', dict.langToggle);
  langBtn.addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    if (state && !isAnyBusy()) {
      localNotice = localizeNotice(state);
      localError = localizeError(state);
    }
    render();
  });
  titleRow.appendChild(langBtn);
  header.appendChild(titleRow);

  const headerActions = el('div', 'header-actions');

  const btnAdd = el('button', 'btn-subtle', showAddBar ? dict.collapse : dict.addAccount);
  btnAdd.disabled = busy;
  btnAdd.addEventListener('click', () => {
    showAddBar = !showAddBar;
    if (showAddBar && !addProfileName) {
      addProfileName = suggestNextProfileName();
    }
    render();
  });
  headerActions.appendChild(btnAdd);

  const btnHighest = makeLabelButton(dict.highest, dict.switching, isActionBusy('highest'), 'btn-subtle');
  btnHighest.disabled = busy || state.accounts.length === 0;
  btnHighest.addEventListener('click', () => void onSelectHighest());
  headerActions.appendChild(btnHighest);

  const btnRefreshAll = makeLabelButton(dict.refreshAll, dict.refreshing, busyAll, '');
  btnRefreshAll.disabled = busy;
  btnRefreshAll.addEventListener('click', () => void onRefreshAll());
  headerActions.appendChild(btnRefreshAll);

  header.appendChild(headerActions);
  root.appendChild(header);

  // Add account bar
  if (showAddBar) {
    const addBar = el('div', 'add-bar');
    const input = el('input', 'add-input');
    input.type = 'text';
    input.placeholder = dict.addPlaceholder;
    input.value = addProfileName;
    input.addEventListener('input', () => {
      addProfileName = input.value;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        void onLoginProfile(addProfileName, true);
      }
    });
    addBar.appendChild(input);

    const loginBtn = el('button', 'btn-primary', dict.openChromeLogin);
    loginBtn.disabled = busy;
    loginBtn.addEventListener('click', () => void onLoginProfile(addProfileName, true));
    addBar.appendChild(loginBtn);

    const cancelBtn = el('button', 'btn-subtle', dict.cancel);
    cancelBtn.disabled = busy;
    cancelBtn.addEventListener('click', () => {
      showAddBar = false;
      render();
    });
    addBar.appendChild(cancelBtn);

    root.appendChild(addBar);
  }

  // Summary block
  const summary = el('div', 'summary');
  const totalWrap = el('div');
  const totalText = state.hasAnyCredits === false && state.totalCredits === 0 ? '—' : formatNumber(state.totalCredits);
  totalWrap.appendChild(el('span', 'total-figure', totalText));
  totalWrap.appendChild(el('span', 'total-unit', dict.creditsUnit));
  summary.appendChild(totalWrap);

  const sep = lang === 'zh' ? '：' : ': ';
  const space = lang === 'zh' ? '　' : ' · ';
  summary.appendChild(
    el(
      'div',
      'meta-line',
      `${dict.defaultLabel}${sep}${state.activeProfile || dict.none}${space}${dict.updatedLabel}${sep}${formatTime(state.lastUpdated)}`,
    ),
  );

  if (state.totalCredits > 0 && state.accounts.length > 0) {
    const segBar = el('div', 'segment-bar');
    state.accounts.forEach((acc, idx) => {
      if (typeof acc.credits !== 'number' || acc.credits <= 0) return;
      const pct = (acc.credits / state.totalCredits) * 100;
      const seg = el('div', 'segment');
      seg.style.width = `${pct.toFixed(2)}%`;
      seg.style.background = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
      seg.title = `${acc.name}: ${formatNumber(acc.credits)} (${Math.round(pct)}%)`;
      segBar.appendChild(seg);
    });
    summary.appendChild(segBar);
  }
  root.appendChild(summary);

  // Notices / errors
  if (localError) {
    root.appendChild(el('div', 'banner banner-error', localError));
  } else if (localNotice) {
    root.appendChild(el('div', 'banner banner-notice', localNotice));
  } else if (state.accounts.length > 0 && state.hasAnyCredits === false) {
    root.appendChild(el('div', 'banner banner-notice', dict.firstLoadHint));
  }

  // Accounts list
  if (state.accounts.length === 0) {
    root.appendChild(el('div', 'empty', dict.empty));
  } else {
    const list = el('div', 'list');
    state.accounts.forEach((acc, idx) => {
      const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
      const lockState = acc.lockState || (acc.cookiesPresent ? 'ok' : 'auth_error');
      const row = el('div', acc.isDefault ? 'row is-active' : 'row');

      const rowTop = el('div', 'row-top');
      const identity = el('div', 'identity');
      const nameLine = el('div', 'name-line');

      const dot = el('span', 'status-dot');
      if (lockState === 'busy') dot.classList.add('is-busy');
      else if (lockState === 'locked') dot.classList.add('is-warn');
      else if (lockState === 'auth_error' || acc.creditStatus === 'error') dot.classList.add('is-error');
      nameLine.appendChild(dot);

      nameLine.appendChild(el('span', 'profile-name', acc.name));

      if (acc.isDefault) nameLine.appendChild(el('span', 'pill active-pill', dict.activePill));
      if (lockState === 'busy') nameLine.appendChild(el('span', 'pill busy-pill', dict.busyPill(acc.activeTask?.taskType || 'task')));
      else if (lockState === 'locked') nameLine.appendChild(el('span', 'pill warn-pill', dict.lockedPill));
      else if (lockState === 'auth_error') nameLine.appendChild(el('span', 'pill error-pill', dict.authErrorPill));

      identity.appendChild(nameLine);
      identity.appendChild(el('div', 'email', acc.email || dict.unknownEmail));
      rowTop.appendChild(identity);

      const creditsCol = el('div', 'credits-col');
      const creditsText = typeof acc.credits === 'number' ? formatNumber(acc.credits) : '—';
      creditsCol.appendChild(el('div', 'credits-num', creditsText));
      const pct =
        state && state.totalCredits > 0 && typeof acc.credits === 'number'
          ? Math.round((acc.credits / state.totalCredits) * 100)
          : 0;
      creditsCol.appendChild(el('div', 'credits-sub', typeof acc.credits === 'number' ? dict.shareLabel(pct) : dict.unread));
      rowTop.appendChild(creditsCol);

      row.appendChild(rowTop);

      const barTrack = el('div', 'row-bar-track');
      const barFill = el('div', 'row-bar-fill');
      barFill.style.width = `${pct}%`;
      barFill.style.background = color;
      barTrack.appendChild(barFill);
      row.appendChild(barTrack);

      const localizedAccError = localizeAccountError(acc);
      if (lockState === 'busy') {
        row.appendChild(el('div', 'row-msg is-info', dict.busyMsg(acc.activeTask?.taskType || 'task')));
      } else if (localizedAccError) {
        const cls = lockState === 'locked' ? 'row-msg is-warn' : 'row-msg is-error';
        row.appendChild(el('div', cls, localizedAccError));
      }

      const rowBottom = el('div', 'row-bottom');
      rowBottom.appendChild(el('span', 'usage-note', dict.images24h(acc.imageCount24h)));

      const actions = el('div', 'row-actions');
      if (lockState === 'busy') {
        const waitBtn = makeLabelButton(dict.waitRefresh, dict.waiting, isActionBusy('wait_refresh', acc.name), 'btn-subtle');
        waitBtn.disabled = busy;
        waitBtn.addEventListener('click', () => void onRefreshOne(acc.name, true));
        actions.appendChild(waitBtn);
      } else if (lockState === 'locked') {
        const unlockBtn = makeLabelButton(dict.unlock, dict.unlocking, isActionBusy('unlock', acc.name), 'btn-warn');
        unlockBtn.disabled = busy;
        unlockBtn.addEventListener('click', () => void onUnlockProfile(acc.name, false));
        actions.appendChild(unlockBtn);
      } else if (lockState === 'auth_error') {
        const renewBtn = makeLabelButton(dict.renew, dict.renewing, isActionBusy('renew', acc.name), 'btn-subtle');
        renewBtn.disabled = busy;
        renewBtn.addEventListener('click', () => void onRenewProfile(acc.name));
        actions.appendChild(renewBtn);

        const loginBtn = makeLabelButton(dict.signIn, dict.signingIn, isActionBusy('login', acc.name), 'btn-danger');
        loginBtn.disabled = busy;
        loginBtn.addEventListener('click', () => void onLoginProfile(acc.name, false));
        actions.appendChild(loginBtn);
      } else {
        const refreshBtn = makeLabelButton(dict.refresh, dict.refreshing, isActionBusy('refresh', acc.name), 'btn-subtle');
        refreshBtn.disabled = busy;
        refreshBtn.addEventListener('click', () => void onRefreshOne(acc.name, false));
        actions.appendChild(refreshBtn);
      }

      if (acc.isDefault) {
        const activeBtn = el('button', 'btn-active-tag', dict.selected);
        activeBtn.disabled = true;
        actions.appendChild(activeBtn);
      } else {
        const switchBtn = makeLabelButton(dict.use, dict.switching, isActionBusy('switch', acc.name), 'btn-primary');
        switchBtn.disabled = busy || !acc.cookiesPresent;
        switchBtn.addEventListener('click', () => void onSwitchProfile(acc.name));
        actions.appendChild(switchBtn);
      }

      const moreBtn = el('button', 'btn-icon', '⋯');
      moreBtn.title = dict.moreTitle;
      moreBtn.disabled = busy;
      moreBtn.addEventListener('click', () => {
        expandedToolsProfile = expandedToolsProfile === acc.name ? null : acc.name;
        confirmForceUnlockProfile = null;
        render();
      });
      actions.appendChild(moreBtn);

      rowBottom.appendChild(actions);
      row.appendChild(rowBottom);

      if (expandedToolsProfile === acc.name) {
        const drawer = el('div', 'row-tools');
        drawer.appendChild(el('span', 'row-tools-label', dict.drawerLabel));

        const dRenew = el('button', 'btn-subtle', dict.renew);
        dRenew.disabled = busy;
        dRenew.addEventListener('click', () => void onRenewProfile(acc.name));
        drawer.appendChild(dRenew);

        const dLogin = el('button', 'btn-subtle', dict.signIn);
        dLogin.disabled = busy;
        dLogin.addEventListener('click', () => void onLoginProfile(acc.name, false));
        drawer.appendChild(dLogin);

        const dUnlock = el(
          'button',
          lockState === 'busy' ? 'btn-danger' : 'btn-warn',
          lockState === 'busy' ? dict.forceUnlock : dict.unlock,
        );
        dUnlock.disabled = busy;
        dUnlock.addEventListener('click', () => {
          if (lockState === 'busy') {
            confirmForceUnlockProfile = acc.name;
            render();
          } else {
            void onUnlockProfile(acc.name, false);
          }
        });
        drawer.appendChild(dUnlock);

        row.appendChild(drawer);
      }

      if (confirmForceUnlockProfile === acc.name) {
        const confirmBox = el('div', 'inline-confirm');
        confirmBox.appendChild(el('span', '', dict.forceUnlockWarn(acc.activeTask?.taskType || 'task')));
        const cActions = el('div', 'inline-confirm-actions');
        const cCancel = el('button', 'btn-subtle', dict.cancel);
        cCancel.addEventListener('click', () => {
          confirmForceUnlockProfile = null;
          render();
        });
        const cConfirm = el('button', 'btn-danger', dict.confirmForceUnlock);
        cConfirm.addEventListener('click', () => void onUnlockProfile(acc.name, true));
        cActions.appendChild(cCancel);
        cActions.appendChild(cConfirm);
        confirmBox.appendChild(cActions);
        row.appendChild(confirmBox);
      }

      list.appendChild(row);
    });
    root.appendChild(list);
  }

  root.appendChild(el('div', 'footer', dict.footer));
}

app.ontoolinput = () => {
  if (!state) render();
};

app.ontoolresult = (result) => {
  applyResult(
    result as {
      structuredContent?: unknown;
      isError?: boolean;
      content?: Array<{ type: string; text?: string }>;
    },
  );
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.locale) {
    lang = detectInitialLang(ctx.locale);
    render();
  }
};

async function init() {
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    if (ctx?.locale) lang = detectInitialLang(ctx.locale);
  } catch (err) {
    localError = err instanceof Error ? err.message : 'Unable to connect to host.';
    render();
    return;
  }

  setTimeout(() => {
    if (!receivedInitialResult && !state) {
      void callPanelTool('app_get_state', {}).catch((err) => {
        localError = err instanceof Error ? err.message : 'Failed to load profiles.';
        render();
      });
    }
  }, 250);
}

void init();
