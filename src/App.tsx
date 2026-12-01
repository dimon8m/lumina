import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Plus,
  X,
  Snowflake,
  Sparkles,
  Layers,
  Send,
  Search,
  Home,
  Globe,
  ExternalLink,
  Palette,
  Bookmark,
  History,
  Trash2,
  Pin,
  PanelLeftClose,
  PanelLeftOpen,
  Command,
  Minus,
  Square,
  RotateCcw,
  StickyNote,
  Columns2,
  Download,
  FolderOpen,
  Link2,
  Server,
} from "lucide-react";

type SpaceName = "Dev" | "Work" | "Personal";
type ThemeName = "aurora" | "cyber" | "ember" | "void";

interface TabInfo {
  id: string;
  title: string;
  url: string;
  space: SpaceName;
  frozen: boolean;
  pinned?: boolean;
}

interface SearchItem {
  title: string;
  url: string;
  snippet: string;
}

interface SearchResponse {
  items: SearchItem[];
  error?: string;
}

interface SavedPage {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
}

declare global {
  interface Window {
    lumina?: {
      createTab: (url: string, space: SpaceName) => Promise<TabInfo[]>;
      switchTab: (id: string) => Promise<TabInfo[]>;
      closeTab: (id: string) => Promise<TabInfo[]>;
      togglePin: (id: string) => Promise<TabInfo[]>;
      reopenClosedTab: () => Promise<TabInfo[]>;
      setSplitTab: (id: string | null) => Promise<TabInfo[]>;
      navigate: (url: string) => Promise<void>;
      goBack: () => Promise<void>;
      goForward: () => Promise<void>;
      reload: () => Promise<void>;
      minimize: () => Promise<void>;
      maximize: () => Promise<void>;
      closeWindow: () => Promise<void>;
      updateBounds: (b: {
        x: number;
        y: number;
        width: number;
        height: number;
        occluded?: boolean;
      }) => Promise<void>;
      search: (query: string) => Promise<SearchResponse>;
      getPageText: (
        tabId?: string
      ) => Promise<{ title: string; url: string; text: string }>;
      getPageLinks: () => Promise<{ text: string; href: string }[]>;
      checkPorts: (ports: number[]) => Promise<Record<number, boolean>>;
      showDownloadInFolder: (filePath: string) => Promise<void>;
      setGeminiKey: (key: string) => Promise<{ ok: boolean }>;
      hasGeminiKey: () => Promise<boolean>;
      askGemini: (
        promptText: string
      ) => Promise<{ text?: string; error?: string }>;
      onTabsUpdated: (
        cb: (
          tabs: TabInfo[],
          activeId: string | null,
          splitId: string | null
        ) => void
      ) => () => void;
      onDownloadsUpdated: (cb: (items: DownloadItem[]) => void) => () => void;
    };
  }
}

const START_URL = "lumina://start";
const THEME_STORAGE = "lumina_bg_theme";
const AUTO_THEME_STORAGE = "lumina_auto_theme";
const COMPACT_STORAGE = "lumina_compact_sb";
const BOOKMARKS_STORAGE = "lumina_bookmarks";
const HISTORY_STORAGE = "lumina_history";
const NOTES_STORAGE = "lumina_scratchpad";
const SPACES: SpaceName[] = ["Dev", "Work", "Personal"];
const DEV_PORTS = [3000, 5173, 8080];

const SPACE_THEMES: Record<SpaceName, ThemeName> = {
  Dev: "cyber",
  Work: "void",
  Personal: "aurora",
};

const THEME_GRADIENTS: Record<ThemeName, string> = {
  aurora:
    "radial-gradient(circle at 20% 20%, rgba(225,29,72,0.22), transparent 50%), radial-gradient(circle at 80% 30%, rgba(124,58,237,0.22), transparent 50%)",
  cyber:
    "radial-gradient(circle at 15% 25%, rgba(244,63,94,0.2), transparent 45%), radial-gradient(circle at 85% 75%, rgba(14,165,233,0.18), transparent 50%)",
  ember:
    "radial-gradient(circle at 25% 20%, rgba(249,115,22,0.22), transparent 50%), radial-gradient(circle at 80% 70%, rgba(225,29,72,0.2), transparent 50%)",
  void:
    "radial-gradient(circle at 50% 15%, rgba(139,92,246,0.14), transparent 55%)",
};

const THEMES: { id: ThemeName; label: string }[] = [
  { id: "aurora", label: "Aurora" },
  { id: "cyber", label: "Cyber" },
  { id: "ember", label: "Ember" },
  { id: "void", label: "Void" },
];

const AI_PRESETS = [
  {
    label: "Суть в 3 пунктах",
    text: "Выдели главную суть выбранных страниц в 3 коротких пунктах.",
  },
  {
    label: "Найти баги",
    text: "Найди возможные баги, уязвимости или узкие места в коде на странице.",
  },
  {
    label: "Сравнить вкладки",
    text: "Сравни выбранные вкладки между собой: плюсы, минусы и ключевые отличия.",
  },
];

const QUICK_LINKS = [
  { label: "GitHub", url: "https://github.com", desc: "Репозитории и код" },
  { label: "Vercel", url: "https://vercel.com", desc: "Деплой проектов" },
  { label: "Supabase", url: "https://supabase.com", desc: "Базы и auth" },
  { label: "MDN Docs", url: "https://developer.mozilla.org", desc: "Веб-документация" },
  { label: "TypeScript", url: "https://www.typescriptlang.org", desc: "Справочник TS" },
  { label: "AI Studio", url: "https://aistudio.google.com", desc: "Gemini ключи и модели" },
];

function LuminaLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
    >
      <defs>
        <linearGradient
          id="luminaGrad"
          x1="2"
          y1="2"
          x2="30"
          y2="30"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ff3b5c" />
          <stop offset="55%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="9" fill="url(#luminaGrad)" />
      <path
        d="M16.8 6.5L9.5 17.2H15.4L15.2 25.5L22.5 14.8H16.6L16.8 6.5Z"
        fill="#ffffff"
      />
    </svg>
  );
}

function loadList(key: string): SavedPage[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: string | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error: error?.message || "Ошибка рендера" };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen bg-[#06040d] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#110c1e] border border-rose-500/40 p-5 space-y-3">
            <div className="text-sm font-bold text-rose-300">
              Ошибка интерфейса Lumina
            </div>
            <div className="text-xs text-zinc-300 break-all">
              {this.state.error}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
            >
              Перезагрузить
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function BrowserApp() {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [splitId, setSplitId] = useState<string | null>(null);
  const [space, setSpace] = useState<SpaceName>("Dev");
  const [address, setAddress] = useState(START_URL);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const [searchError, setSearchError] = useState("");
  const [aiSummary, setAiSummary] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);

  const [bgTheme, setBgTheme] = useState<ThemeName>(
    () => (localStorage.getItem(THEME_STORAGE) as ThemeName) || "cyber"
  );
  const [autoTheme, setAutoTheme] = useState<boolean>(
    () => localStorage.getItem(AUTO_THEME_STORAGE) !== "false"
  );
  const [compactSidebar, setCompactSidebar] = useState<boolean>(
    () => localStorage.getItem(COMPACT_STORAGE) === "true"
  );

  const [bookmarks, setBookmarks] = useState<SavedPage[]>(() =>
    loadList(BOOKMARKS_STORAGE)
  );
  const [history, setHistory] = useState<SavedPage[]>(() =>
    loadList(HISTORY_STORAGE)
  );
  const [notes, setNotes] = useState<string>(
    () => localStorage.getItem(NOTES_STORAGE) || ""
  );
  const [startTab, setStartTab] = useState<
    "quick" | "bookmarks" | "history" | "notes"
  >("quick");
  const [activePorts, setActivePorts] = useState<Record<number, boolean>>({});

  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [downloadsOpen, setDownloadsOpen] = useState(false);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);

  const [aiOpen, setAiOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keyConfigured, setKeyConfigured] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [aiReply, setAiReply] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [selectedAiTabs, setSelectedAiTabs] = useState<string[]>([]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const activeTab = tabs.find((t) => t.id === activeId) || null;
  const currentUrl = activeTab?.url || START_URL;
  const isInternal = currentUrl.startsWith("lumina://");
  const searchQuery = currentUrl.startsWith("lumina://search?q=")
    ? decodeURIComponent(currentUrl.replace("lumina://search?q=", ""))
    : "";

  const isBookmarked = bookmarks.some((b) => b.url === currentUrl);
  const frozenCount = tabs.filter((t) => t.frozen).length;
  const externalTabs = tabs.filter((t) => !t.url.startsWith("lumina://"));

  useEffect(() => {
    try {
      localStorage.removeItem("lumina_gemini_key");
    } catch {}
    if (!window.lumina) return;
    window.lumina.hasGeminiKey().then(setKeyConfigured).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE, bgTheme);
    } catch {}
  }, [bgTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_THEME_STORAGE, String(autoTheme));
    } catch {}
  }, [autoTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPACT_STORAGE, String(compactSidebar));
    } catch {}
  }, [compactSidebar]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE, JSON.stringify(bookmarks));
    } catch {}
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE, JSON.stringify(history));
    } catch {}
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE, notes);
    } catch {}
  }, [notes]);

  useEffect(() => {
    if (!isInternal || !window.lumina) return;
    let cancelled = false;
    const scan = async () => {
      try {
        const status = await window.lumina!.checkPorts(DEV_PORTS);
        if (!cancelled) setActivePorts(status);
      } catch {}
    };
    scan();
    const timer = window.setInterval(scan, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isInternal]);

  const handleSelectSpace = (nextSpace: SpaceName) => {
    setSpace(nextSpace);
    if (autoTheme) {
      setBgTheme(SPACE_THEMES[nextSpace]);
    }
  };

  useEffect(() => {
    if (!currentUrl || currentUrl.startsWith("lumina://")) return;
    setHistory((prev) => {
      const title = activeTab?.title || currentUrl;
      const filtered = prev.filter((item) => item.url !== currentUrl);
      return [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          url: currentUrl,
          visitedAt: Date.now(),
        },
        ...filtered,
      ].slice(0, 60);
    });
  }, [currentUrl, activeTab?.title]);

  useEffect(() => {
    if (!window.lumina) return;
    const offTabs = window.lumina.onTabsUpdated(
      (nextTabs, nextActiveId, nextSplitId) => {
        setTabs(nextTabs);
        setActiveId(nextActiveId);
        setSplitId(nextSplitId);
        const cur = nextTabs.find((t) => t.id === nextActiveId);
        if (cur) {
          setAddress(cur.url);
          setSpace(cur.space);
          if (autoTheme) {
            setBgTheme(SPACE_THEMES[cur.space]);
          }
        }
      }
    );
    const offDownloads = window.lumina.onDownloadsUpdated((items) => {
      setDownloads(items);
      if (items.some((d) => d.state === "progressing")) {
        setDownloadsOpen(true);
      }
    });
    return () => {
      offTabs();
      offDownloads();
    };
  }, [autoTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrlOrCmd = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrlOrCmd && key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery("");
        setPaletteIndex(0);
        return;
      }

      if (e.key === "Escape") {
        if (paletteOpen) setPaletteOpen(false);
        if (downloadsOpen) setDownloadsOpen(false);
        return;
      }

      if (ctrlOrCmd && e.shiftKey && key === "t") {
        e.preventDefault();
        window.lumina?.reopenClosedTab();
        return;
      }

      if (ctrlOrCmd && key === "t") {
        e.preventDefault();
        window.lumina?.createTab(START_URL, space);
        return;
      }

      if (ctrlOrCmd && key === "w") {
        e.preventDefault();
        if (activeId) window.lumina?.closeTab(activeId);
        return;
      }

      if (ctrlOrCmd && e.key === "Tab" && tabs.length > 1) {
        e.preventDefault();
        const idx = tabs.findIndex((t) => t.id === activeId);
        const nextIdx = e.shiftKey
          ? (idx - 1 + tabs.length) % tabs.length
          : (idx + 1) % tabs.length;
        window.lumina?.switchTab(tabs[nextIdx].id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId, space, tabs, paletteOpen, downloadsOpen]);

  useEffect(() => {
    const sync = () => {
      if (!viewportRef.current || !window.lumina) return;
      const r = viewportRef.current.getBoundingClientRect();
      window.lumina.updateBounds({
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        occluded: paletteOpen,
      });
    };
    sync();
    const ro = new ResizeObserver(sync);
    if (viewportRef.current) ro.observe(viewportRef.current);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [
    aiOpen,
    tabs.length,
    isInternal,
    compactSidebar,
    paletteOpen,
    downloadsOpen,
    splitId,
  ]);

  const go = async (target: string) => {
    const val = target.trim() || START_URL;
    setAddress(val);
    setPaletteOpen(false);
    if (!window.lumina) return;
    if (!activeTab) await window.lumina.createTab(val, space);
    else await window.lumina.navigate(val);
  };

  const toggleSplitView = () => {
    if (!window.lumina) return;
    if (splitId) {
      window.lumina.setSplitTab(null);
      return;
    }
    const candidate = externalTabs.find((t) => t.id !== activeId);
    if (candidate) {
      window.lumina.setSplitTab(candidate.id);
    } else {
      setAiReply("Для Split View открой минимум 2 внешние вкладки.");
      setAiOpen(true);
    }
  };

  const toggleBookmark = () => {
    if (!currentUrl || currentUrl.startsWith("lumina://")) return;
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.url === currentUrl);
      if (exists) {
        return prev.filter((b) => b.url !== currentUrl);
      }
      return [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: activeTab?.title || currentUrl,
          url: currentUrl,
          visitedAt: Date.now(),
        },
        ...prev,
      ];
    });
  };

  useEffect(() => {
    if (!searchQuery) {
      setResults([]);
      setSearchError("");
      setAiSummary("");
      return;
    }

    let cancelled = false;
    setQuery(searchQuery);
    setSearchLoading(true);
    setResults([]);
    setSearchError("");
    setAiSummary("");

    (async () => {
      try {
        const res = window.lumina
          ? await window.lumina.search(searchQuery)
          : { items: [] };
        if (!cancelled) {
          setResults(res.items || []);
          setSearchError(res.error || "");
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setSearchError("Ошибка при выполнении поиска.");
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }

      if (keyConfigured && window.lumina) {
        const aiRes = await window.lumina.askGemini(
          `Дай краткий и точный ответ на запрос: ${searchQuery}`
        );
        if (!cancelled && aiRes.text) {
          setAiSummary(aiRes.text);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchQuery, keyConfigured]);

  const handleSaveApiKey = async () => {
    if (!window.lumina) return;
    await window.lumina.setGeminiKey(apiKeyInput);
    const has = await window.lumina.hasGeminiKey();
    setKeyConfigured(has);
    setApiKeyInput("");
    setAiReply(
      has
        ? "Ключ сохранён в защищённом хранилище процесса."
        : "Ключ удалён."
    );
  };

  const askAi = async (customPrompt?: string) => {
    const finalPrompt =
      (customPrompt ?? prompt).trim() || "Краткая суть страницы";
    if (!window.lumina) return;
    if (!keyConfigured) {
      return setAiReply("Сначала сохрани Gemini API ключ.");
    }
    setAiLoading(true);
    setAiReply("");
    try {
      const targetIds =
        selectedAiTabs.length > 0
          ? selectedAiTabs
          : activeId
          ? [activeId]
          : [];

      const pages = await Promise.all(
        targetIds.map((id) => window.lumina!.getPageText(id))
      );

      const contextText = pages
        .map(
          (p, idx) =>
            `--- Страница ${idx + 1}: ${p.title} (${p.url}) ---\n${p.text}`
        )
        .join("\n\n");

      const res = await window.lumina.askGemini(
        `${contextText}\n\nЗапрос пользователя: ${finalPrompt}`
      );
      setAiReply(res.text || res.error || "Пусто.");
    } catch (e) {
      setAiReply(String(e));
    } finally {
      setAiLoading(false);
    }
  };

  const extractLinks = async () => {
    if (!window.lumina) return;
    setAiLoading(true);
    try {
      const links = await window.lumina.getPageLinks();
      if (links.length === 0) {
        setAiReply("На текущей странице внешние ссылки не найдены.");
      } else {
        setAiReply(
          links.map((l, idx) => `${idx + 1}. ${l.text}\n${l.href}`).join("\n\n")
        );
      }
    } finally {
      setAiLoading(false);
    }
  };

  const toggleAiTabSelection = (id: string) => {
    setSelectedAiTabs((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const pq = paletteQuery.trim().toLowerCase();
  const paletteEntries = [
    ...tabs.map((t) => ({
      id: `tab-${t.id}`,
      group: "Вкладка",
      label: t.title || t.url,
      sub: `${t.space} • ${t.url}`,
      action: () => window.lumina?.switchTab(t.id),
    })),
    ...bookmarks.map((b) => ({
      id: `bm-${b.id}`,
      group: "Закладка",
      label: b.title,
      sub: b.url,
      action: () => go(b.url),
    })),
    ...history.slice(0, 15).map((h) => ({
      id: `his-${h.id}`,
      group: "История",
      label: h.title,
      sub: h.url,
      action: () => go(h.url),
    })),
    {
      id: "cmd-new-tab",
      group: "Команда",
      label: "Новая вкладка",
      sub: "Ctrl + T",
      action: () => window.lumina?.createTab(START_URL, space),
    },
    {
      id: "cmd-split",
      group: "Команда",
      label: splitId ? "Выключить Split View" : "Включить Split View",
      sub: "Два сайта рядом",
      action: () => {
        setPaletteOpen(false);
        toggleSplitView();
      },
    },
    {
      id: "cmd-reopen",
      group: "Команда",
      label: "Восстановить закрытую вкладку",
      sub: "Ctrl + Shift + T",
      action: () => window.lumina?.reopenClosedTab(),
    },
    {
      id: "cmd-ai",
      group: "Команда",
      label: "Открыть / закрыть Lumina AI",
      sub: "Панель ассистента",
      action: () => {
        setPaletteOpen(false);
        setAiOpen((v) => !v);
      },
    },
  ].filter(
    (item) =>
      !pq ||
      item.label.toLowerCase().includes(pq) ||
      item.sub.toLowerCase().includes(pq) ||
      item.group.toLowerCase().includes(pq)
  );

  useEffect(() => {
    setPaletteIndex(0);
  }, [paletteQuery, paletteOpen]);

  const handlePaletteKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (paletteEntries.length > 0) {
        setPaletteIndex((prev) => (prev + 1) % paletteEntries.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (paletteEntries.length > 0) {
        setPaletteIndex(
          (prev) => (prev - 1 + paletteEntries.length) % paletteEntries.length
        );
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = paletteEntries[paletteIndex];
      if (target) {
        setPaletteOpen(false);
        target.action();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setPaletteOpen(false);
    }
  };

  return (
    <div className="relative flex flex-col h-screen w-screen bg-[#06040d] text-zinc-100 select-none overflow-hidden">
      <div
        style={{ backgroundImage: THEME_GRADIENTS[bgTheme] }}
        className="pointer-events-none absolute inset-0 opacity-90 transition-all duration-500"
      />

      <header
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
        className="relative z-20 h-12 px-3 flex items-center gap-2 bg-[#0b0812]/85 backdrop-blur-md border-b border-white/10 shrink-0"
      >
        <div
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => setCompactSidebar((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition"
            title={compactSidebar ? "Развернуть сайдбар" : "Свернуть сайдбар"}
          >
            {compactSidebar ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => go(START_URL)}
            className="flex items-center gap-2 pr-2 hover:opacity-90 transition"
          >
            <LuminaLogo size={24} />
            <span className="text-sm font-bold tracking-wider bg-gradient-to-r from-rose-400 to-violet-400 bg-clip-text text-transparent">
              LUMINA
            </span>
          </button>

          <button
            type="button"
            onClick={() => window.lumina?.goBack()}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition"
            title="Назад"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => window.lumina?.goForward()}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition"
            title="Вперёд"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => window.lumina?.reload()}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition"
            title="Обновить"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => go(START_URL)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition"
            title="Старт"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(address);
          }}
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="flex-1"
        >
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Введи URL или запрос..."
            className="w-full h-8 px-3.5 rounded-lg bg-white/[0.06] border border-white/10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/70 transition"
          />
        </form>

        <div
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => {
              setPaletteOpen(true);
              setPaletteQuery("");
            }}
            className="flex items-center gap-1 px-2.5 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300 transition"
            title="Command Palette (Ctrl + K)"
          >
            <Command className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={toggleSplitView}
            className={`p-1.5 rounded-lg border transition ${
              splitId
                ? "bg-violet-500/25 border-violet-400/60 text-violet-200"
                : "bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]"
            }`}
            title="Split View (два сайта рядом)"
          >
            <Columns2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => window.lumina?.reopenClosedTab()}
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition"
            title="Восстановить закрытую вкладку (Ctrl + Shift + T)"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleBookmark}
            disabled={currentUrl.startsWith("lumina://")}
            className={`p-1.5 rounded-lg border transition disabled:opacity-35 ${
              isBookmarked
                ? "bg-amber-500/20 border-amber-400/60 text-amber-300"
                : "bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]"
            }`}
            title={isBookmarked ? "Убрать из закладок" : "В закладки"}
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setDownloadsOpen((v) => !v)}
            className={`relative p-1.5 rounded-lg border transition ${
              downloadsOpen
                ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                : "bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]"
            }`}
            title="Загрузки"
          >
            <Download className="w-4 h-4" />
            {downloads.some((d) => d.state === "progressing") && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium border transition ${
              aiOpen
                ? "bg-rose-500/20 border-rose-400/60 text-rose-200"
                : "bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-rose-400" />
            AI
          </button>

          <div className="h-4 w-px bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={() => window.lumina?.minimize()}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition"
            title="Свернуть"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.lumina?.maximize()}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition"
            title="Развернуть"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => window.lumina?.closeWindow()}
            className="p-1.5 rounded-lg hover:bg-rose-500/30 text-zinc-400 hover:text-rose-200 transition"
            title="Закрыть"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="relative z-10 flex-1 flex min-h-0">
        <aside
          className={`${
            compactSidebar ? "w-14" : "w-56"
          } bg-[#090710]/85 backdrop-blur-md border-r border-white/10 flex flex-col shrink-0 transition-all duration-150`}
        >
          <div className="p-2 border-b border-white/10 flex items-center gap-1">
            {!compactSidebar && (
              <Layers className="w-3.5 h-3.5 text-rose-400 ml-1 shrink-0" />
            )}
            {SPACES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleSelectSpace(s)}
                title={s}
                className={`flex-1 py-1 rounded-md text-xs font-medium transition ${
                  space === s
                    ? "bg-rose-500/25 text-rose-100 border border-rose-500/40"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                }`}
              >
                {compactSidebar ? s[0] : s}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {tabs
              .filter((t) => t.space === space)
              .map((tab) => (
                <div
                  key={tab.id}
                  onClick={() => window.lumina?.switchTab(tab.id)}
                  title={tab.title || tab.url}
                  className={`group flex items-center justify-between gap-1.5 px-2 py-2 rounded-lg cursor-pointer text-xs transition ${
                    tab.id === activeId
                      ? "bg-white/[0.1] text-white border border-rose-500/40"
                      : tab.id === splitId
                      ? "bg-violet-500/15 text-violet-100 border border-violet-500/40"
                      : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {tab.pinned && (
                      <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                    )}
                    {tab.frozen && (
                      <Snowflake className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                    {!compactSidebar && (
                      <span className="truncate">{tab.title || tab.url}</span>
                    )}
                  </div>
                  {!compactSidebar && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                      {!tab.url.startsWith("lumina://") && tab.id !== activeId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.lumina?.setSplitTab(
                              splitId === tab.id ? null : tab.id
                            );
                          }}
                          className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-violet-300"
                          title="Открыть справа в Split View"
                        >
                          <Columns2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.lumina?.togglePin(tab.id);
                        }}
                        className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-amber-300"
                        title={tab.pinned ? "Открепить" : "Закрепить"}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.lumina?.closeTab(tab.id);
                        }}
                        className="p-0.5 rounded hover:bg-rose-500/30"
                        title="Закрыть"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>

          {!compactSidebar && frozenCount > 0 && (
            <div className="px-2.5 py-1.5 border-t border-white/10 text-[11px] text-sky-300/90 flex items-center justify-between">
              <span>Заморожено: {frozenCount}</span>
              <span>~{frozenCount * 120} MB</span>
            </div>
          )}

          <div className="p-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => window.lumina?.createTab(START_URL, space)}
              title="Новая вкладка"
              className="w-full py-1.5 px-2 rounded-lg bg-gradient-to-r from-rose-600/30 to-violet-600/25 hover:from-rose-600/40 hover:to-violet-600/35 border border-rose-500/40 text-rose-100 text-xs font-medium flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              {!compactSidebar && <span>Новая вкладка</span>}
            </button>
          </div>
        </aside>

        <main ref={viewportRef} className="flex-1 min-w-0 overflow-y-auto">
          {isInternal && (
            <div className="min-h-full flex flex-col items-center justify-center p-6">
              <div className="w-full max-w-2xl space-y-6">
                <div className="flex flex-col items-center text-center space-y-2">
                  <div className="p-1 rounded-2xl bg-white/5 border border-white/10 shadow-2xl">
                    <LuminaLogo size={46} />
                  </div>
                  <h1 className="text-3xl font-bold tracking-tight text-white">
                    LUMINA
                  </h1>
                  <p className="text-xs text-zinc-400">
                    {searchQuery
                      ? `Результаты поиска по запросу «${searchQuery}»`
                      : `Пространство ${space} • AdBlock активен • Ctrl+K палитра`}
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!query.trim()) return;
                    const q = query.trim();
                    const isUrl =
                      /^https?:\/\//i.test(q) ||
                      /^localhost(:\d+)?/i.test(q) ||
                      (q.includes(".") && !q.includes(" "));
                    go(isUrl ? q : `lumina://search?q=${encodeURIComponent(q)}`);
                  }}
                  className="relative flex items-center"
                >
                  <Search className="w-4 h-4 text-zinc-400 absolute left-4 pointer-events-none" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Напиши запрос, URL или localhost:3000..."
                    className="w-full h-12 pl-11 pr-24 rounded-2xl bg-[#0e0a18]/80 backdrop-blur-md border border-white/15 text-sm text-white placeholder:text-zinc-500 shadow-2xl focus:outline-none focus:border-rose-500/80 transition"
                  />
                  <button
                    type="submit"
                    className="absolute right-1.5 h-9 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-xs font-semibold text-white shadow transition"
                  >
                    Найти
                  </button>
                </form>

                {!searchQuery && (
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                      <Server className="w-3.5 h-3.5 text-rose-400" />
                      Localhost:
                    </span>
                    {DEV_PORTS.map((port) => {
                      const online = Boolean(activePorts[port]);
                      return (
                        <button
                          key={port}
                          type="button"
                          onClick={() => go(`http://localhost:${port}`)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border flex items-center gap-1.5 transition ${
                            online
                              ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25"
                              : "bg-[#0e0a18]/70 border-white/10 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              online ? "bg-emerald-400" : "bg-zinc-600"
                            }`}
                          />
                          :{port}
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchQuery ? (
                  <div className="space-y-3">
                    {aiSummary && (
                      <div className="p-4 rounded-2xl bg-[#120c1d]/85 backdrop-blur-md border border-violet-500/35 text-xs text-zinc-100 whitespace-pre-wrap leading-relaxed shadow-xl">
                        <div className="text-violet-300 font-semibold mb-1.5 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                          Быстрый ответ AI
                        </div>
                        {aiSummary}
                      </div>
                    )}

                    {searchLoading ? (
                      <div className="p-6 rounded-2xl bg-[#0e0a18]/75 backdrop-blur-md border border-white/10 text-xs text-zinc-400 text-center">
                        Ищу в сети...
                      </div>
                    ) : results.length > 0 ? (
                      <div className="space-y-2.5">
                        {results.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => go(item.url)}
                            className="w-full p-3.5 rounded-2xl bg-[#0e0a18]/80 hover:bg-[#171126]/90 backdrop-blur-md border border-white/10 hover:border-rose-500/40 text-left space-y-1 transition group"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-rose-300 group-hover:text-rose-200 truncate">
                                {item.title}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5 text-zinc-500 group-hover:text-rose-300 shrink-0" />
                            </div>
                            <div className="text-[11px] text-emerald-400/80 truncate">
                              {item.url}
                            </div>
                            {item.snippet && (
                              <div className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                                {item.snippet}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-[#0e0a18]/80 backdrop-blur-md border border-white/10 text-xs text-zinc-300 flex items-center justify-between gap-3">
                        <span>
                          {searchError ||
                            "Поисковик не отдал ссылки по этому запросу."}
                        </span>
                        <button
                          type="button"
                          onClick={() => go(START_URL)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/40 border border-rose-500/40 text-rose-100 shrink-0"
                        >
                          На старт
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setStartTab("quick")}
                          className={`px-3 py-1 rounded-lg text-xs border transition ${
                            startTab === "quick"
                              ? "bg-rose-500/25 border-rose-400/60 text-white"
                              : "bg-[#0e0a18]/70 border-white/10 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          Быстрые ссылки
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartTab("bookmarks")}
                          className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs border transition ${
                            startTab === "bookmarks"
                              ? "bg-rose-500/25 border-rose-400/60 text-white"
                              : "bg-[#0e0a18]/70 border-white/10 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <Bookmark className="w-3 h-3" />
                          Закладки ({bookmarks.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartTab("history")}
                          className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs border transition ${
                            startTab === "history"
                              ? "bg-rose-500/25 border-rose-400/60 text-white"
                              : "bg-[#0e0a18]/70 border-white/10 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <History className="w-3 h-3" />
                          История ({history.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartTab("notes")}
                          className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs border transition ${
                            startTab === "notes"
                              ? "bg-rose-500/25 border-rose-400/60 text-white"
                              : "bg-[#0e0a18]/70 border-white/10 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <StickyNote className="w-3 h-3" />
                          Заметки
                        </button>
                      </div>

                      {startTab === "history" && history.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHistory([])}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 transition"
                        >
                          <Trash2 className="w-3 h-3" />
                          Очистить
                        </button>
                      )}
                    </div>

                    {startTab === "quick" && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {QUICK_LINKS.map((item) => (
                          <button
                            key={item.url}
                            type="button"
                            onClick={() => go(item.url)}
                            className="p-3.5 rounded-2xl bg-[#0e0a18]/75 hover:bg-[#171126]/90 backdrop-blur-md border border-white/10 hover:border-rose-500/40 text-left transition group"
                          >
                            <div className="flex items-center justify-between mb-2">
                              <Globe className="w-4 h-4 text-rose-400 group-hover:scale-105 transition" />
                              <ExternalLink className="w-3 h-3 text-zinc-600 group-hover:text-zinc-300" />
                            </div>
                            <div className="text-sm font-semibold text-white">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {item.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {startTab === "bookmarks" && (
                      <div className="space-y-2">
                        {bookmarks.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-[#0e0a18]/75 backdrop-blur-md border border-white/10 text-xs text-zinc-400 text-center">
                            Закладок пока нет. Открой сайт и нажми иконку закладки вверху.
                          </div>
                        ) : (
                          bookmarks.map((item) => (
                            <div
                              key={item.id}
                              onClick={() => go(item.url)}
                              className="p-3 rounded-xl bg-[#0e0a18]/80 hover:bg-[#171126]/90 backdrop-blur-md border border-white/10 hover:border-rose-500/40 flex items-center justify-between gap-3 cursor-pointer transition"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {item.url}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setBookmarks((prev) =>
                                    prev.filter((b) => b.id !== item.id)
                                  );
                                }}
                                className="p-1.5 rounded-lg hover:bg-rose-500/25 text-zinc-400 hover:text-rose-200 transition"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {startTab === "history" && (
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {history.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-[#0e0a18]/75 backdrop-blur-md border border-white/10 text-xs text-zinc-400 text-center">
                            История посещений пуста.
                          </div>
                        ) : (
                          history.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => go(item.url)}
                              className="w-full p-3 rounded-xl bg-[#0e0a18]/80 hover:bg-[#171126]/90 backdrop-blur-md border border-white/10 hover:border-rose-500/40 flex items-center justify-between gap-3 text-left transition"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {item.url}
                                </div>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            </button>
                          ))
                        )}
                      </div>
                    )}

                    {startTab === "notes" && (
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Быстрые заметки, ссылки, команды — сохраняется само..."
                        className="w-full h-44 p-3.5 rounded-2xl bg-[#0e0a18]/80 backdrop-blur-md border border-white/10 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60 resize-none"
                      />
                    )}
                  </div>
                )}

                <div className="flex items-center justify-center gap-1.5 pt-1 flex-wrap">
                  <Palette className="w-3.5 h-3.5 text-zinc-400 mr-1" />
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setAutoTheme(false);
                        setBgTheme(t.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                        bgTheme === t.id
                          ? "bg-rose-500/25 border-rose-400/60 text-white"
                          : "bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setAutoTheme((v) => {
                        const next = !v;
                        if (next) setBgTheme(SPACE_THEMES[space]);
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                      autoTheme
                        ? "bg-violet-500/25 border-violet-400/60 text-violet-100"
                        : "bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Авто-тема: {autoTheme ? "ON" : "OFF"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        {downloadsOpen && (
          <aside className="w-72 bg-[#090710]/90 backdrop-blur-md border-l border-white/10 flex flex-col shrink-0 p-3 gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-sky-400">
              <span className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                Загрузки ({downloads.length})
              </span>
              <button
                type="button"
                onClick={() => setDownloadsOpen(false)}
                className="p-1 rounded hover:bg-white/10 text-zinc-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {downloads.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-zinc-400 text-center">
                  Загрузок пока нет.
                </div>
              ) : (
                downloads.map((d) => {
                  const pct =
                    d.totalBytes > 0
                      ? Math.min(
                          100,
                          Math.round((d.receivedBytes / d.totalBytes) * 100)
                        )
                      : d.state === "completed"
                      ? 100
                      : 0;
                  return (
                    <div
                      key={d.id}
                      className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white truncate">
                          {d.filename}
                        </span>
                        {d.savePath && (
                          <button
                            type="button"
                            onClick={() =>
                              window.lumina?.showDownloadInFolder(d.savePath)
                            }
                            className="p-1 rounded hover:bg-white/10 text-zinc-300 shrink-0"
                            title="Открыть в папке"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full transition-all ${
                            d.state === "completed"
                              ? "bg-emerald-400"
                              : d.state === "progressing"
                              ? "bg-sky-400"
                              : "bg-rose-400"
                          }`}
                        />
                      </div>
                      <div className="text-[10px] text-zinc-400 flex justify-between">
                        <span>
                          {d.state === "completed"
                            ? "Готово"
                            : d.state === "progressing"
                            ? `${pct}%`
                            : "Прервано"}
                        </span>
                        <span>
                          {(d.receivedBytes / (1024 * 1024)).toFixed(1)} MB
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {aiOpen && (
          <aside className="w-72 bg-[#090710]/90 backdrop-blur-md border-l border-white/10 flex flex-col shrink-0 p-3 gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-400">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Lumina AI
              </span>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="p-1 rounded hover:bg-white/10 text-zinc-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  keyConfigured
                    ? "Ключ сохранён (обновить)..."
                    : "Gemini API Key..."
                }
                className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-rose-500/60"
              />
              <button
                type="button"
                onClick={handleSaveApiKey}
                className="px-2.5 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-[11px] font-medium text-zinc-200 transition shrink-0"
              >
                Сохранить
              </button>
            </div>
            {externalTabs.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] text-zinc-400">
                  Вкладки в контексте ({selectedAiTabs.length || "текущая"}):
                </div>
                <div className="flex gap-1 flex-wrap max-h-16 overflow-y-auto">
                  {externalTabs.map((t) => {
                    const checked = selectedAiTabs.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleAiTabSelection(t.id)}
                        className={`px-2 py-0.5 rounded text-[10px] border truncate max-w-[125px] transition ${
                          checked
                            ? "bg-violet-500/25 border-violet-400/60 text-violet-100"
                            : "bg-white/[0.04] border-white/10 text-zinc-400"
                        }`}
                      >
                        {t.title || t.url}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex gap-1 flex-wrap">
              {AI_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => askAi(p.text)}
                  className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 text-[10px] text-zinc-300 hover:text-white transition"
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={extractLinks}
                className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-sky-500/20 border border-white/10 text-[10px] text-sky-300 flex items-center gap-1 transition"
              >
                <Link2 className="w-2.5 h-2.5" />
                Ссылки
              </button>
            </div>
            <div className="flex-1 overflow-y-auto rounded-xl bg-white/[0.03] border border-white/10 p-2.5 text-xs text-zinc-200 whitespace-pre-wrap">
              {aiLoading ? "Думаю..." : aiReply || "Готов к запросу."}
            </div>
            <div className="flex gap-1.5">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") askAi();
                }}
                placeholder="Спросить..."
                className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.06] border border-white/10 text-xs focus:outline-none focus:border-rose-500/60"
              />
              <button
                type="button"
                onClick={() => askAi()}
                disabled={aiLoading}
                className="px-2.5 h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </aside>
        )}
      </div>

      {paletteOpen && (
        <div
          onClick={() => setPaletteOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center pt-20 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handlePaletteKeyDown}
            className="w-full max-w-lg rounded-2xl bg-[#0e0a18]/95 border border-white/15 shadow-2xl overflow-hidden"
          >
            <div className="p-3 border-b border-white/10 flex items-center gap-2">
              <Search className="w-4 h-4 text-rose-400 shrink-0" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Поиск по вкладкам, закладкам, истории и командам (↑/↓, Enter)..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="p-1 rounded hover:bg-white/10 text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {paletteEntries.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-400">
                  Ничего не найдено
                </div>
              ) : (
                paletteEntries.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setPaletteIndex(idx)}
                    onClick={() => {
                      setPaletteOpen(false);
                      item.action();
                    }}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                      idx === paletteIndex
                        ? "bg-white/[0.1]"
                        : "hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {item.sub}
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/30 text-rose-200 shrink-0">
                      {item.group}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserApp />
    </ErrorBoundary>
  );
}

export default App;