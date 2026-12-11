import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

const host = process.env.TAURI_DEV_HOST;
const root: string = __dirname;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react()],

  // Two pages: the client (index.html) and the bundled Torrentory Messenger (messenger.html),
  // whose source lives with the website in web/messenger and is shown in the app's Messages view.
  build: {
    target: "es2022",
    rollupOptions: { input: { main: resolve(root, "index.html"), messenger: resolve(root, "messenger.html") } },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
