import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { archivePlugin } from "./scripts/archive.mjs";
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
    archivePlugin(),
    iconPlugin(),
    {
      name: "public-archive",
      apply: "build",
      writeBundle() { copyFileSync("docs/records.json", "dist/client/records.json"); },
    },
  ],
});
