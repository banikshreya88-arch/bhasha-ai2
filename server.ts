import path from "path";
import fs from "fs";
import express, { type Request, type Response } from "express";
import { createApiApp } from "./server/app.ts";

async function startServer() {
  const app = createApiApp();
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith("sw.js")) {
            res.setHeader(
              "Cache-Control",
              "no-cache, no-store, must-revalidate"
            );
            res.setHeader("Service-Worker-Allowed", "/");
          } else if (filePath.endsWith("manifest.json")) {
            res.setHeader(
              "Content-Type",
              "application/manifest+json; charset=utf-8"
            );
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`BHASHA AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
