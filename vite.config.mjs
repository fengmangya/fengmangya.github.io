import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { iconPlugin } from "./scripts/icons.mjs";
import { copyFileSync } from "node:fs";

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    cors: false,
    fs: { deny: ['**/.local/**', '**/.git/**', '.env', '.env.*', '*.{crt,pem}'] },
    watch: { ignored: ["**/.local/**", "**/docs/**"] },
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [
    react(),
    iconPlugin(),
    {
      name: "public-archive",
      apply: "build",
      transformIndexHtml() {
        return [{
          tag: "meta", injectTo: "head-prepend",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; connect-src 'self' https://api.github.com; form-action 'none'; base-uri 'none'; object-src 'none'",
          },
        }];
      },
      writeBundle() { copyFileSync("docs/records.json", "dist/client/records.json"); },
    },
  ],
});
