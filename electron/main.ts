import {
  app,
  BaseWindow,
  WebContentsView,
  ipcMain,
  session,
  Menu,
  shell,
  safeStorage,
} from "electron";
import * as fs from "fs";
import * as https from "https";
import * as net from "net";
import * as path from "path";

type SpaceName = "Dev" | "Work" | "Personal";

interface TabEntry {
  id: string;
  title: string;
  url: string;
  space: SpaceName;
  frozen: boolean;
  pinned: boolean;
  lastUsed: number;
  view: WebContentsView | null;
}

interface ClosedTabSnapshot {
  url: string;
  space: SpaceName;
  pinned: boolean;
}

interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

interface DownloadEntry {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
}

const START_URL = "lumina://start";
const MAX_ACTIVE_VIEWS = 6;
const AD_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "googletagmanager.com",
  "google-analytics.com",
  "mc.yandex.ru",
  "top-fwz1.mail.ru",
  "adnxs.com",
  "criteo.com",
  "taboola.com",
  "outbrain.com",
  "pagead2.googlesyndication.com",
  "stats.g.doubleclick.net",
];

let mainWindow: BaseWindow | null = null;
let uiView: WebContentsView | null = null;
const tabs: TabEntry[] = [];
const closedStack: ClosedTabSnapshot[] = [];
const downloads: DownloadEntry[] = [];
const configuredSessions = new WeakSet<Electron.Session>();

let activeTabId: string | null = null;
let splitTabId: string | null = null;
let contentBounds = { x: 240, y: 48, width: 900, height: 650 };
let viewOccluded = false;
let fallbackMemoryKey = "";

function getKeyFilePath(): string {
  return path.join(app.getPath("userData"), "lumina-gemini.enc");
}

function saveGeminiKeySecure(key: string): void {
  const trimmed = key.trim();
  fallbackMemoryKey = trimmed;
  const filePath = getKeyFilePath();

  try {
    if (!trimmed) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return;
    }
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(trimmed);
      fs.writeFileSync(filePath, encrypted);
    }
  } catch {
    // fallbackMemoryKey остаётся активным в памяти процесса
  }
}

function loadGeminiKeySecure(): string {
  if (fallbackMemoryKey) return fallbackMemoryKey;
  try {
    const filePath = getKeyFilePath();
    if (fs.existsSync(filePath) && safeStorage.isEncryptionAvailable()) {
      const buf = fs.readFileSync(filePath);
      fallbackMemoryKey = safeStorage.decryptString(buf);
      return fallbackMemoryKey;
    }
  } catch {
    // ignore
  }
  return "";
}

function callGeminiApi(promptText: string): Promise<{ text?: string; error?: string }> {
  const apiKey = loadGeminiKeySecure();
  if (!apiKey) {
    return Promise.resolve({ error: "Вставь Gemini API ключ." });
  }

  return new Promise((resolve) => {
    const payload = JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
    });

    const endpoint = new URL(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`
    );

    const req = https.request(
      {
        hostname: endpoint.hostname,
        path: `${endpoint.pathname}${endpoint.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          try {
            const parsed = JSON.parse(body);
            const text = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) {
              resolve({ text });
            } else {
              resolve({
                error: parsed?.error?.message || "Пустой ответ от Gemini.",
              });
            }
          } catch {
            resolve({ error: "Не удалось разобрать ответ Gemini." });
          }
        });
      }
    );

    req.on("error", (err) => {
      resolve({ error: err.message || "Ошибка сети при обращении к Gemini." });
    });
    req.setTimeout(15000, () => {
      req.destroy(new Error("Таймаут запроса к Gemini."));
    });
    req.write(payload);
    req.end();
  });
}

function isInternalUrl(url: string): boolean {
  return url.startsWith("lumina://");
}

function getTitleForInternalUrl(url: string): string {
  if (url === START_URL) return "Lumina Start";
  if (url.startsWith("lumina://search?q=")) {
    const q = decodeURIComponent(url.replace("lumina://search?q=", ""));
    return `Поиск: ${q}`;
  }
  return url;
}

function getPartition(space: SpaceName): string {
  return `persist:lumina-${space.toLowerCase()}`;
}

function getSortedTabs(): TabEntry[] {
  return [...tabs].sort((a, b) => Number(b.pinned) - Number(a.pinned));
}

function getTabsSnapshot() {
  return getSortedTabs().map(({ id, title, url, space, frozen, pinned }) => ({
    id,
    title,
    url,
    space,
    frozen,
    pinned,
  }));
}

function notifyRenderer() {
  if (!uiView) return;
  uiView.webContents.send(
    "tabs:updated",
    getTabsSnapshot(),
    activeTabId,
    splitTabId
  );
}

function notifyDownloads() {
  if (!uiView) return;
  uiView.webContents.send("downloads:updated", downloads);
}

function attachViewToWindow(
  view: WebContentsView,
  bounds: { x: number; y: number; width: number; height: number }
) {
  if (!mainWindow) return;
  const contentView = mainWindow.contentView;
  if (!contentView.children.includes(view)) {
    contentView.addChildView(view);
  }
  view.setBounds(bounds);
}

function detachViewFromWindow(view: WebContentsView) {
  if (!mainWindow) return;
  const contentView = mainWindow.contentView;
  if (contentView.children.includes(view)) {
    contentView.removeChildView(view);
  }
}

function syncVisibleViews() {
  const active = tabs.find((t) => t.id === activeTabId) || null;
  const split =
    splitTabId && splitTabId !== activeTabId
      ? tabs.find((t) => t.id === splitTabId) || null
      : null;

  if (!split) {
    splitTabId = null;
  }

  for (const t of tabs) {
    if (t.view && t.id !== active?.id && t.id !== split?.id) {
      detachViewFromWindow(t.view);
    }
  }

  if (viewOccluded) {
    if (active?.view) detachViewFromWindow(active.view);
    if (split?.view) detachViewFromWindow(split.view);
    return;
  }

  const isSplitActive = Boolean(
    split &&
      active &&
      !isInternalUrl(active.url) &&
      !isInternalUrl(split.url)
  );

  if (isSplitActive && active && split) {
    const gap = 4;
    const halfWidth = Math.max(120, Math.floor((contentBounds.width - gap) / 2));

    if (active.frozen || !active.view) createWebViewForTab(active);
    if (split.frozen || !split.view) createWebViewForTab(split);

    if (active.view) {
      attachViewToWindow(active.view, {
        x: contentBounds.x,
        y: contentBounds.y,
        width: halfWidth,
        height: contentBounds.height,
      });
    }
    if (split.view) {
      attachViewToWindow(split.view, {
        x: contentBounds.x + halfWidth + gap,
        y: contentBounds.y,
        width: contentBounds.width - halfWidth - gap,
        height: contentBounds.height,
      });
    }
    return;
  }

  if (split?.view) {
    detachViewFromWindow(split.view);
  }

  if (active) {
    if (isInternalUrl(active.url)) {
      if (active.view) detachViewFromWindow(active.view);
      active.frozen = false;
      active.title = getTitleForInternalUrl(active.url);
    } else {
      if (active.frozen || !active.view) {
        createWebViewForTab(active);
      }
      if (active.view) {
        attachViewToWindow(active.view, contentBounds);
      }
    }
  }
}

function bindShortcuts(view: WebContentsView) {
  view.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const ctrlOrCmd = input.control || input.meta;
    const key = input.key.toLowerCase();

    if (ctrlOrCmd && input.shift && key === "i") {
      event.preventDefault();
      view.webContents.toggleDevTools();
      return;
    }

    if (ctrlOrCmd && input.shift && key === "t") {
      event.preventDefault();
      reopenClosedTab();
      return;
    }

    if (ctrlOrCmd && key === "t") {
      event.preventDefault();
      const currentSpace = tabs.find((t) => t.id === activeTabId)?.space || "Dev";
      createTab(START_URL, currentSpace);
      return;
    }

    if (ctrlOrCmd && key === "w") {
      event.preventDefault();
      if (activeTabId) closeTab(activeTabId);
      return;
    }

    if (ctrlOrCmd && input.key === "Tab" && tabs.length > 1) {
      event.preventDefault();
      const ordered = getSortedTabs();
      const curIdx = ordered.findIndex((t) => t.id === activeTabId);
      const nextIdx = input.shift
        ? (curIdx - 1 + ordered.length) % ordered.length
        : (curIdx + 1) % ordered.length;
      switchTab(ordered[nextIdx].id);
    }
  });
}

function configureSession(targetSession: Electron.Session) {
  if (configuredSessions.has(targetSession)) return;
  configuredSessions.add(targetSession);

  targetSession.webRequest.onBeforeRequest((details, callback) => {
    try {
      const host = new URL(details.url).hostname.toLowerCase();
      const blocked = AD_HOSTS.some(
        (bad) => host === bad || host.endsWith(`.${bad}`)
      );
      callback({ cancel: blocked });
    } catch {
      callback({ cancel: false });
    }
  });

  targetSession.on("will-download", (_, item) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: DownloadEntry = {
      id,
      filename: item.getFilename(),
      url: item.getURL(),
      savePath: item.getSavePath(),
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      state: "progressing",
    };

    downloads.unshift(entry);
    if (downloads.length > 25) downloads.pop();
    notifyDownloads();

    item.on("updated", () => {
      entry.savePath = item.getSavePath() || entry.savePath;
      entry.receivedBytes = item.getReceivedBytes();
      entry.totalBytes = item.getTotalBytes();
      notifyDownloads();
    });

    item.once("done", (_, state) => {
      entry.savePath = item.getSavePath() || entry.savePath;
      entry.receivedBytes = item.getReceivedBytes();
      entry.totalBytes = item.getTotalBytes();
      entry.state =
        state === "completed"
          ? "completed"
          : state === "cancelled"
          ? "cancelled"
          : "interrupted";
      notifyDownloads();
    });
  });
}

function buildErrorHtml(failedUrl: string, errorDescription: string): string {
  const safeUrl = failedUrl.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeErr = errorDescription.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>Ошибка загрузки</title></head>
<body style="margin:0;background:#07050f;color:#e4e4e7;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
  <div style="max-width:460px;padding:28px;border-radius:18px;background:#110d1e;border:1px solid rgba(255,255,255,0.1);text-align:center;">
    <div style="font-size:18px;font-weight:700;color:#fb7185;margin-bottom:8px;">Не удалось открыть страницу</div>
    <div style="font-size:12px;color:#a1a1aa;word-break:break-all;margin-bottom:10px;">${safeUrl}</div>
    <div style="font-size:12px;color:#71717a;margin-bottom:18px;">Код: ${safeErr}</div>
    <button onclick="history.back()" style="padding:8px 14px;margin-right:8px;border-radius:10px;border:1px solid rgba(255,255,255,0.15);background:transparent;color:#e4e4e7;cursor:pointer;">Назад</button>
    <button onclick="location.reload()" style="padding:8px 16px;border-radius:10px;border:none;background:#e11d48;color:#fff;font-weight:600;cursor:pointer;">Повторить</button>
  </div>
</body>
</html>`)}`;
}

function createWebViewForTab(entry: TabEntry, targetUrl = entry.url): WebContentsView {
  const part = getPartition(entry.space);
  configureSession(session.fromPartition(part));

  const view = new WebContentsView({
    webPreferences: {
      partition: part,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  bindShortcuts(view);

  view.webContents.setWindowOpenHandler(({ url }) => {
    createTab(url, entry.space);
    return { action: "deny" };
  });

  view.webContents.on("page-title-updated", (_, title) => {
    if (!isInternalUrl(entry.url)) {
      entry.title = title || entry.url;
      notifyRenderer();
    }
  });

  view.webContents.on("did-navigate", (_, url) => {
    if (!url.startsWith("data:text/html")) {
      entry.url = url;
      notifyRenderer();
    }
  });

  view.webContents.on("did-navigate-in-page", (_, url) => {
    if (!url.startsWith("data:text/html")) {
      entry.url = url;
      notifyRenderer();
    }
  });

  view.webContents.on(
    "did-fail-load",
    (_, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      view.webContents.loadURL(buildErrorHtml(validatedURL, errorDescription));
    }
  );

  entry.view = view;
  entry.frozen = false;
  view.webContents.loadURL(targetUrl);
  return view;
}

function freezeOverflowViews() {
  const liveTabs = tabs.filter((t) => !t.frozen && t.view !== null);
  if (liveTabs.length <= MAX_ACTIVE_VIEWS) return;

  const candidates = liveTabs
    .filter((t) => t.id !== activeTabId && t.id !== splitTabId && !t.pinned)
    .sort((a, b) => a.lastUsed - b.lastUsed);

  while (
    tabs.filter((t) => !t.frozen && t.view !== null).length > MAX_ACTIVE_VIEWS &&
    candidates.length > 0
  ) {
    const oldest = candidates.shift()!;
    if (oldest.view) {
      detachViewFromWindow(oldest.view);
      oldest.view.webContents.close();
      oldest.view = null;
    }
    oldest.frozen = true;
  }
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === START_URL) return START_URL;
  if (isInternalUrl(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (trimmed.includes(".") && !trimmed.includes(" ")) {
    return `https://${trimmed}`;
  }
  return `lumina://search?q=${encodeURIComponent(trimmed)}`;
}

function createTab(rawUrl: string, space: SpaceName, pinned = false): TabEntry {
  const url = normalizeUrl(rawUrl);
  const entry: TabEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: isInternalUrl(url) ? getTitleForInternalUrl(url) : url,
    url,
    space,
    frozen: false,
    pinned,
    lastUsed: Date.now(),
    view: null,
  };

  tabs.push(entry);
  switchTab(entry.id);
  return entry;
}

function switchTab(id: string) {
  const target = tabs.find((t) => t.id === id);
  if (!target) return;

  if (splitTabId === id) {
    splitTabId = null;
  }

  activeTabId = id;
  target.lastUsed = Date.now();

  syncVisibleViews();
  freezeOverflowViews();
  notifyRenderer();
}

function closeTab(id: string) {
  const idx = tabs.findIndex((t) => t.id === id);
  if (idx === -1) return;

  const [removed] = tabs.splice(idx, 1);
  if (splitTabId === id) {
    splitTabId = null;
  }

  if (!isInternalUrl(removed.url)) {
    closedStack.push({
      url: removed.url,
      space: removed.space,
      pinned: removed.pinned,
    });
    if (closedStack.length > 20) closedStack.shift();
  }

  if (removed.view) {
    detachViewFromWindow(removed.view);
    removed.view.webContents.close();
    removed.view = null;
  }

  if (activeTabId === id) {
    activeTabId = null;
    const ordered = getSortedTabs();
    const next = ordered[0] || null;
    if (next) {
      switchTab(next.id);
    } else {
      createTab(START_URL, removed.space);
    }
  } else {
    syncVisibleViews();
    notifyRenderer();
  }
}

function reopenClosedTab() {
  const last = closedStack.pop();
  if (!last) return;
  createTab(last.url, last.space, last.pinned);
}

function layoutShell() {
  if (!mainWindow || !uiView) return;
  const [width, height] = mainWindow.getContentSize();
  uiView.setBounds({ x: 0, y: 0, width, height });
  syncVisibleViews();
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

function fetchHttpsText(targetUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      targetUrl,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          const next = new URL(res.headers.location, targetUrl).toString();
          resolve(fetchHttpsText(next));
          return;
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => resolve(data));
      }
    );
    req.on("error", reject);
    req.setTimeout(8000, () => {
      req.destroy(new Error("Превышено время ожидания поиска"));
    });
  });
}

async function performWebSearch(
  query: string
): Promise<{ items: SearchResultItem[]; error?: string }> {
  const items: SearchResultItem[] = [];
  let lastError = "";

  try {
    const ddgHtml = await fetchHttpsText(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
    );
    const linkRegex =
      /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snipRegex =
      /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

    const links: { href: string; title: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = linkRegex.exec(ddgHtml)) !== null && links.length < 10) {
      let href = decodeEntities(m[1]);
      if (href.includes("uddg=")) {
        try {
          const u = new URL(href.startsWith("http") ? href : `https:${href}`);
          href = decodeURIComponent(u.searchParams.get("uddg") || href);
        } catch {
          // keep href
        }
      }
      if (href.startsWith("http")) {
        links.push({ href, title: stripTags(m[2]) || href });
      }
    }

    const snippets: string[] = [];
    let s: RegExpExecArray | null;
    while ((s = snipRegex.exec(ddgHtml)) !== null && snippets.length < 10) {
      snippets.push(stripTags(s[1] || s[2] || ""));
    }

    links.forEach((l, idx) => {
      items.push({
        title: l.title,
        url: l.href,
        snippet: snippets[idx] || "",
      });
    });
  } catch (e) {
    lastError = e instanceof Error ? e.message : "Ошибка HTML-поиска";
  }

  if (items.length > 0) return { items };

  try {
    const apiRaw = await fetchHttpsText(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`
    );
    const parsed = JSON.parse(apiRaw);
    if (parsed.AbstractURL && parsed.AbstractText) {
      items.push({
        title: parsed.Heading || query,
        url: parsed.AbstractURL,
        snippet: parsed.AbstractText,
      });
    }
    const related = Array.isArray(parsed.RelatedTopics) ? parsed.RelatedTopics : [];
    for (const r of related) {
      if (r.FirstURL && r.Text && items.length < 8) {
        items.push({
          title: r.Text.slice(0, 80),
          url: r.FirstURL,
          snippet: r.Text,
        });
      }
    }
  } catch (e) {
    lastError = e instanceof Error ? e.message : "Ошибка поиска";
  }

  if (items.length > 0) return { items };
  return {
    items: [],
    error: lastError || "Поисковик не вернул результатов (возможно, сработало ограничение запросов).",
  };
}

function checkPortOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(350);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, "127.0.0.1");
  });
}

function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BaseWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    backgroundColor: "#06040d",
  });

  uiView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  bindShortcuts(uiView);
  mainWindow.contentView.addChildView(uiView);
  layoutShell();

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    uiView.webContents.loadURL(devUrl);
  } else {
    uiView.webContents.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("resize", layoutShell);

  if (tabs.length === 0) {
    createTab(START_URL, "Dev");
  }
}

ipcMain.handle("tab:create", (_, { url, space }: { url: string; space: SpaceName }) => {
  createTab(url || START_URL, space);
  return getTabsSnapshot();
});

ipcMain.handle("tab:switch", (_, id: string) => {
  switchTab(id);
  return getTabsSnapshot();
});

ipcMain.handle("tab:close", (_, id: string) => {
  closeTab(id);
  return getTabsSnapshot();
});

ipcMain.handle("tab:pin", (_, id: string) => {
  const t = tabs.find((x) => x.id === id);
  if (t) {
    t.pinned = !t.pinned;
    notifyRenderer();
  }
  return getTabsSnapshot();
});

ipcMain.handle("tab:reopen", () => {
  reopenClosedTab();
  return getTabsSnapshot();
});

ipcMain.handle("tab:split", (_, id: string | null) => {
  if (!id || id === activeTabId) {
    splitTabId = null;
  } else {
    const target = tabs.find((t) => t.id === id);
    if (target) {
      target.lastUsed = Date.now();
      splitTabId = id;
    }
  }
  syncVisibleViews();
  freezeOverflowViews();
  notifyRenderer();
  return getTabsSnapshot();
});

ipcMain.handle("tab:navigate", (_, rawUrl: string) => {
  const active = tabs.find((t) => t.id === activeTabId);
  if (!active) return;

  const url = normalizeUrl(rawUrl);
  active.url = url;
  active.frozen = false;
  active.lastUsed = Date.now();

  if (isInternalUrl(url)) {
    splitTabId = null;
    if (active.view) {
      detachViewFromWindow(active.view);
    }
    active.title = getTitleForInternalUrl(url);
    notifyRenderer();
    return;
  }

  active.title = url;
  if (!active.view) {
    createWebViewForTab(active, url);
  } else {
    active.view.webContents.loadURL(url);
  }
  syncVisibleViews();
  freezeOverflowViews();
  notifyRenderer();
});

ipcMain.handle("tab:back", () => {
  const active = tabs.find((t) => t.id === activeTabId);
  if (active?.view?.webContents.navigationHistory.canGoBack()) {
    active.view.webContents.navigationHistory.goBack();
  }
});

ipcMain.handle("tab:forward", () => {
  const active = tabs.find((t) => t.id === activeTabId);
  if (active?.view?.webContents.navigationHistory.canGoForward()) {
    active.view.webContents.navigationHistory.goForward();
  }
});

ipcMain.handle("tab:reload", () => {
  const active = tabs.find((t) => t.id === activeTabId);
  if (!active) return;
  if (isInternalUrl(active.url)) {
    notifyRenderer();
    return;
  }
  if (active.view) {
    active.view.webContents.reload();
  }
});

ipcMain.handle("win:minimize", () => {
  mainWindow?.minimize();
});

ipcMain.handle("win:maximize", () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.handle("win:close", () => {
  mainWindow?.close();
});

ipcMain.handle(
  "view:bounds",
  (
    _,
    bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
      occluded?: boolean;
    }
  ) => {
    contentBounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(100, Math.round(bounds.width)),
      height: Math.max(100, Math.round(bounds.height)),
    };
    viewOccluded = Boolean(bounds.occluded);
    syncVisibleViews();
  }
);

ipcMain.handle("search:query", async (_, query: string) => {
  return performWebSearch(query);
});

ipcMain.handle("page:text", async (_, tabId?: string) => {
  const target = tabs.find((t) => t.id === (tabId || activeTabId));
  if (!target || target.frozen || !target.view || isInternalUrl(target.url)) {
    return {
      title: target?.title || "Lumina Start",
      url: target?.url || START_URL,
      text: "",
    };
  }
  try {
    const text: string = await target.view.webContents.executeJavaScript(
      "document.body ? document.body.innerText.slice(0, 8000) : ''"
    );
    return { title: target.title, url: target.url, text };
  } catch {
    return { title: target.title, url: target.url, text: "" };
  }
});

ipcMain.handle("page:links", async () => {
  const active = tabs.find((t) => t.id === activeTabId);
  if (!active || active.frozen || !active.view || isInternalUrl(active.url)) {
    return [];
  }
  try {
    const links: { text: string; href: string }[] =
      await active.view.webContents.executeJavaScript(`
        Array.from(document.querySelectorAll('a[href]'))
          .map(a => ({ text: (a.innerText || a.href).trim().slice(0, 80), href: a.href }))
          .filter(x => x.href.startsWith('http'))
          .slice(0, 30)
      `);
    return links;
  } catch {
    return [];
  }
});

ipcMain.handle("net:checkPorts", async (_, ports: number[]) => {
  const entries = await Promise.all(
    ports.map(async (p) => [p, await checkPortOpen(p)] as const)
  );
  return Object.fromEntries(entries);
});

ipcMain.handle("downloads:show", (_, filePath: string) => {
  if (filePath) shell.showItemInFolder(filePath);
});

ipcMain.handle("ai:setKey", (_, key: string) => {
  saveGeminiKeySecure(key);
  return { ok: true };
});

ipcMain.handle("ai:hasKey", () => {
  return Boolean(loadGeminiKeySecure());
});

ipcMain.handle("ai:ask", async (_, promptText: string) => {
  return callGeminiApi(promptText);
});

app.whenReady().then(() => {
  configureSession(session.defaultSession);
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    callback({ requestHeaders: details.requestHeaders });
  });
  createWindow();

  app.on("activate", () => {
    if (BaseWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});