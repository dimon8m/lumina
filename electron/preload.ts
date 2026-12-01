import { contextBridge, ipcRenderer } from "electron";

export type SpaceName = "Dev" | "Work" | "Personal";

export interface TabInfo {
  id: string;
  title: string;
  url: string;
  space: SpaceName;
  frozen: boolean;
  pinned?: boolean;
}

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchResponse {
  items: SearchResultItem[];
  error?: string;
}

export interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
}

contextBridge.exposeInMainWorld("lumina", {
  createTab: (url: string, space: SpaceName) =>
    ipcRenderer.invoke("tab:create", { url, space }) as Promise<TabInfo[]>,
  switchTab: (id: string) =>
    ipcRenderer.invoke("tab:switch", id) as Promise<TabInfo[]>,
  closeTab: (id: string) =>
    ipcRenderer.invoke("tab:close", id) as Promise<TabInfo[]>,
  togglePin: (id: string) =>
    ipcRenderer.invoke("tab:pin", id) as Promise<TabInfo[]>,
  reopenClosedTab: () =>
    ipcRenderer.invoke("tab:reopen") as Promise<TabInfo[]>,
  setSplitTab: (id: string | null) =>
    ipcRenderer.invoke("tab:split", id) as Promise<TabInfo[]>,
  navigate: (url: string) =>
    ipcRenderer.invoke("tab:navigate", url) as Promise<void>,
  goBack: () => ipcRenderer.invoke("tab:back") as Promise<void>,
  goForward: () => ipcRenderer.invoke("tab:forward") as Promise<void>,
  reload: () => ipcRenderer.invoke("tab:reload") as Promise<void>,
  minimize: () => ipcRenderer.invoke("win:minimize") as Promise<void>,
  maximize: () => ipcRenderer.invoke("win:maximize") as Promise<void>,
  closeWindow: () => ipcRenderer.invoke("win:close") as Promise<void>,
  updateBounds: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
    occluded?: boolean;
  }) => ipcRenderer.invoke("view:bounds", bounds) as Promise<void>,
  search: (query: string) =>
    ipcRenderer.invoke("search:query", query) as Promise<SearchResponse>,
  getPageText: (tabId?: string) =>
    ipcRenderer.invoke("page:text", tabId) as Promise<{
      title: string;
      url: string;
      text: string;
    }>,
  getPageLinks: () =>
    ipcRenderer.invoke("page:links") as Promise<
      { text: string; href: string }[]
    >,
  checkPorts: (ports: number[]) =>
    ipcRenderer.invoke("net:checkPorts", ports) as Promise<
      Record<number, boolean>
    >,
  showDownloadInFolder: (filePath: string) =>
    ipcRenderer.invoke("downloads:show", filePath) as Promise<void>,
  setGeminiKey: (key: string) =>
    ipcRenderer.invoke("ai:setKey", key) as Promise<{ ok: boolean }>,
  hasGeminiKey: () => ipcRenderer.invoke("ai:hasKey") as Promise<boolean>,
  askGemini: (promptText: string) =>
    ipcRenderer.invoke("ai:ask", promptText) as Promise<{
      text?: string;
      error?: string;
    }>,
  onTabsUpdated: (
    cb: (tabs: TabInfo[], activeId: string | null, splitId: string | null) => void
  ) => {
    const listener = (
      _: unknown,
      tabs: TabInfo[],
      activeId: string | null,
      splitId: string | null
    ) => cb(tabs, activeId, splitId);
    ipcRenderer.on("tabs:updated", listener);
    return () => ipcRenderer.removeListener("tabs:updated", listener);
  },
  onDownloadsUpdated: (cb: (items: DownloadItem[]) => void) => {
    const listener = (_: unknown, items: DownloadItem[]) => cb(items);
    ipcRenderer.on("downloads:updated", listener);
    return () => ipcRenderer.removeListener("downloads:updated", listener);
  },
});