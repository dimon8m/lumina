"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("lumina", {
    createTab: (url, space) => electron_1.ipcRenderer.invoke("tab:create", { url, space }),
    switchTab: (id) => electron_1.ipcRenderer.invoke("tab:switch", id),
    closeTab: (id) => electron_1.ipcRenderer.invoke("tab:close", id),
    togglePin: (id) => electron_1.ipcRenderer.invoke("tab:pin", id),
    reopenClosedTab: () => electron_1.ipcRenderer.invoke("tab:reopen"),
    setSplitTab: (id) => electron_1.ipcRenderer.invoke("tab:split", id),
    navigate: (url) => electron_1.ipcRenderer.invoke("tab:navigate", url),
    goBack: () => electron_1.ipcRenderer.invoke("tab:back"),
    goForward: () => electron_1.ipcRenderer.invoke("tab:forward"),
    reload: () => electron_1.ipcRenderer.invoke("tab:reload"),
    minimize: () => electron_1.ipcRenderer.invoke("win:minimize"),
    maximize: () => electron_1.ipcRenderer.invoke("win:maximize"),
    closeWindow: () => electron_1.ipcRenderer.invoke("win:close"),
    updateBounds: (bounds) => electron_1.ipcRenderer.invoke("view:bounds", bounds),
    search: (query) => electron_1.ipcRenderer.invoke("search:query", query),
    getPageText: (tabId) => electron_1.ipcRenderer.invoke("page:text", tabId),
    getPageLinks: () => electron_1.ipcRenderer.invoke("page:links"),
    checkPorts: (ports) => electron_1.ipcRenderer.invoke("net:checkPorts", ports),
    showDownloadInFolder: (filePath) => electron_1.ipcRenderer.invoke("downloads:show", filePath),
    setGeminiKey: (key) => electron_1.ipcRenderer.invoke("ai:setKey", key),
    hasGeminiKey: () => electron_1.ipcRenderer.invoke("ai:hasKey"),
    askGemini: (promptText) => electron_1.ipcRenderer.invoke("ai:ask", promptText),
    onTabsUpdated: (cb) => {
        const listener = (_, tabs, activeId, splitId) => cb(tabs, activeId, splitId);
        electron_1.ipcRenderer.on("tabs:updated", listener);
        return () => electron_1.ipcRenderer.removeListener("tabs:updated", listener);
    },
    onDownloadsUpdated: (cb) => {
        const listener = (_, items) => cb(items);
        electron_1.ipcRenderer.on("downloads:updated", listener);
        return () => electron_1.ipcRenderer.removeListener("downloads:updated", listener);
    },
});
