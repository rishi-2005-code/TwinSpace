import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  optimizeDeps: { exclude: ["colmap-wasm", "onnxruntime-web"] },
  server: {
    proxy: { "/api": "http://127.0.0.1:8765" },
    port: 5173,
    strictPort: true,
  },
  build: {
    // Three.js and its loaders are split out from the studio shell.
    chunkSizeWarningLimit: 820,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
})
