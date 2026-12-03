import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { localSupabaseOrigin, PRODUCT_MODEL_PATH } from "./src/lib/productModelEndpoint";

function localModelProxy(mode: string) {
  const env = loadEnv(mode, process.cwd());
  const target = localSupabaseOrigin(env.VITE_SUPABASE_URL);
  return target ? { [PRODUCT_MODEL_PATH]: { target, changeOrigin: true } } : undefined;
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: localModelProxy(mode),
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    target: "es2020",
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react":    ["react", "react-dom", "react-router-dom"],
          "vendor-query":    ["@tanstack/react-query"],
          "vendor-supabase": ["@supabase/supabase-js"],
          "vendor-ui":       ["@radix-ui/react-dialog", "@radix-ui/react-select", "@radix-ui/react-collapsible", "@radix-ui/react-checkbox"],
        },
      },
    },
  },
}));
