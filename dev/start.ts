import { createServer } from "vite";

import { buildTarget } from "../tools/target";

const { product } = buildTarget();
if (!process.env.API_URL) {
  // Keep each Vite instance paired with its own mock, even when several targets run together.
  process.env.MOCK_PORT ??= "0";
  const { server } = await import(
    product === "magitrickle" ? "./magitrickle.ts" : "./backend-mock.ts"
  );
  process.env.MOCK_PORT = String(server.port);
}

const vite = await createServer();
await vite.listen();
vite.printUrls();
