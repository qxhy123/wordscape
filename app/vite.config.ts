import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".woff2": "font/woff2",
};

// 开发时在 /__site/ 下提供仓库根目录：逐句录音与原精读器（生产环境二者与 app/ 同级部署）。
function siteRoot(): Plugin {
  const root = path.resolve(__dirname, "..");
  return {
    name: "site-root",
    configureServer(server) {
      server.middlewares.use("/__site", (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        let url: string;
        try {
          url = decodeURIComponent((req.url || "/").split("?")[0]);
        } catch {
          res.writeHead(400);
          res.end();
          return;
        }
        if (url.includes("\0")) {
          res.writeHead(400);
          res.end();
          return;
        }
        const file = path.join(root, url.endsWith("/") ? `${url}index.html` : url);
        const rel = path.relative(root, file);
        if (rel.startsWith("..") || path.isAbsolute(rel)) {
          res.writeHead(403);
          res.end();
          return;
        }
        let stat;
        try {
          stat = statSync(file);
        } catch {
          return next();
        }
        if (!stat.isFile()) return next();

        const size = stat.size;
        const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
        const send = (code: number, headers: Record<string, string | number>, start: number, end: number) => {
          res.writeHead(code, headers);
          if (req.method === "HEAD" || end < start) {
            res.end();
            return;
          }
          const stream = createReadStream(file, { start, end });
          stream.on("error", () => res.destroy());
          stream.pipe(res);
        };

        const range = req.headers.range;
        if (range !== undefined) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
          if (!match || (!match[1] && !match[2])) {
            res.writeHead(416, { "Content-Range": `bytes */${size}` });
            res.end();
            return;
          }
          let start: number;
          let end: number;
          if (!match[1]) {
            const suffix = Number(match[2]);
            start = Math.max(0, size - suffix);
            end = size - 1;
            if (suffix === 0 || size === 0) {
              res.writeHead(416, { "Content-Range": `bytes */${size}` });
              res.end();
              return;
            }
          } else {
            start = Number(match[1]);
            end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
          }
          if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
            res.writeHead(416, { "Content-Range": `bytes */${size}` });
            res.end();
            return;
          }
          send(
            206,
            {
              "Content-Type": type,
              "Content-Length": end - start + 1,
              "Content-Range": `bytes ${start}-${end}/${size}`,
              "Accept-Ranges": "bytes",
            },
            start,
            end,
          );
          return;
        }

        send(
          200,
          {
            "Content-Type": type,
            "Content-Length": size,
            "Accept-Ranges": "bytes",
          },
          0,
          size - 1,
        );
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
