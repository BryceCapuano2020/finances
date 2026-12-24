import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { timeouts } from "../../vitest.config.ts";
import { bootScript } from "./src/boot/plugin.ts";

export default defineConfig({
  plugins: [react(), bootScript()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "shared", minShareCount: 2, test: /\.(m?js|ts|tsx)$/ }] },
      },
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:8787",
      "/auth": "http://localhost:8787",
    },
  },
  test: { ...timeouts, environment: "node", include: ["src/**/*.test.{ts,tsx}"] },
});
