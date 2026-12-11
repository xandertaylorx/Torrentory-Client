import { useEffect, useRef } from "react";

/**
 * Torrentory Messenger, bundled with the app (web/messenger → messenger.html) and shown in a
 * same-origin frame so its styles and state stay separate from the client. The frame is created
 * the first time Messages opens and then kept alive while you're elsewhere in the app, so chats
 * stay connected and calls keep going. Peer-to-peer and end-to-end encrypted; nothing touches a server.
 */
export function MessagesView({ visible, dark, onUnread, onRinging }: {
  visible: boolean; dark: boolean; onUnread: (count: number) => void; onRinging: (ringing: boolean) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const src = useRef(`/messenger.html?embed=1&theme=${dark ? "dark" : "light"}`);
  const post = (type: string, value: unknown) => frame.current?.contentWindow?.postMessage({ type, value }, location.origin);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: string; value?: unknown } | null;
      if (data?.type === "torrentory:unread") onUnread(Number(data.value) || 0);
      if (data?.type === "torrentory:ringing") onRinging(Boolean(data.value));
    };
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, [onUnread, onRinging]);
  useEffect(() => { post("torrentory:theme", dark ? "dark" : "light"); }, [dark]);
  useEffect(() => {
    post("torrentory:visible", visible);
    if (visible) frame.current?.focus();
  }, [visible]);

  return <section className="messages-view" hidden={!visible} aria-label="Messages">
    <iframe
      ref={frame}
      src={src.current}
      title="Torrentory Messenger"
      allow="camera; microphone; display-capture; autoplay; clipboard-read; clipboard-write; fullscreen"
      onLoad={() => { post("torrentory:theme", dark ? "dark" : "light"); post("torrentory:visible", visible); }}
    />
  </section>;
}
