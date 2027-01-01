import type { Group } from "../src/magitrickle/types.ts";
import { createMagitrickleMockApp } from "./magitrickle-app.ts";
import { serveStatic } from "./serve-static.ts";

const groupsFile = Bun.file("./dev/groups.json");
const initialGroups: Group[] = (await groupsFile.exists())
  ? ((await groupsFile.json()).groups ?? [])
  : [];

const PORT = Number(Bun.env.MOCK_PORT ?? 6969);
const app = createMagitrickleMockApp({ initialGroups });

app.get("*", serveStatic({ root: "./dist/magitrickle" }));

export const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  fetch: app.fetch,
  idleTimeout: 0,
});
console.log(`running mock server on port ${server.port}...`);
