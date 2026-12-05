import os from "node:os";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Keeping Vite's cache outside OneDrive avoids sync/indexing stalls on the dev server.
  cacheDir: process.env.VITE_CACHE_DIR || path.join(os.tmpdir(), "edumind-vite-cache"),
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  optimizeDeps: {
    // Pre-bundle everything up front so visiting a heavy route never triggers a mid-session reload.
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react-router-dom",
      "@tanstack/react-query",
      "lucide-react",
      "recharts",
      "react-markdown",
      "remark-gfm",
      "clsx",
      "tailwind-merge",
      "class-variance-authority",
    ],
  },
  server: {
    host: process.env.VITE_HOST || "127.0.0.1",
    port: 5173,
    warmup: {
      clientFiles: [
        "./src/main.tsx",
        "./src/App.tsx",
        "./src/layout/DashboardLayout.tsx",
        "./src/components/ui.tsx",
        "./src/components/common.tsx",
        "./src/pages/student/Subjects.tsx",
        "./src/pages/student/SubjectDetail.tsx",
      ],
    },
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY || "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: process.env.VITE_HOST || "127.0.0.1",
    port: 4173,
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY || "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    target: "es2020",
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          query: ["@tanstack/react-query"],
          ui: ["clsx", "tailwind-merge", "class-variance-authority", "lucide-react"],
          charts: ["recharts"],
          markdown: ["react-markdown", "remark-gfm"],
        },
      },
    },
  },
});
