import { execFileSync } from "node:child_process";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const getGitCommit = () => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
};

const buildInfo = {
  buildNumber: process.env.VITE_BUILD_NUMBER || process.env.GITHUB_RUN_NUMBER || "local",
  commit: process.env.VITE_COMMIT_HASH || process.env.GITHUB_SHA || getGitCommit(),
};

export default defineConfig({
  // Relative URLs, so dist/ works from any folder (a subpath, GitHub Pages, an artifact).
  base: "./",
  define: { __BUILD_INFO__: JSON.stringify(buildInfo) },
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: { port: 8080 },
  build: {
    chunkSizeWarningLimit: 2000,
    // Sounds are fetched, and some pages don't allow that for files written into the code.
    assetsInlineLimit: (file) => (file.endsWith(".mp3") ? false : undefined),
  },
});
