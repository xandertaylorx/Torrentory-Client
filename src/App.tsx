import { getCurrentWebview } from "@tauri-apps/api/webview";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownToLine, ArrowLeft, Check, CheckCircle2, FilePlus2, Layers, MessageCircle, Plus, Search, Settings as SettingsIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppUpdater } from "./features/updates/AppUpdater";
import { ProductTour } from "./features/tour/ProductTour";
import { Logo } from "./components/Logo";
import { AddTorrentModal } from "./features/torrents/AddTorrentModal";
import { DetailPanel } from "./features/torrents/DetailPanel";
import { EmptyState } from "./features/torrents/EmptyState";
import { CreateTorrentModal } from "./features/torrents/CreateTorrentModal";
import { MediaPlayer } from "./features/torrents/MediaPlayer";
import { TorrentRow } from "./features/torrents/TorrentRow";
import { SettingsModal } from "./features/settings/SettingsModal";
import { MessagesView } from "./features/messages/MessagesView";
import { getDefaultClientStatus, getSettings, listTorrents, makeDefaultTorrentClient, pauseTorrent, removeTorrent, resumeTorrent, saveSettings, takePendingOpenSources, torrentDetails } from "./lib/api";
import { mediaKind, subtitlesFor } from "./lib/media";
import type { DefaultClientStatus, Settings, TorrentDetails, TorrentFile, TorrentItem, TorrentSource } from "./lib/types";
import { applyAppearance } from "./lib/theme";
import { dragWindow } from "./lib/window";
import "./styles/app.css";

type Filter = "all" | "downloading" | "completed";
type View = "transfers" | "messages";
const filterNames: Record<Filter, string> = { all: "All transfers", downloading: "Downloading", completed: "Completed" };
const filterIcons = { all: Layers, downloading: ArrowDownToLine, completed: CheckCircle2 };
interface PlaybackSelection { item: TorrentItem; details: TorrentDetails; file: TorrentFile; fileId: number }
const isTauri = "__TAURI_INTERNALS__" in window;
const previewSettings: Settings = {
  downloadLocation: "/Users/you/Downloads", askWhereToSave: true, launchAtLogin: false,
  continueInBackground: true, completionNotifications: true, defaultClientPromptDismissed: false, confirmRemove: true,
  confirmDeleteFiles: true, downloadLimitKbps: 0, uploadLimitKbps: 0,
  listeningPort: 4240, incomingConnections: true, appearance: "system",
};
export default function App() {
  const [items, setItems] = useState<TorrentItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(isTauri ? null : previewSettings);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [incoming, setIncoming] = useState<TorrentSource | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [defaultClient, setDefaultClient] = useState<DefaultClientStatus | null>(null);
  const [makingDefault, setMakingDefault] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [playback, setPlayback] = useState<PlaybackSelection | null>(null);
  const [loadingMedia, setLoadingMedia] = useState<number | null>(null);
  const [detailsByTorrent, setDetailsByTorrent] = useState<Record<number, TorrentDetails | null>>({});
  const inspectedTorrents = useRef(new Set<number>());
  const [toast, setToast] = useState("");
  const [view, setView] = useState<View>("transfers");
  const [messagesOpened, setMessagesOpened] = useState(false);
  const [unread, setUnread] = useState(0);
  const [ringing, setRinging] = useState(false);
  const [dark, setDark] = useState(false);
  const showView = useCallback((next: View) => { setView(next); if (next === "messages") { setMessagesOpened(true); setSelected(null); } }, []);

  const refresh = () => listTorrents().then(setItems).catch((error) => setToast(String(error)));
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") { event.preventDefault(); setAddOpen(true); }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "n") { event.preventDefault(); setCreateOpen(true); }
      if ((event.metaKey || event.ctrlKey) && event.key === ",") { event.preventDefault(); setSettingsOpen(true); }
      if ((event.metaKey || event.ctrlKey) && event.key === "1") { event.preventDefault(); showView("transfers"); }
      if ((event.metaKey || event.ctrlKey) && event.key === "2") { event.preventDefault(); showView("messages"); }
      if (event.key === "Escape") setSelected(null);
    };
    addEventListener("keydown", keyboard);
    if (!isTauri) return () => removeEventListener("keydown", keyboard);
    void refresh(); void getSettings().then(setSettings); void getDefaultClientStatus().then(setDefaultClient).catch(() => undefined);
    const unlistenSnapshot = listen<{ torrents: TorrentItem[] }>("torrentory://snapshot", ({ payload }) => setItems(payload.torrents));
    const importPendingSource = async () => {
      const sources = await takePendingOpenSources();
      const source = sources[sources.length - 1];
      if (source) {
        setIncoming({ kind: source.startsWith("magnet:") ? "magnet" : "file", value: source });
        setAddOpen(true);
      }
    };
    const unlistenSource = listen("torrentory://open-source-available", () => void importPendingSource());
    void unlistenSource.then(() => importPendingSource()).catch((error) => setToast(String(error)));
    const unlistenDrop = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === "drop") {
        const path = event.payload.paths.find((candidate) => candidate.toLowerCase().endsWith(".torrent"));
        if (path) { setIncoming({ kind: "file", value: path }); setAddOpen(true); }
      }
    });
    return () => { void unlistenSnapshot.then((fn) => fn()); void unlistenSource.then((fn) => fn()); void unlistenDrop.then((fn) => fn()); removeEventListener("keydown", keyboard); };
  }, []);
  useEffect(() => {
    if (addOpen || createOpen || settingsOpen || playback) setTourOpen(false);
  }, [addOpen, createOpen, settingsOpen, playback]);
  useEffect(() => {
    if (!settings) return;
    const apply = () => setDark(applyAppearance(settings.appearance));
    apply();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener?.("change", apply);
    return () => media.removeEventListener?.("change", apply);
  }, [settings]);
  useEffect(() => { if (ringing) showView("messages"); }, [ringing, showView]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(""), 4500); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const present = new Set(items.map(({ id }) => id));
    inspectedTorrents.current.forEach((id) => { if (!present.has(id)) inspectedTorrents.current.delete(id); });
    items.forEach((item) => {
      if (!item.name || inspectedTorrents.current.has(item.id)) return;
      inspectedTorrents.current.add(item.id);
      setDetailsByTorrent((current) => ({ ...current, [item.id]: null }));
      void torrentDetails(item.id)
        .then((details) => setDetailsByTorrent((current) => ({ ...current, [item.id]: details })))
        .catch(() => inspectedTorrents.current.delete(item.id));
    });
  }, [items]);

  const filtered = useMemo(() => items.filter((item) => {
    const matchesFilter = filter === "all" || (filter === "completed" ? item.stats.finished : !item.stats.finished && item.stats.state === "live");
    return matchesFilter && (item.name || "").toLowerCase().includes(query.toLowerCase());
  }), [items, filter, query]);
  const selectedItem = view === "transfers" ? items.find((item) => item.id === selected) : undefined;
  const counts: Record<Filter, number> = { all: items.length, downloading: items.filter((i) => !i.stats.finished && i.stats.state === "live").length, completed: items.filter((i) => i.stats.finished).length };
  const liveCount = items.filter((item) => item.stats.state === "live").length;
  const showDefaultClientPrompt = Boolean(settings && defaultClient?.supported && !defaultClient.isDefault && !settings.defaultClientPromptDismissed);
  const mutate = async (action: () => Promise<unknown>) => { try { await action(); await refresh(); } catch (error) { setToast(String(error)); } };
  const makeDefault = async () => {
    setMakingDefault(true);
    try {
      const status = await makeDefaultTorrentClient();
      setDefaultClient(status);
      setToast(status.isDefault ? "Torrentory is now your default torrent client." : "Could not change the default torrent client.");
    } catch (error) {
      setToast(String(error));
    } finally {
      setMakingDefault(false);
    }
  };
  const dismissDefaultPrompt = async () => {
    if (!settings) return;
    const next = { ...settings, defaultClientPromptDismissed: true };
    setSettings(next);
    try { await saveSettings(next); } catch (error) { setToast(String(error)); }
  };

  const remove = (item: TorrentItem, deleteFiles: boolean) => {
    if (settings?.confirmRemove && !confirm(deleteFiles ? `Remove “${item.name}” and delete its downloaded files?` : `Remove “${item.name}” from Torrentory?`)) return;
    void mutate(() => removeTorrent(item.id, deleteFiles)); setSelected(null);
  };

  const playFile = (item: TorrentItem, details: TorrentDetails, file: TorrentFile, fileId: number) => {
    setPlayback({ item, details, file, fileId });
  };
  const playTorrent = async (item: TorrentItem) => {
    setLoadingMedia(item.id);
    try {
      const details = detailsByTorrent[item.id] ?? await torrentDetails(item.id);
      const firstPlayable = details.files
        .map((file, fileId) => ({ file, fileId }))
        .filter(({ file }) => file.included && mediaKind(file.name))
        .sort((a, b) => b.file.length - a.file.length)[0];
      if (!firstPlayable) {
        setToast("This torrent does not contain playable audio or video.");
        return;
      }
      playFile(item, details, firstPlayable.file, firstPlayable.fileId);
    } catch (error) {
      setToast(String(error));
    } finally {
      setLoadingMedia(null);
    }
  };

  return <div className={`app-shell ${selectedItem ? "with-detail" : ""} ${view === "messages" ? "messages-mode" : ""}`}>
    <aside className="sidebar" aria-label="Sidebar">
      <div className="sidebar-top" data-tauri-drag-region onMouseDown={dragWindow}><div className="sidebar-brand" data-tauri-drag-region><Logo /></div></div>
      <nav className="sidebar-nav" aria-label="Main">
        <div className="nav-section">
          <span className="nav-heading">Library</span>
          <div className="nav-group" role="tablist" aria-label="Transfers" data-tour="filters">{(["all", "downloading", "completed"] as Filter[]).map((name) => { const Icon = filterIcons[name]; const current = view === "transfers" && filter === name; return <button role="tab" aria-selected={current} className={`nav-item ${current ? "active" : ""}`} key={name} onClick={() => { setFilter(name); showView("transfers"); }}><Icon size={16} /><span>{filterNames[name]}</span><em>{counts[name]}</em></button>; })}</div>
        </div>
        <div className="nav-section">
          <span className="nav-heading">Social</span>
          <button data-tour="messages" className={`nav-item ${view === "messages" ? "active" : ""}`} aria-current={view === "messages" ? "page" : undefined} onClick={() => showView("messages")}><MessageCircle size={16} /><span>Messages</span>{ringing ? <i className="nav-ring" aria-label="Incoming call" /> : unread > 0 && <b className="nav-badge" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</b>}</button>
        </div>
      </nav>
      <div className="sidebar-foot">
        <div className="sidebar-status"><i className={liveCount ? "online" : ""} />{liveCount ? `Connected · ${liveCount} active` : "Ready"}</div>
        <div className="sidebar-actions"><AppUpdater tourActive={tourOpen} /><button data-tour="settings" className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Open settings" title="Settings (⌘,)"><SettingsIcon size={16} /></button></div>
      </div>
    </aside>
    <main className="main-view">
      {view === "transfers" && <>
        <header className="page-head" data-tauri-drag-region onMouseDown={dragWindow}>
          <div className="page-title" data-tauri-drag-region><h1>{filterNames[filter]}</h1><span>{counts[filter]} {counts[filter] === 1 ? "torrent" : "torrents"}</span></div>
          <div className="page-actions">
            {items.length > 0 && <label className="search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search transfers" aria-label="Search torrents" /></label>}
            <button data-tour="create" className="button" onClick={() => setCreateOpen(true)}><FilePlus2 size={15} /> Create</button>
            <button data-tour="add" className="button primary" onClick={() => { setIncoming(null); setAddOpen(true); }}><Plus size={15} /> Add torrent</button>
          </div>
        </header>
        <div className="page-body">
          {showDefaultClientPrompt && <section className="default-client-banner" aria-label="Default torrent client setup"><div className="default-client-icon"><Check size={15} /></div><div><strong>Make Torrentory your default torrent client</strong><span>Open .torrent files directly in Torrentory.</span></div><div className="default-client-actions"><button className="button quiet" onClick={() => void dismissDefaultPrompt()}>Not now</button><button className="button primary" disabled={makingDefault} onClick={() => void makeDefault()}>{makingDefault ? "Setting…" : "Make default"}</button></div></section>}
          {items.length === 0 ? <EmptyState onAdd={() => setAddOpen(true)} onPaste={async () => { const value = await navigator.clipboard.readText(); setIncoming({ kind: "magnet", value }); setAddOpen(true); }} /> : <section className="torrent-list" aria-label="Torrents" data-tour="library">{filtered.map((item) => { const mediaCount = detailsByTorrent[item.id]?.files.filter((file) => file.included && mediaKind(file.name)).length ?? 0; return <TorrentRow key={item.id} item={item} selected={selected === item.id} mediaCount={mediaCount} loadingMedia={loadingMedia === item.id} onSelect={() => setSelected(item.id)} onPlay={() => void playTorrent(item)} onPause={() => void mutate(() => pauseTorrent(item.id))} onResume={() => void mutate(() => resumeTorrent(item.id))} onRemove={(deleteFiles) => remove(item, deleteFiles)} />; })}{filtered.length === 0 && <div className="no-results">No torrents match this view.</div>}</section>}
        </div>
      </>}
      {view === "messages" && <header className="page-head messages-head" data-tauri-drag-region onMouseDown={dragWindow}>
        <button className="button quiet back-button" onClick={() => showView("transfers")} title="Back to transfers (⌘1)"><ArrowLeft size={15} /> Transfers</button>
        <div className="page-title" data-tauri-drag-region><h1>Messages</h1><span>Peer-to-peer · end-to-end encrypted · no accounts</span></div>
      </header>}
      {messagesOpened && <MessagesView visible={view === "messages"} dark={dark} onUnread={setUnread} onRinging={setRinging} />}
    </main>
    {selectedItem && <DetailPanel item={selectedItem} onClose={() => setSelected(null)} onPlayFile={(details, file, fileId) => playFile(selectedItem, details, file, fileId)} onPause={() => void mutate(() => pauseTorrent(selectedItem.id))} onResume={() => void mutate(() => resumeTorrent(selectedItem.id))} />}
    {addOpen && settings && <AddTorrentModal key={incoming?.value ?? "manual"} initialSource={incoming} defaultDestination={settings.downloadLocation} onClose={() => { setAddOpen(false); setIncoming(null); }} onAdded={refresh} />}
    {createOpen && <CreateTorrentModal onClose={() => setCreateOpen(false)} onCreated={setToast} />}
    {settingsOpen && settings && <SettingsModal value={settings} defaultClient={defaultClient} onDefaultClientChange={setDefaultClient} valueMakingDefault={makingDefault} onMakingDefaultChange={setMakingDefault} onToast={setToast} onChange={setSettings} onClose={() => setSettingsOpen(false)} onStartTour={() => { showView("transfers"); setTourOpen(true); }} />}
    {playback && <MediaPlayer torrentId={playback.item.id} torrentName={playback.item.name} file={playback.file} fileId={playback.fileId} playlist={playback.details.files.map((file, fileId) => ({ file, fileId })).filter(({ file }) => file.included && mediaKind(file.name))} subtitles={subtitlesFor(playback.details.files, playback.file)} torrentState={playback.item.stats.state} onSelect={(file, fileId) => playFile(playback.item, playback.details, file, fileId)} onResume={() => void mutate(() => resumeTorrent(playback.item.id))} onClose={() => setPlayback(null)} />}
    {tourOpen && <ProductTour onClose={() => setTourOpen(false)} />}
    {toast && <div className="toast" role="alert">{toast}</div>}
  </div>;
}
