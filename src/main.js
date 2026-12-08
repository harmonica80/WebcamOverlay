const { app, BrowserWindow, ipcMain, globalShortcut, screen, session, Tray, Menu, nativeImage, shell, dialog, net, systemPreferences } = require('electron');
const IS_MAC = process.platform === 'darwin';
const fs = require('fs');
const path = require('path');
// Chromium currently ignores WebGPU powerPreference on Windows.
app.commandLine.appendSwitch('force_high_performance_gpu');

let settingsWindow;
let quickPositionWindow;
let quickPositionRequestedVisible = false;
let effectsPanelWindow;
let effectsPanelRequestedVisible = false;
let overlays = [];
let displayMode = 0;
let activeSingleSource = 0;
let config;
let tray;
const dragSessions = new Map();
const overlaySizes = new Map();
const resizeAnimations = new Map();
let saveTimer;
let shuttingDown = false;
const overlayHealth = [0, 1].map(() => ({ lastBeat: Date.now(), pending: null, attempts: [], unresponsiveAt: 0 }));
const QUICK_PANEL_WIDTH = 270;
const QUICK_PANEL_COLLAPSED_HEIGHT = 46;
const QUICK_PANEL_SINGLE_HEIGHT = 330;
const QUICK_PANEL_DUAL_HEIGHT = 280;
const EFFECTS_PANEL_WIDTH = 320;
const EFFECTS_PANEL_HEIGHT = 540;

const defaults = {
  schemaVersion: 2,
  rememberSettings: false,
  sources: ['', ''],
  sourceNames: ['攝影機 1', '攝影機 2'],
  sourceResolutions: ['auto', 'auto'],
  displayMode: 0,
  activeSingleSource: 0,
  overlayBounds: [
    { width: 420, height: 236 },
    { width: 420, height: 236 }
  ],
  appearance: { shape: 'rounded', borderColor: '#ffffff', borderWidth: 5, radius: 20, shadow: true },
  video: { brightness: 100, contrast: 100, saturation: 100, hue: 0, background: 'original', backgroundImage: 'classroom', virtualType:'scene', backgroundColor:'#7bb7e8', backgroundData:'', matteQuality: 'rvm', matteEdge: 15, matteFeather: 25, matteStability: 40, blur: 14, mirror: false, fit: 'cover' },
  sourceOptions: [],
  decorations: [{ enabled: false }, { enabled: false }],
  quickPanel: { bounds: { width: QUICK_PANEL_WIDTH, height: QUICK_PANEL_SINGLE_HEIGHT }, alwaysOnTop: true, mode: 'single', sourceIndex: 0, collapsed: false },
  effectsPanel: { bounds: { width: EFFECTS_PANEL_WIDTH, height: EFFECTS_PANEL_HEIGHT }, alwaysOnTop: true, collapsed: false, tab: 'effects', fxTarget: '1', duration: '5' },
  hotkeys: { cycle: 'Ctrl+Alt+C', hide: 'Ctrl+Alt+0', one: 'Ctrl+Alt+1', two: 'Ctrl+Alt+2', swap: 'Ctrl+Alt+S', effects: 'Ctrl+Alt+E' }
};

let cachedConfigPath;
function configPath() {
  if (cachedConfigPath) return cachedConfigPath;
  // macOS：執行檔位於 .app 套件內，寫入會破壞簽章；一律改存使用者資料夾
  // （~/Library/Application Support/WebcamOverlay）。
  if (IS_MAC && app.isPackaged) {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    return (cachedConfigPath = path.join(dir, 'settings.json'));
  }
  // electron-builder 的 portable 啟動器會把應用程式解壓到暫存目錄；
  // PORTABLE_EXECUTABLE_DIR 才是使用者實際存放 EXE 的固定位置。
  const portableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
  const base = app.isPackaged
    ? (portableDirectory ? path.resolve(portableDirectory) : path.dirname(process.execPath))
    : path.join(__dirname, '..');
  const local = path.join(base, 'Data');
  try {
    fs.mkdirSync(local, { recursive: true });
    fs.accessSync(local, fs.constants.W_OK);
    return (cachedConfigPath = path.join(local, 'settings.json'));
  } catch {
    return (cachedConfigPath = path.join(app.getPath('userData'), 'settings.json'));
  }
}

// Write to a temporary file first so a crash or power loss cannot leave half a settings file.
function writeFileAtomic(file, text) {
  const temporary = file + '.tmp';
  fs.writeFileSync(temporary, text);
  fs.renameSync(temporary, file);
}

function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    if (saved.rememberSettings !== true) return structuredClone(defaults);
    if (!saved.schemaVersion) {
      saved.appearance = { ...saved.appearance, borderWidth: 5, radius: 20 };
      saved.schemaVersion = 1;
    }
    if (saved.hotkeys) {
      for (const key of Object.keys(saved.hotkeys)) saved.hotkeys[key] = saved.hotkeys[key].replace(/CommandOrControl/gi, 'Ctrl');
    }
    const merged = { ...defaults, ...saved, appearance: { ...defaults.appearance, ...saved.appearance }, video: { ...defaults.video, ...saved.video }, hotkeys: { ...defaults.hotkeys, ...saved.hotkeys } };
    merged.sourceResolutions = [0, 1].map(index => saved.sourceResolutions?.[index] || 'auto');
    merged.sourceOptions = [0, 1].map(index => ({
      appearance: { ...merged.appearance, ...(saved.sourceOptions?.[index]?.appearance || {}) },
      video: { ...merged.video, ...(saved.sourceOptions?.[index]?.video || {}) }
    }));
    merged.schemaVersion = 2;
    merged.decorations = [0, 1].map(i => ({ ...(saved.decorations?.[i] || { enabled: false }) }));
    return merged;
  } catch { return structuredClone(defaults); }
}

function ensureSourceOptions() {
  if (!Array.isArray(config.sourceOptions) || config.sourceOptions.length < 2) {
    config.sourceOptions = [0, 1].map(() => ({
      appearance: { ...config.appearance },
      video: { ...config.video }
    }));
  }
}

function optionsForSource(index) {
  ensureSourceOptions();
  return { ...(config.sourceOptions[index] || { appearance: config.appearance, video: config.video }), decoration: config.decorations?.[index] || { enabled: false } };
}

function saveConfig() {
  if (!config) return;
  ensureSourceOptions();
  config.displayMode = displayMode;
  config.activeSingleSource = activeSingleSource;
  config.overlayBounds = overlays.map((w, i) => w && !w.isDestroyed() ? w.getBounds() : config.overlayBounds[i]);
  if (quickPositionWindow && !quickPositionWindow.isDestroyed()) config.quickPanel.bounds = quickPositionWindow.getBounds();
  if (effectsPanelWindow && !effectsPanelWindow.isDestroyed()) config.effectsPanel = { ...defaults.effectsPanel, ...config.effectsPanel, bounds: effectsPanelWindow.getBounds() };
  writeFileAtomic(configPath(), JSON.stringify(config.rememberSettings ? config : { rememberSettings: false }, null, 2));
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveConfig, 350);
}

function createOverlay(index) {
  const saved = config.overlayBounds[index] || defaults.overlayBounds[index];
  const normalizedWidth = Math.max(180, Math.min(1100, Number(saved.width) || 420));
  const normalizedHeight = optionsForSource(sourceForOverlay(index)).appearance.shape === 'circle' ? normalizedWidth : Math.round(normalizedWidth * 9 / 16);
  overlaySizes.set(index, { width: normalizedWidth, height: normalizedHeight });
  const area = screen.getPrimaryDisplay().workArea;
  const fallbackX = area.x + area.width - normalizedWidth - 28;
  const fallbackY = area.y + 28 + index * (normalizedHeight + 24);
  const win = new BrowserWindow({
    x: Number.isFinite(saved.x) ? saved.x : fallbackX,
    y: Number.isFinite(saved.y) ? saved.y : fallbackY,
    width: normalizedWidth, height: normalizedHeight,
    minWidth: 180, minHeight: 101,
    frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: true, skipTaskbar: true, show: false,
    // macOS 會替透明視窗加上方形系統陰影，圓形／圓角外框改由 CSS 自行繪製。
    hasShadow: !IS_MAC,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, backgroundThrottling: false }
  });
  win.setResizable(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'overlay.html'), { query: { index: String(index) } });
  win.on('moved', scheduleSave);
  win.on('resized', scheduleSave);
  win.on('blur', () => ensureOverlayVisible(index));
  overlayHealth[index].lastBeat = Date.now();
  overlayHealth[index].unresponsiveAt = 0;
  win.webContents.on('did-finish-load', () => {
    if (overlays[index] !== win || shuttingDown) return;
    overlayHealth[index].lastBeat = Date.now();
    diagnostic('overlay-loaded', { index });
    refreshOverlays();
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    if (overlays[index] !== win) return;
    diagnostic('renderer-gone', { index, reason: details.reason, exitCode: details.exitCode });
    requestOverlayRecovery(index, 'renderer-gone');
  });
  win.on('unresponsive', () => { overlayHealth[index].unresponsiveAt = Date.now(); diagnostic('unresponsive', { index }); });
  win.on('responsive', () => { overlayHealth[index].unresponsiveAt = 0; });
  win.on('closed', () => {
    if (overlays[index] !== win) return;
    overlays[index] = null;
    diagnostic('overlay-closed', { index });
    requestOverlayRecovery(index, 'window-closed');
  });
  return win;
}


// Bounded event log: no camera frames, device names, or device identifiers.
function diagnostic(event, details = {}) {
  try {
    const file = path.join(path.dirname(configPath()), 'diagnostics.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) {
      fs.copyFileSync(file, file + '.1'); fs.writeFileSync(file, '');
    }
    fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, ...details }) + '\n');
  } catch { /* A logging failure must not interrupt video. */ }
}
function requestOverlayRecovery(index, reason, manual = false) {
  if (shuttingDown || app.isQuiting) return false;
  const health = overlayHealth[index];
  if (health.pending) return false;
  const now = Date.now();
  health.attempts = health.attempts.filter(t => now - t < 60000);
  const delay = !manual && health.attempts.length >= 3 ? 60000 : 250;
  diagnostic('recovery-scheduled', { index, reason, delay });
  health.pending = setTimeout(() => {
    health.pending = null;
    if (shuttingDown || app.isQuiting) return;
    health.attempts.push(Date.now());
    const old = overlays[index];
    if (old && !old.isDestroyed()) config.overlayBounds[index] = old.getBounds();
    // Detach before destroy so intentional closure cannot schedule another restart.
    overlays[index] = null;
    dragSessions.delete(index);
    const animation = resizeAnimations.get(index);
    if (animation?.timer) clearInterval(animation.timer);
    resizeAnimations.delete(index);
    if (old && !old.isDestroyed()) old.destroy();
    try {
      overlays[index] = createOverlay(index);
      diagnostic('overlay-recreated', { index, reason });
    } catch (error) {
      diagnostic('recovery-failed', { index, message: String(error) });
      requestOverlayRecovery(index, 'recreate-failed');
    }
  }, delay);
  return true;
}
function checkOverlayHealth() {
  if (shuttingDown) return;
  [0, 1].forEach(index => {
    if (displayMode === 0 || (displayMode === 1 && index === 1)) return;
    const win = overlays[index], health = overlayHealth[index];
    if (!win || win.isDestroyed()) { requestOverlayRecovery(index, 'missing-window'); return; }
    if (win.isMinimized()) { win.restore(); diagnostic('window-restored', { index }); }
    if (Date.now() - health.lastBeat > 30000 || (health.unresponsiveAt && Date.now() - health.unresponsiveAt > 15000)) {
      requestOverlayRecovery(index, 'heartbeat-timeout');
    }
  });
}

function ensureOverlayVisible(index) {
  const win = overlays[index];
  if (!win || win.isDestroyed() || displayMode === 0 || (displayMode === 1 && index === 1)) return;
  if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver');
  if (!win.isVisible()) win.showInactive();
}

function ensureQuickPositionOnTop() {
  if (!quickPositionRequestedVisible || !quickPositionWindow || quickPositionWindow.isDestroyed()) return;
  if (quickPositionWindow.isMinimized()) quickPositionWindow.restore();
  if (!quickPositionWindow.isVisible()) quickPositionWindow.showInactive();
  if (config.quickPanel?.alwaysOnTop === false) return;
  if (!quickPositionWindow.isAlwaysOnTop()) quickPositionWindow.setAlwaysOnTop(true, 'screen-saver');
}

function raiseQuickPositionOnTop() {
  ensureQuickPositionOnTop();
  if (!quickPositionWindow || quickPositionWindow.isDestroyed() || !quickPositionWindow.isVisible()) return;
  if (config.quickPanel?.alwaysOnTop === false) return;
  quickPositionWindow.moveTop();
}

function restoreQuickPositionAfterSettingsChange() {
  if (!quickPositionRequestedVisible) return;
  setTimeout(() => {
    ensureQuickPositionOnTop();
    if (config.quickPanel?.alwaysOnTop !== false) raiseQuickPositionOnTop();
  }, 80);
}

function hideQuickPositionWindow() {
  quickPositionRequestedVisible = false;
  quickPositionWindow?.hide();
  scheduleSave();
}

function ensureAllOverlaysVisible() {
  overlays.forEach((_win, index) => ensureOverlayVisible(index));
  ensureQuickPositionOnTop();
  ensureEffectsPanelOnTop();
}

function createSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show(); settingsWindow.focus(); return;
  }
  settingsWindow = new BrowserWindow({
    width: 780, height: 610, minWidth: 700, minHeight: 540,
    title: `Webcam Overlay 設定 v${app.getVersion()}`,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
  settingsWindow.webContents.on('page-title-updated', event => {
    event.preventDefault();
    settingsWindow?.setTitle(`Webcam Overlay 設定 v${app.getVersion()}`);
  });
  settingsWindow.on('minimize', restoreQuickPositionAfterSettingsChange);
  settingsWindow.on('hide', restoreQuickPositionAfterSettingsChange);
  settingsWindow.on('close', event => {
    if (app.isQuiting) return;
    event.preventDefault();
    dialog.showMessageBox(settingsWindow, {
      type: 'question',
      title: '關閉 Webcam Overlay 設定',
      message: '要結束程式，還是僅關閉設定視窗？',
      buttons: ['僅關閉視窗', '結束程式'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    }).then(result => {
      if (result.response === 1) {
        app.isQuiting = true;
        app.quit();
      } else if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.hide();
        restoreQuickPositionAfterSettingsChange();
      }
    });
  });
  settingsWindow.on('closed', () => { settingsWindow = null; });
}

function createQuickPositionWindow() {
  quickPositionRequestedVisible = true;
  if (quickPositionWindow && !quickPositionWindow.isDestroyed()) {
    if (quickPositionWindow.isMinimized()) quickPositionWindow.restore();
    quickPositionWindow.show(); quickPositionWindow.focus(); raiseQuickPositionOnTop(); return;
  }
  const saved = config.quickPanel?.bounds || defaults.quickPanel.bounds;
  const width = QUICK_PANEL_WIDTH;
  const expandedHeight = config.quickPanel?.mode === 'dual' ? QUICK_PANEL_DUAL_HEIGHT : QUICK_PANEL_SINGLE_HEIGHT;
  const collapsedHeight = QUICK_PANEL_COLLAPSED_HEIGHT;
  const height = config.quickPanel?.collapsed === true ? collapsedHeight : expandedHeight;
  const area = screen.getPrimaryDisplay().workArea;
  const candidate = { x: Number.isFinite(saved.x) ? saved.x : area.x + area.width - width - 30, y: Number.isFinite(saved.y) ? saved.y : area.y + 30, width, height };
  const visibleArea = screen.getDisplayMatching(candidate).workArea;
  const x = Math.max(visibleArea.x, Math.min(candidate.x, visibleArea.x + visibleArea.width - width));
  const y = Math.max(visibleArea.y, Math.min(candidate.y, visibleArea.y + visibleArea.height - height));
  quickPositionWindow = new BrowserWindow({
    x, y, width, height, minWidth: width, minHeight: collapsedHeight, maxWidth: width, maxHeight: QUICK_PANEL_SINGLE_HEIGHT,
    frame: false, resizable: false, alwaysOnTop: config.quickPanel?.alwaysOnTop !== false,
    skipTaskbar: true, show: false, backgroundColor: '#eef2f7',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  if (config.quickPanel?.alwaysOnTop !== false) quickPositionWindow.setAlwaysOnTop(true, 'screen-saver');
  quickPositionWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  quickPositionWindow.loadFile(path.join(__dirname, 'quick-position.html'));
  quickPositionWindow.once('ready-to-show', () => {
    quickPositionWindow?.show();
    raiseQuickPositionOnTop();
  });
  quickPositionWindow.on('moved', scheduleSave);
  quickPositionWindow.on('minimize', () => {
    if (quickPositionRequestedVisible) setTimeout(ensureQuickPositionOnTop, 80);
  });
  quickPositionWindow.on('close', event => {
    if (app.isQuiting) return;
    event.preventDefault(); hideQuickPositionWindow();
  });
  quickPositionWindow.on('closed', () => { quickPositionWindow = null; });
}

function resizeQuickPositionWindow(height) {
  if (!quickPositionWindow || quickPositionWindow.isDestroyed()) return;
  const width = QUICK_PANEL_WIDTH;
  const current = quickPositionWindow.getBounds();
  const area = screen.getDisplayMatching({ ...current, width, height }).workArea;
  const x = Math.max(area.x, Math.min(current.x, area.x + area.width - width));
  const y = Math.max(area.y, Math.min(current.y, area.y + area.height - height));
  quickPositionWindow.setBounds({ x, y, width, height });
}

function setQuickPositionCollapsed(collapsed) {
  if (!quickPositionWindow || quickPositionWindow.isDestroyed()) return;
  config.quickPanel = { ...defaults.quickPanel, ...config.quickPanel, collapsed: !!collapsed };
  const expandedHeight = config.quickPanel.mode === 'dual' ? QUICK_PANEL_DUAL_HEIGHT : QUICK_PANEL_SINGLE_HEIGHT;
  resizeQuickPositionWindow(collapsed ? QUICK_PANEL_COLLAPSED_HEIGHT : expandedHeight);
  scheduleSave();
}

async function checkForUpdates() {
  const currentVersion = app.getVersion();
  try {
    const response = await net.fetch(`https://raw.githubusercontent.com/harmonica80/WebcamOverlay/main/package.json?t=${Date.now()}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const remotePackage = await response.json();
    const latestVersion = String(remotePackage.version || '').trim();
    if (!/^\d+\.\d+\.\d+$/.test(latestVersion)) throw new Error('invalid version');
    const parts = version => version.split('.').map(Number);
    const current = parts(currentVersion);
    const latest = parts(latestVersion);
    let comparison = 0;
    for (let index = 0; index < 3; index++) {
      if (latest[index] !== current[index]) { comparison = latest[index] > current[index] ? 1 : -1; break; }
    }
    return {
      ok: true,
      currentVersion,
      latestVersion,
      updateAvailable: comparison > 0,
      versionRelation: comparison > 0 ? 'remote-newer' : comparison < 0 ? 'local-newer' : 'same',
      downloadUrl: IS_MAC
        ? `https://github.com/harmonica80/WebcamOverlay/releases/tag/v${latestVersion}`
        : `https://github.com/harmonica80/WebcamOverlay/releases/download/v${latestVersion}/WebcamOverlay-Portable-${latestVersion}.exe`
    };
  } catch {
    return { ok: false, currentVersion, message: '目前無法連線至 GitHub 檢查新版本。' };
  }
}

// macOS 選單：第一個選單固定為 App 名稱，快速鍵使用 ⌘。
function macMenuTemplate(sendUpdateResult) {
  return [
    { label: app.name, submenu: [
      { label: '關於 WebcamOverlay', role: 'about' },
      { label: '檢查新版本', click: sendUpdateResult },
      { type: 'separator' },
      { label: '設定…', accelerator: 'Command+,', click: createSettings },
      { type: 'separator' },
      { label: '隱藏 WebcamOverlay', role: 'hide' },
      { label: '隱藏其他', role: 'hideOthers' },
      { label: '全部顯示', role: 'unhide' },
      { type: 'separator' },
      { label: '結束 WebcamOverlay', accelerator: 'Command+Q', click: () => { app.isQuiting = true; app.quit(); } }
    ] },
    { label: '編輯', submenu: [
      { label: '復原', role: 'undo' }, { label: '重做', role: 'redo' }, { type: 'separator' },
      { label: '剪下', role: 'cut' }, { label: '複製', role: 'copy' }, { label: '貼上', role: 'paste' }, { label: '全選', role: 'selectAll' }
    ] },
    { label: '檢視', submenu: [
      { label: '實際大小', role: 'resetZoom' }, { label: '放大', role: 'zoomIn' }, { label: '縮小', role: 'zoomOut' }
    ] },
    { label: '視窗', submenu: [
      { label: '最小化', role: 'minimize' }, { label: '關閉', accelerator: 'Command+W', role: 'close' }
    ] },
    { label: '說明', submenu: [
      { label: '開發者網站', click: () => shell.openExternal('https://harmonica80.blogspot.com/') }
    ] }
  ];
}

function createApplicationMenu() {
  const sendUpdateResult = async () => {
    createSettings();
    const result = await checkForUpdates();
    settingsWindow?.webContents.send('update-check-result', result);
  };
  if (IS_MAC) { Menu.setApplicationMenu(Menu.buildFromTemplate(macMenuTemplate(sendUpdateResult))); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '檔案', submenu: [
      { label: '關閉設定視窗', accelerator: 'Ctrl+W', role: 'close' },
      { type: 'separator' },
      { label: '結束程式', accelerator: 'Alt+F4', click: () => { app.isQuiting = true; app.quit(); } }
    ] },
    { label: '編輯', submenu: [
      { label: '復原', accelerator: 'Ctrl+Z', role: 'undo' },
      { label: '重做', accelerator: 'Ctrl+Y', role: 'redo' },
      { type: 'separator' },
      { label: '剪下', accelerator: 'Ctrl+X', role: 'cut' },
      { label: '複製', accelerator: 'Ctrl+C', role: 'copy' },
      { label: '貼上', accelerator: 'Ctrl+V', role: 'paste' },
      { label: '全選', accelerator: 'Ctrl+A', role: 'selectAll' }
    ] },
    { label: '檢視', submenu: [
      { label: '實際大小', accelerator: 'Ctrl+0', role: 'resetZoom' },
      { label: '放大', accelerator: 'Ctrl+Plus', role: 'zoomIn' },
      { label: '縮小', accelerator: 'Ctrl+-', role: 'zoomOut' },
      { type: 'separator' },
      { label: '切換全螢幕', accelerator: 'F11', role: 'togglefullscreen' }
    ] },
    { label: '視窗', submenu: [
      { label: '最小化', role: 'minimize' },
      { label: '關閉', role: 'close' }
    ] },
    { label: '說明', submenu: [
      { label: '檢查新版本', click: sendUpdateResult },
      { label: '開發者網站', click: () => shell.openExternal('https://harmonica80.blogspot.com/') }
    ] }
  ]));
}

// One swap routine for tray, hotkey and overlay click. A resolution belongs to its device,
// so it travels with the device; per-window appearance stays with the window.
function swapSources() {
  if (displayMode === 1) activeSingleSource = 1 - activeSingleSource;
  else if (displayMode === 2) for (const key of ['sources', 'sourceNames', 'sourceResolutions']) {
    if (Array.isArray(config[key])) [config[key][0], config[key][1]] = [config[key][1], config[key][0]];
  }
  refreshOverlays();
}

function sendToOverlays(channel, dataForIndex) {
  overlays.forEach((win, index) => { if (win && !win.isDestroyed()) win.webContents.send(channel, dataForIndex(index)); });
}
const isSettings = event => !!settingsWindow && !settingsWindow.isDestroyed() && event.sender === settingsWindow.webContents;
const isQuickPanel = event => !!quickPositionWindow && !quickPositionWindow.isDestroyed() && event.sender === quickPositionWindow.webContents;
const isOverlay = event => overlays.some(w => w && !w.isDestroyed() && w.webContents === event.sender);
const isEffectsPanel = event => !!effectsPanelWindow && !effectsPanelWindow.isDestroyed() && event.sender === effectsPanelWindow.webContents;
const isControlWindow = event => isSettings(event) || isQuickPanel(event) || isEffectsPanel(event);

// Camera effects / AR. Main keeps the list of what is running; the settings window and
// the effects panel toggle single items, and each visible camera window is sent the
// items meant for the source it shows, with the time left. Nothing is saved.
const EFFECT_IDS = ['bw', 'sepia', 'film', 'vhs', 'night', 'thermal', 'pixel', 'spot', 'rain', 'snow', 'storm', 'fog', 'sakura', 'leaves', 'crow', 'hearts', 'confetti', 'fireworks', 'bubbles', 'stars', 'speed', 'awkward', 'shake', 'countdown', 'question'];
// Effects that end by themselves: seconds at most.
const EFFECT_ONE_SHOT = { countdown: 4 };
const AR_ITEMS = {
  head: ['party', 'tophat', 'afro', 'longhair', 'crown', 'catears', 'bunny', 'santa', 'chef', 'halo', 'wizard', 'grad'],
  face: ['mask', 'shades', 'mustache', 'clown', 'heartglasses', 'round', 'pirate', 'blush', 'whiskers', 'pig', 'groucho'],
  body: ['bowtie', 'scarf', 'medal', 'tie', 'lei', 'sash', 'wings'],
  fun: ['bighead', 'fire', 'cloud', 'dizzy', 'heartring', 'bulb', 'steam']
};
const AR_AREA = Object.fromEntries(Object.entries(AR_ITEMS).flatMap(([area, ids]) => ids.map(id => [id, area])));
const fxActive = new Map(); // "kind:id" -> { kind, id, target, until, timer }
let fxParams = { size: 100, offset: 0, bigScale: 1.6 };
const FX_NOT_SHOWN = '所選的攝影機目前沒有顯示，請確認「顯示狀態」與攝影機選擇。';

function visibleOverlayIndexes() { return displayMode === 2 ? [0, 1] : displayMode === 1 ? [0] : []; }
const fxRemaining = entry => (entry.until === Infinity ? -1 : Math.max(0, entry.until - Date.now()));
const fxSlots = target => (target === 'both' ? [0, 1] : [Number(target) - 1]);
function fxPayloadFor(index) {
  if (!visibleOverlayIndexes().includes(index)) return { effects: [], ar: [], params: fxParams };
  const slot = sourceForOverlay(index);
  const pick = kind => [...fxActive.values()].filter(e => e.kind === kind && fxSlots(e.target).includes(slot)).map(e => ({ id: e.id, remaining: fxRemaining(e) }));
  return { effects: pick('effects'), ar: pick('ar'), params: fxParams };
}
function fxState(notice) {
  return { active: [...fxActive.values()].map(e => ({ kind: e.kind, id: e.id, target: e.target, remaining: fxRemaining(e) })), params: fxParams, notice };
}
function broadcastFx(notice) {
  sendToOverlays('fx-apply', fxPayloadFor);
  const state = fxState(notice);
  for (const win of [settingsWindow, effectsPanelWindow]) if (win && !win.isDestroyed()) win.webContents.send('fx-state', state);
}
function fxTargetShown(target) {
  const slots = fxSlots(target);
  return visibleOverlayIndexes().some(index => overlays[index] && !overlays[index].isDestroyed() && slots.includes(sourceForOverlay(index)));
}
function removeFx(key) {
  const entry = fxActive.get(key);
  if (entry) { clearTimeout(entry.timer); fxActive.delete(key); }
}
// raw: { kind: 'effects' | 'ar', id, target: '1' | '2' | 'both', duration: seconds, 0 = permanent }
function toggleFx(raw) {
  if (!raw || typeof raw !== 'object') return;
  const kind = raw.kind === 'ar' ? 'ar' : raw.kind === 'effects' ? 'effects' : null;
  const id = String(raw.id || '');
  if (!kind || (kind === 'effects' ? !EFFECT_IDS.includes(id) : !AR_AREA[id])) return;
  const key = `${kind}:${id}`;
  if (fxActive.has(key)) { removeFx(key); return broadcastFx(); }
  const target = ['1', '2', 'both'].includes(raw.target) ? raw.target : '1';
  if (!fxTargetShown(target)) return broadcastFx({ kind, text: FX_NOT_SHOWN });
  // One object per body area; variety-show objects stack.
  if (kind === 'ar' && AR_AREA[id] !== 'fun') {
    for (const entry of [...fxActive.values()]) if (entry.kind === 'ar' && AR_AREA[entry.id] === AR_AREA[id]) removeFx(`ar:${entry.id}`);
  }
  let seconds = Math.max(0, Math.min(600, Number(raw.duration) || 0));
  if (kind === 'effects' && EFFECT_ONE_SHOT[id]) seconds = seconds > 0 ? Math.min(seconds, EFFECT_ONE_SHOT[id]) : EFFECT_ONE_SHOT[id];
  const entry = { kind, id, target, until: seconds > 0 ? Date.now() + seconds * 1000 : Infinity };
  if (seconds > 0) entry.timer = setTimeout(() => { if (fxActive.get(key) === entry) { fxActive.delete(key); broadcastFx(); } }, seconds * 1000);
  fxActive.set(key, entry);
  broadcastFx();
}
function stopFx(kind) {
  for (const [key, entry] of [...fxActive]) if (kind === 'all' || entry.kind === kind) removeFx(key);
  broadcastFx();
}
function setFxParams(raw) {
  if (!raw || typeof raw !== 'object') return;
  const num = (value, fallback, min, max) => (Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback);
  fxParams = { size: num(raw.size, 100, 50, 200), offset: num(raw.offset, 0, -50, 50), bigScale: num(raw.bigScale, 1.6, 1.2, 2.5) };
  broadcastFx();
}

function sourceForOverlay(index) {
  if (displayMode === 1) return activeSingleSource;
  return index;
}

function overlayIndexForSource(sourceIndex) {
  if (displayMode === 1) return activeSingleSource === sourceIndex ? 0 : 1;
  return sourceIndex;
}

function gridPosition(area, bounds, position, padding = 28) {
  const [row, column] = position.split('-').map(Number);
  const left = area.x + padding;
  const right = area.x + area.width - bounds.width - padding;
  const top = area.y + padding;
  const bottom = area.y + area.height - bounds.height - padding;
  const horizontal = [left, area.x + (area.width - bounds.width) / 2, right];
  const vertical = [top, area.y + (area.height - bounds.height) / 2, bottom];
  return {
    x: Math.round(Math.max(area.x, Math.min(horizontal[column], area.x + area.width - bounds.width))),
    y: Math.round(Math.max(area.y, Math.min(vertical[row], area.y + area.height - bounds.height)))
  };
}

function moveOverlayToGrid(sourceIndex, position) {
  if (!/^[0-2]-[0-2]$/.test(position)) return;
  const index = overlayIndexForSource(sourceIndex);
  const win = overlays[index];
  if (!win || win.isDestroyed()) return;
  const bounds = win.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const target = gridPosition(area, bounds, position);
  win.setPosition(target.x, target.y, false);
  scheduleSave();
}

function arrangeOverlays(layout) {
  const supported = new Set(['side-by-side', 'stacked', 'top-corners', 'bottom-corners', 'diagonal', 'reverse-diagonal']);
  if (!supported.has(layout)) return;
  setMode(2);
  const first = overlays[0], second = overlays[1];
  if (!first || !second || first.isDestroyed() || second.isDestroyed()) return;
  const area = screen.getDisplayMatching(first.getBounds()).workArea;
  const positions = {
    'side-by-side': ['1-0', '1-2'],
    stacked: ['0-1', '2-1'],
    'top-corners': ['0-0', '0-2'],
    'bottom-corners': ['2-0', '2-2'],
    diagonal: ['0-0', '2-2'],
    'reverse-diagonal': ['0-2', '2-0']
  }[layout];
  [first, second].forEach((win, index) => {
    const target = gridPosition(area, win.getBounds(), positions[index]);
    win.setPosition(target.x, target.y, false);
  });
  scheduleSave();
}

function refreshOverlays() {
  applyShapeGeometry();
  overlays.forEach((win, index) => {
    if (!win || win.isDestroyed()) return;
    if (displayMode === 0 || (displayMode === 1 && index === 1)) {
      win.webContents.send('visibility-changed', false);
      win.hide();
    }
    else {
      const sourceIndex = sourceForOverlay(index);
      win.webContents.send('source-changed', {
        deviceId: config.sources[sourceIndex] || '',
        name: config.sourceNames[sourceIndex] || `攝影機 ${sourceIndex + 1}`,
        resolution: config.sourceResolutions?.[sourceIndex] || 'auto'
      });
      win.webContents.send('options-changed', optionsForSource(sourceIndex));
      win.webContents.send('visibility-changed', true);
      win.showInactive();
    }
  });
  raiseQuickPositionOnTop();
  settingsWindow?.webContents.send('state-changed', currentState());
  if (effectsPanelWindow && !effectsPanelWindow.isDestroyed()) effectsPanelWindow.webContents.send('state-changed', { displayMode, activeSingleSource });
  broadcastFx();
  scheduleSave();
}

// The "effects & AR" panel: a small always-on-top window like the quick-arrange panel.
function ensureEffectsPanelOnTop() {
  if (!effectsPanelRequestedVisible || !effectsPanelWindow || effectsPanelWindow.isDestroyed()) return;
  if (effectsPanelWindow.isMinimized()) effectsPanelWindow.restore();
  if (!effectsPanelWindow.isVisible()) effectsPanelWindow.showInactive();
  if (config.effectsPanel?.alwaysOnTop === false) return;
  if (!effectsPanelWindow.isAlwaysOnTop()) effectsPanelWindow.setAlwaysOnTop(true, 'screen-saver');
}
function createEffectsPanelWindow() {
  effectsPanelRequestedVisible = true;
  if (effectsPanelWindow && !effectsPanelWindow.isDestroyed()) {
    if (effectsPanelWindow.isMinimized()) effectsPanelWindow.restore();
    effectsPanelWindow.show(); effectsPanelWindow.focus();
    if (config.effectsPanel?.alwaysOnTop !== false) effectsPanelWindow.moveTop();
    return;
  }
  const saved = config.effectsPanel?.bounds || defaults.effectsPanel.bounds;
  const width = EFFECTS_PANEL_WIDTH, height = config.effectsPanel?.collapsed === true ? QUICK_PANEL_COLLAPSED_HEIGHT : EFFECTS_PANEL_HEIGHT;
  const area = screen.getPrimaryDisplay().workArea;
  const candidate = { x: Number.isFinite(saved.x) ? saved.x : area.x + area.width - width - QUICK_PANEL_WIDTH - 50, y: Number.isFinite(saved.y) ? saved.y : area.y + 30, width, height };
  const visibleArea = screen.getDisplayMatching(candidate).workArea;
  const x = Math.max(visibleArea.x, Math.min(candidate.x, visibleArea.x + visibleArea.width - width));
  const y = Math.max(visibleArea.y, Math.min(candidate.y, visibleArea.y + visibleArea.height - height));
  effectsPanelWindow = new BrowserWindow({
    x, y, width, height, minWidth: width, maxWidth: width, minHeight: QUICK_PANEL_COLLAPSED_HEIGHT, maxHeight: EFFECTS_PANEL_HEIGHT,
    frame: false, resizable: false, alwaysOnTop: config.effectsPanel?.alwaysOnTop !== false,
    skipTaskbar: true, show: false, backgroundColor: '#eef2f7',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  });
  if (config.effectsPanel?.alwaysOnTop !== false) effectsPanelWindow.setAlwaysOnTop(true, 'screen-saver');
  effectsPanelWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  effectsPanelWindow.loadFile(path.join(__dirname, 'effects-panel.html'));
  effectsPanelWindow.once('ready-to-show', () => { effectsPanelWindow?.show(); });
  effectsPanelWindow.on('moved', scheduleSave);
  effectsPanelWindow.on('minimize', () => { if (effectsPanelRequestedVisible) setTimeout(ensureEffectsPanelOnTop, 80); });
  effectsPanelWindow.on('close', event => {
    if (app.isQuiting) return;
    event.preventDefault(); hideEffectsPanelWindow();
  });
  effectsPanelWindow.on('closed', () => { effectsPanelWindow = null; });
}
function hideEffectsPanelWindow() {
  effectsPanelRequestedVisible = false;
  effectsPanelWindow?.hide();
  scheduleSave();
}
function toggleEffectsPanel() {
  if (effectsPanelWindow && !effectsPanelWindow.isDestroyed() && effectsPanelWindow.isVisible()) hideEffectsPanelWindow();
  else createEffectsPanelWindow();
}
function setEffectsPanelCollapsed(collapsed) {
  if (!effectsPanelWindow || effectsPanelWindow.isDestroyed()) return;
  config.effectsPanel = { ...defaults.effectsPanel, ...config.effectsPanel, collapsed };
  const height = collapsed ? QUICK_PANEL_COLLAPSED_HEIGHT : EFFECTS_PANEL_HEIGHT, current = effectsPanelWindow.getBounds();
  const area = screen.getDisplayMatching({ ...current, height }).workArea;
  effectsPanelWindow.setBounds({ x: current.x, y: Math.max(area.y, Math.min(current.y, area.y + area.height - height)), width: EFFECTS_PANEL_WIDTH, height });
  scheduleSave();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-icon.png')).resize({ width: IS_MAC ? 18 : 16, height: IS_MAC ? 18 : 16 });
  tray = new Tray(icon);
  tray.setToolTip('Webcam Overlay');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '開啟設定', click: createSettings },
    { label: '快速排列', click: createQuickPositionWindow },
    { label: '特效與 AR', click: createEffectsPanelWindow },
    { type: 'separator' },
    { label: '隱藏', click: () => setMode(0) },
    { label: '顯示 1 個', click: () => setMode(1) },
    { label: '顯示 2 個', click: () => setMode(2) },
    { label: '交換來源', click: swapSources },
    { type: 'separator' }, { label: '結束程式', click: () => { app.isQuiting = true; app.quit(); } }
  ]));
  tray.on('double-click', createSettings);
}

function setMode(mode) {
  const nextMode = Math.max(0, Math.min(2, mode));
  if (displayMode === nextMode) { refreshOverlays(); return; }
  displayMode = nextMode;
  refreshOverlays();
}

function resetOverlayBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  overlays.forEach((win, index) => {
    if (!win || win.isDestroyed()) return;
    const width = defaults.overlayBounds[index].width;
    const height = Math.round(width * 9 / 16);
    const x = area.x + area.width - width - 28;
    const y = area.y + 28 + index * (height + 24);
    overlaySizes.set(index, { width, height });
    win.setAspectRatio(16 / 9);
    win.setBounds({ x, y, width, height }, false);
  });
}

function resetQuickPositionWindow() {
  if (!quickPositionWindow || quickPositionWindow.isDestroyed()) return;
  const area = screen.getPrimaryDisplay().workArea;
  const width = QUICK_PANEL_WIDTH;
  const height = QUICK_PANEL_SINGLE_HEIGHT;
  quickPositionWindow.setAlwaysOnTop(true, 'screen-saver');
  quickPositionWindow.setBounds({
    x: area.x + area.width - width - 30,
    y: area.y + 30,
    width,
    height
  });
  quickPositionWindow.webContents.reload();
}

async function resetSettingsToDefaults() {
  const result = await dialog.showMessageBox(settingsWindow, {
    type: 'warning',
    title: '重設 Webcam Overlay',
    message: '確定要重設為預設值嗎？',
    detail: '攝影機來源、顯示狀態、畫面外觀、節慶裝飾、快速鍵及視窗位置都會恢復為預設值，並關閉記錄設定。已匯入的圖檔副本會保留。',
    buttons: ['重設為預設值', '取消'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (result.response !== 0) return { ok: false, cancelled: true };

  config = structuredClone(defaults);
  ensureSourceOptions();
  displayMode = defaults.displayMode;
  activeSingleSource = defaults.activeSingleSource;
  dragSessions.clear();
  resizeAnimations.forEach(item => { if (item?.timer) clearInterval(item.timer); });
  resizeAnimations.clear();
  registerHotkeys();
  resetOverlayBounds();
  resetQuickPositionWindow();
  refreshOverlays();
  saveConfig();
  return { ok: true, state: currentState(), message: '所有設定已重設為預設值。' };
}

function currentState() {
  return { ...config, displayMode, activeSingleSource, appVersion: app.getVersion() };
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const results = {};
  const bind = (name, action) => { try { results[name] = globalShortcut.register(config.hotkeys[name], action); } catch { results[name] = false; } };
  bind('cycle', () => setMode((displayMode + 1) % 3));
  bind('hide', () => setMode(0));
  bind('one', () => setMode(1));
  bind('two', () => setMode(2));
  bind('swap', swapSources);
  bind('effects', toggleEffectsPanel);
  return results;
}

function applyShapeGeometry() {
  overlays.forEach((win, index) => {
    if (!win || win.isDestroyed()) return;
    const circle = optionsForSource(sourceForOverlay(index)).appearance.shape === 'circle';
    const resize = resizeAnimations.get(index);
    if (resize?.timer) clearInterval(resize.timer);
    resizeAnimations.delete(index);

    const apply = () => {
      if (!win || win.isDestroyed()) return;
      const b = win.getBounds();
      const width = overlaySizes.get(index)?.width || b.width;
      const height = circle ? width : Math.round(width * 9 / 16);
      win.setAspectRatio(circle ? 1 : 16 / 9);
      win.setBounds({
        x: Math.round(b.x - (width - b.width) / 2),
        y: Math.round(b.y - (height - b.height) / 2),
        width,
        height
      }, false);
      overlaySizes.set(index, { width, height });
    };

    apply();
    // Windows 偶爾會在外觀重繪時保留上一個圓形視窗的 1:1 尺寸；
    // 下一個事件循環再次套用，確保矩形類型恢復為 16:9。
    setImmediate(apply);
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
app.on('second-instance', () => {
  if (!app.isReady()) return;
  createSettings();
  if (settingsWindow?.isMinimized()) settingsWindow.restore();
  settingsWindow?.show();
  settingsWindow?.focus();
});

const EXTERNAL_LINKS = /^https:\/\/(harmonica80\.blogspot\.com\/|github\.com\/harmonica80\/WebcamOverlay\/|creativecommons\.org\/licenses\/|www\.gnu\.org\/licenses\/)/;
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => { if (EXTERNAL_LINKS.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  contents.on('will-navigate', (event, url) => { if (!url.startsWith('file:')) event.preventDefault(); });
});

app.whenReady().then(async () => {
  // macOS 需先取得系統的攝影機授權，否則 getUserMedia 會失敗。
  if (IS_MAC) {
    try { await systemPreferences.askForMediaAccess('camera'); } catch {}
  }
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media');
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'media'));
  config = loadConfig();
  displayMode = config.displayMode || 0;
  activeSingleSource = config.activeSingleSource || 0;
  overlays = [createOverlay(0), createOverlay(1)];
  createApplicationMenu();
  createSettings();
  createTray();
  registerHotkeys();
  screen.on('display-metrics-changed', ensureAllOverlaysVisible);
  setTimeout(refreshOverlays, 700);
  setInterval(ensureAllOverlaysVisible, 1000);
  setInterval(checkOverlayHealth, 2000);
  diagnostic('startup', { version: app.getVersion() });
});
}

app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (IS_MAC && app.isReady()) createSettings(); });
app.on('before-quit', () => { shuttingDown = true; overlayHealth.forEach(h => clearTimeout(h.pending)); });
app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU') { diagnostic('gpu-process-gone', { reason: details.reason, exitCode: details.exitCode }); [0, 1].forEach(i => requestOverlayRecovery(i, 'gpu-process-gone')); }
});
app.on('will-quit', () => { saveConfig(); globalShortcut.unregisterAll(); });
app.on('browser-window-blur', ensureAllOverlaysVisible);
app.on('activate', ensureAllOverlaysVisible);

ipcMain.on('overlay-health', (event, data) => {
  const index = overlays.findIndex(w => w && !w.isDestroyed() && w.webContents === event.sender);
  if (index < 0) return;
  const health = overlayHealth[index];
  health.lastBeat = Date.now();
  const status = { visible: !!data?.visible, readyState: Number(data?.readyState) || 0, paused: !!data?.paused, streamActive: !!data?.streamActive };
  const signature = JSON.stringify(status);
  if (signature !== health.signature) { health.signature = signature; diagnostic('video-state', { index, ...status }); }
});
// Matting engine status from overlays (no images, no device names): helps diagnose GPU-specific problems.
ipcMain.on('overlay-matting', (event, data) => {
  const index = overlays.findIndex(w => w && !w.isDestroyed() && w.webContents === event.sender);
  if (index < 0 || !data || typeof data !== 'object') return;
  const text = value => typeof value === 'string' ? value.slice(0, 200) : undefined;
  const stats = data.stats && typeof data.stats === 'object' ? { nonFinite: Number(data.stats.nonFinite) || 0, alphaMean: Number(data.stats.alphaMean) || 0, width: Number(data.stats.width) || undefined, height: Number(data.stats.height) || undefined } : undefined;
  diagnostic('matting', { index, event: text(data.event), mode: text(data.mode), backend: text(data.backend), model: text(data.model), compositor: text(data.compositor), reason: text(data.reason), stats });
});
ipcMain.handle('restart-overlays', event => {
  if (event.sender !== settingsWindow?.webContents) return { ok: false };
  [0, 1].forEach(index => { clearTimeout(overlayHealth[index].pending); overlayHealth[index].pending = null; requestOverlayRecovery(index, 'manual', true); });
  return { ok: true, message: displayMode === 0 ? '已安排重新啟動；目前為隱藏模式，請選擇顯示 1 個或 2 個。' : '正在重新啟動攝影機畫面，請稍候數秒。' };
});
ipcMain.handle('open-diagnostics', event => {
  if (event.sender === settingsWindow?.webContents) { diagnostic('user-open-log'); shell.showItemInFolder(path.join(path.dirname(configPath()), 'diagnostics.log')); }
});
ipcMain.handle('get-state', () => currentState());
ipcMain.handle('save-decoration', (event, data) => {
  if (event.sender !== settingsWindow?.webContents) return { ok: false, message: '請從設定視窗調整裝飾。' };
  const target = data?.target;
  if (!['all','0','1'].includes(target)) return { ok: false, message: '攝影機選擇不正確。' };
  const { patch } = require('./decoration');
  const previous = config.decorations;
  config.decorations = [0,1].map(i => target === 'all' || String(i) === target
    ? patch(config.decorations?.[i], data.patch || {}) : patch(config.decorations?.[i], {}));
  try { saveConfig(); }
  catch { config.decorations = previous; return { ok: false, message: '無法儲存裝飾設定，請檢查資料夾權限。' }; }
  sendToOverlays('options-changed', index => optionsForSource(sourceForOverlay(index)));
  settingsWindow.webContents.send('state-changed',currentState());
  return { ok: true, state: currentState() };
});
ipcMain.handle('import-decoration', async event => {
  if (event.sender !== settingsWindow?.webContents) return { ok: false, message: '請從設定視窗匯入圖檔。' };
  const result = await dialog.showOpenDialog(settingsWindow, {title:'選擇透明 PNG／APNG 裝飾',properties:['openFile'],filters:[{name:'PNG／APNG 圖檔',extensions:['png','apng']}]});
  if (result.canceled || !result.filePaths.length) return { ok:false,cancelled:true };
  try {
    const imported = await require('./decoration-files').importAsset(result.filePaths[0],path.join(path.dirname(configPath()),'decorations'),nativeImage);
    return {ok:true,...imported};
  } catch (error) { return {ok:false,message:error.message}; }
});
ipcMain.handle('load-decoration', async (event,id) => {
  if (event.sender !== settingsWindow?.webContents && !overlays.some(w => w && !w.isDestroyed() && w.webContents === event.sender)) return {ok:false,message:'無法載入圖檔。'};
  try { return await require('./decoration-files').loadAsset(id,path.join(path.dirname(configPath()),'decorations'),nativeImage); }
  catch { return {ok:false,message:'找不到圖檔或檔案已損壞，請重新匯入。'}; }
});
ipcMain.handle('open-external', (_e, url) => {
  if (typeof url === 'string' && EXTERNAL_LINKS.test(url)) return shell.openExternal(url);
});
ipcMain.handle('check-for-updates', () => checkForUpdates());
ipcMain.on('set-mode', (event, mode) => { if (isControlWindow(event)) setMode(Number(mode)); });
ipcMain.on('position-overlay', (event, data) => { if (isControlWindow(event) && data) moveOverlayToGrid(Number(data.sourceIndex), String(data.position)); });
ipcMain.on('quick-position-single', (event, data) => {
  if (!isControlWindow(event) || !data) return;
  const nextSource = Number(data.sourceIndex) === 1 ? 1 : 0;
  const sourceChanged = activeSingleSource !== nextSource;
  activeSingleSource = nextSource;
  if (displayMode !== 1) setMode(1);
  else if (sourceChanged) refreshOverlays();
  setImmediate(() => moveOverlayToGrid(activeSingleSource, String(data.position)));
});
ipcMain.on('arrange-overlays', (event, layout) => { if (isControlWindow(event)) arrangeOverlays(String(layout)); });
ipcMain.on('open-quick-position', createQuickPositionWindow);
ipcMain.on('open-settings', createSettings);
ipcMain.on('close-quick-position', hideQuickPositionWindow);
ipcMain.on('set-quick-panel-collapsed', (_e, collapsed) => setQuickPositionCollapsed(!!collapsed));
ipcMain.on('save-quick-panel-state', (_e, data) => {
  if (!data) return;
  config.quickPanel = { ...defaults.quickPanel, ...config.quickPanel, mode: data.mode === 'dual' ? 'dual' : 'single', sourceIndex: Number(data.sourceIndex) === 1 ? 1 : 0 };
  if (!config.quickPanel.collapsed) resizeQuickPositionWindow(config.quickPanel.mode === 'dual' ? QUICK_PANEL_DUAL_HEIGHT : QUICK_PANEL_SINGLE_HEIGHT);
  scheduleSave();
});
ipcMain.on('set-quick-panel-top', (_e, enabled) => {
  config.quickPanel = { ...defaults.quickPanel, ...config.quickPanel, alwaysOnTop: !!enabled };
  quickPositionWindow?.setAlwaysOnTop(!!enabled, 'screen-saver');
  if (enabled) raiseQuickPositionOnTop();
  scheduleSave();
});
ipcMain.on('save-sources', (event, data) => {
  if (!isSettings(event) || !Array.isArray(data?.sources) || !Array.isArray(data?.sourceNames)) return;
  config.sources = data.sources;
  config.sourceNames = data.sourceNames;
  config.sourceResolutions = [0, 1].map(index => data.resolutions?.[index] || 'auto');
  refreshOverlays();
});
ipcMain.on('save-options', (event, data) => {
  if (!isSettings(event) || !data) return;
  ensureSourceOptions();
  const target = data.target;
  if (target === 'all') {
    config.appearance = { ...config.appearance, ...data.appearance };
    config.video = { ...config.video, ...data.video };
    config.sourceOptions = [0, 1].map(() => ({ appearance: { ...config.appearance }, video: { ...config.video } }));
  } else {
    const sourceIndex = Number(target);
    if (sourceIndex !== 0 && sourceIndex !== 1) return;
    config.sourceOptions[sourceIndex] = {
      appearance: { ...config.sourceOptions[sourceIndex].appearance, ...data.appearance },
      video: { ...config.sourceOptions[sourceIndex].video, ...data.video }
    };
  }
  applyShapeGeometry();
  sendToOverlays('options-changed', index => optionsForSource(sourceForOverlay(index)));
  settingsWindow?.webContents.send('state-changed', currentState());
  scheduleSave();
});
ipcMain.handle('save-hotkeys', (event, hotkeys) => {
  if (!isSettings(event) || !hotkeys || typeof hotkeys !== 'object') return { ok: false, message: '請從設定視窗修改快速鍵。' };
  const previous = config.hotkeys;
  config.hotkeys = { ...hotkeys };
  const results = registerHotkeys();
  if (Object.values(results).some(ok => !ok)) {
    config.hotkeys = previous; registerHotkeys();
    return { ok: false, message: '快速鍵格式錯誤，或已被其他程式占用。' };
  }
  scheduleSave(); return { ok: true, message: '快速鍵已更新。' };
});
ipcMain.handle('set-remember-settings', (event, enabled) => {
  if (!isSettings(event)) return { ok: false, message: '請從設定視窗修改記錄選項。' };
  const previous = config.rememberSettings;
  config.rememberSettings = enabled === true;
  try {
    saveConfig();
    settingsWindow?.webContents.send('state-changed', currentState());
    return { ok: true, state: currentState() };
  } catch {
    config.rememberSettings = previous;
    return { ok: false, message: '無法儲存記錄選項，請檢查資料夾寫入權限。' };
  }
});
ipcMain.handle('reset-settings', event => isSettings(event) ? resetSettingsToDefaults() : { ok: false });
ipcMain.on('overlay-click', event => { if (isOverlay(event)) swapSources(); });
ipcMain.on('fx-toggle', (event, raw) => { if (isControlWindow(event)) toggleFx(raw); });
ipcMain.on('fx-stop', (event, kind) => { if (isControlWindow(event)) stopFx(['effects', 'ar'].includes(kind) ? kind : 'all'); });
ipcMain.on('fx-params', (event, raw) => { if (isControlWindow(event)) setFxParams(raw); });
ipcMain.handle('get-fx-state', event => {
  const index = overlays.findIndex(w => w && !w.isDestroyed() && w.webContents === event.sender);
  if (index >= 0) return fxPayloadFor(index);
  return isControlWindow(event) ? fxState() : null;
});
ipcMain.on('open-effects-panel', event => { if (isControlWindow(event)) createEffectsPanelWindow(); });
ipcMain.on('close-effects-panel', event => { if (isEffectsPanel(event)) hideEffectsPanelWindow(); });
ipcMain.on('set-effects-panel-collapsed', (event, collapsed) => { if (isEffectsPanel(event)) setEffectsPanelCollapsed(!!collapsed); });
ipcMain.on('set-effects-panel-top', (event, enabled) => {
  if (!isEffectsPanel(event)) return;
  config.effectsPanel = { ...defaults.effectsPanel, ...config.effectsPanel, alwaysOnTop: !!enabled };
  effectsPanelWindow?.setAlwaysOnTop(!!enabled, 'screen-saver');
  if (enabled) effectsPanelWindow?.moveTop();
  scheduleSave();
});
ipcMain.handle('get-effects-panel-state', event => (isEffectsPanel(event) ? { ...defaults.effectsPanel, ...config.effectsPanel, displayMode } : null));
ipcMain.on('save-effects-panel-state', (event, data) => {
  if (!isEffectsPanel(event) || !data) return;
  const durations = ['5', '10', '30', 'forever'];
  config.effectsPanel = { ...defaults.effectsPanel, ...config.effectsPanel, tab: data.tab === 'ar' ? 'ar' : 'effects', fxTarget: ['1', '2', 'both'].includes(data.target) ? data.target : '1', duration: durations.includes(data.duration) ? data.duration : '5' };
  scheduleSave();
});
ipcMain.on('drag-start', (event, { index }) => {
  const win = overlays[index]; if (!win || win.isDestroyed() || win.webContents !== event.sender) return;
  const [x, y] = win.getPosition();
  const pointer = screen.getCursorScreenPoint();
  const size = overlaySizes.get(index) || win.getBounds();
  dragSessions.set(index, { pointerX: pointer.x, pointerY: pointer.y, windowX: x, windowY: y, ...size });
});
ipcMain.on('move-overlay', (event, { index }) => {
  const win = overlays[index], drag = dragSessions.get(index);
  if (!win || !drag || win.isDestroyed() || win.webContents !== event.sender) return;
  const pointer = screen.getCursorScreenPoint();
  win.setBounds({
    x: Math.round(drag.windowX + pointer.x - drag.pointerX),
    y: Math.round(drag.windowY + pointer.y - drag.pointerY),
    width: drag.width,
    height: drag.height
  }, false);
});
ipcMain.on('drag-end', (_e, index) => {
  const win = overlays[index], drag = dragSessions.get(index);
  if (win && drag) {
    const b = win.getBounds();
    win.setBounds({ x: b.x, y: b.y, width: drag.width, height: drag.height }, false);
  }
  dragSessions.delete(index);
});
ipcMain.on('resize-overlay', (event, { index, delta }) => {
  const win = overlays[index]; if (!win || win.isDestroyed() || win.webContents !== event.sender) return;
  const current = resizeAnimations.get(index) || {};
  const baseWidth = current.targetWidth || overlaySizes.get(index)?.width || win.getBounds().width;
  const normalizedDelta = Math.max(-120, Math.min(120, Number(delta) || 0));
  current.targetWidth = Math.max(180, Math.min(1100, baseWidth * Math.exp(-normalizedDelta * 0.00115)));
  resizeAnimations.set(index, current);
  if (current.timer) return;

  current.timer = setInterval(() => {
    if (!win || win.isDestroyed()) {
      clearInterval(current.timer); resizeAnimations.delete(index); return;
    }
    const b = win.getBounds();
    const difference = current.targetWidth - b.width;
    const nextWidth = Math.round(Math.abs(difference) < 0.75 ? current.targetWidth : b.width + difference * 0.12);
    const width = Math.max(180, Math.min(1100, nextWidth));
    const circle = optionsForSource(sourceForOverlay(index)).appearance.shape === 'circle';
    const height = circle ? width : Math.round(width * 9 / 16);
    if (width !== b.width || height !== b.height) {
      win.setBounds({
        x: Math.round(b.x - (width - b.width) / 2),
        y: Math.round(b.y - (height - b.height) / 2),
        width, height
      }, false);
    }
    overlaySizes.set(index, { width, height });
    if (Math.abs(current.targetWidth - width) < 0.75) {
      clearInterval(current.timer); current.timer = null;
      scheduleSave();
    }
  }, 16);
});
