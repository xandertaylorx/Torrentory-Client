# Architecture

## Boundaries

```text
React UI
  → typed invoke wrappers (`src/lib/api.ts`)
  → Tauri commands (`src-tauri/src/commands.rs`)
  → `TorrentEngine` trait
  → embedded `RqbitEngine`
  → BitTorrent peers, DHT, and trackers
```

The engine is embedded in the Tauri Rust process. Torrentory Client does not start an HTTP service, expose a remote API, or implement BitTorrent itself.

## Frontend

`src/features/torrents/` owns the add flow, torrent list, and details panel. `src/features/settings/` owns the concise settings surface. Brand tokens live in `src/styles/app.css`, adapted directly from the Torrentory website: `#fafafa`/`#090909` backgrounds, monochrome panels, `#10b981` status signal, Geist/SF typography, thin neutral borders, and the ship mark.

The initial list is loaded with a Tauri command. After that, the backend emits `torrentory://snapshot` events every 750 ms so progress does not depend on UI polling. Native open/drop/deep-link events are normalized to `TorrentSource`.

## Messages

The Messages view is Torrentory Messenger (`web/messenger/`), the same code served at torrentory.com/chat. The client's Vite build has a second entry, `messenger.html`, that bundles it (its dependencies resolve from `web/node_modules`, so run `npm ci --prefix web` before building). The app shows it in a same-origin iframe with `?embed=1`, created the first time Messages opens and kept alive afterwards so chats and calls stay connected. The frame and the app talk only through `postMessage` on the app's own origin: the app sends the theme and whether Messages is on screen; the messenger reports its unread count and incoming calls. Embedded, every link or invite the messenger shares points at `https://www.torrentory.com/chat`, never the app's local page. Signalling uses public Nostr relays over `wss:` (allowed in the CSP); media and data go peer to peer over WebRTC. On macOS, calls need the microphone and camera usage strings in `Info.plist` and the matching hardened-runtime entitlements in `Entitlements.plist`.

## Native layer

`TorrentEngine` is an async object-safe trait. The current adapter wraps `librqbit::Api`, which gives stable serializable details and action types while keeping rqbit-specific types out of commands and UI.

The rqbit session enables JSON persistence and fast resume. Individual torrents may use their own absolute destination. Torrent metadata inspection uses rqbit's `list_only` mode, so the confirmation flow sees real metadata and does not create a fake download.

Media playback uses a loopback-only HTTP range server on a random port with a per-launch unguessable path token. Requests are backed by rqbit's `FileStream`, which waits for and prioritises missing pieces, allowing native WebKit audio/video playback and seeking before a torrent is complete without exposing arbitrary filesystem paths.

## Storage and recovery

- Torrent session: application data directory `/session`, maintained by rqbit
- Settings: application data directory `/settings.json`
- Window geometry: Tauri window-state plugin

Settings writes use `settings.json.tmp` followed by an atomic rename. rqbit periodically persists session metadata and fast-resume data. Shutdown is owned by the Tauri process and rqbit cancellation lifecycle.

## Adding another engine

Implement `TorrentEngine`, map engine state to the same serialized contract, and construct that implementation in `lib.rs`. No React component or Tauri command signature needs to change.
