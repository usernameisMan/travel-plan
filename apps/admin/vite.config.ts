import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static SPA: Vercel only serves files, /api/* is rewritten to the backend (vercel.json).
// Locally, /api is proxied to the production backend unless VITE_API_PROXY points elsewhere.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY || "https://travel-plan-server-less-node.vercel.app",
        changeOrigin: true,
      },
    },
  },
});
