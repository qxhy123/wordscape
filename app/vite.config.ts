import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// 开发时在 /__site/ 下提供仓库根目录：逐句录音与原精读器（生产环境二者与 app/ 同级部署）。
function siteRoot(): Plugin {
  const root = path.resolve(__dirname, "..");
  return {
    name: "site-root",
    configureServer(server) {
      server.middlewares.use("/__site", (req, res, next) => {
        const rel = decodeURIComponent((req.url || "/").split("?")[0]);
        const file = path.join(root, rel.endsWith("/") ? `${rel}index.html` : rel);
        if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return next();
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: process.env.NCE_BASE || "/",
  define: {
    __DATA_VER__: JSON.stringify(Date.now().toString(36)),
  },
  plugins: [react(), siteRoot()],
  server: { port: 5189, strictPort: true },
  preview: { port: 5189, strictPort: true },
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
