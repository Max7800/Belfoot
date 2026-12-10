import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { transformWithOxc } from "vite";

const root = fileURLToPath(new URL("./", import.meta.url));

// Tests locaux uniquement : aucun accès Supabase ni API-Football.
export default defineConfig({
  // Ces écrans Next utilisent JSX dans des fichiers .js. Vite ne les traite
  // pas par défaut ; transformation ciblée pour les tests de rendu isolés.
  plugins: [{
    name: "admin-jsx-for-tests",
    enforce: "pre",
    async transform(code, id) {
      if (!/\/(?:app\/admin\/layout|components\/admin\/(?:LiveStrategyPanel|OfficialSourcesPanel))\.js$/.test(id)) return null;
      return transformWithOxc(code, id, { lang: "jsx", jsx: { runtime: "automatic" }, sourceType: "module" });
    },
  }],
  resolve: {
    alias: [{ find: /^@\//, replacement: root }],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
  },
});
