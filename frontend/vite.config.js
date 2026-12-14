import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // 188: /tg/* — Telegram mini-ilova alohida sahifa (CRM bundle'siz)
      input: { main: "index.html", tg: "tg.html" },
      output: {
        // Kutubxonalar alohida bo'laklarda: ilova kodi yangilanganda brauzer ularni qayta yuklamaydi
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/react-dom/") || id.includes("/react/") || id.includes("/scheduler/")) return "react";
          if (id.includes("/lucide-react/")) return "icons";
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
