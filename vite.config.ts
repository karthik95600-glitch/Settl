import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" lets the built site run from any folder or static host.
export default defineConfig({
  base: "./",
  plugins: [react()],
  // Don't watch Claude settings or design files: only app code needs live reload.
  server: { port: 5173, watch: { ignored: ["**/.claude/**", "**/design/**"] } },
});
