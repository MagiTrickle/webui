import { serveStatic as honoServeStatic } from "hono/serve-static";
import { statSync } from "node:fs";

export function serveStatic(options: { root: string }) {
  return honoServeStatic({
    root: options.root,
    getContent: async (path) => {
      const file = Bun.file(path);
      return (await file.exists()) ? file.stream() : null;
    },
    isDir: (path) => {
      try {
        return statSync(path).isDirectory();
      } catch {
        return undefined;
      }
    },
  });
}
