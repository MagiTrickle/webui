import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { ViteMinifyPlugin } from "vite-plugin-minify";

import { keenetic, product, target } from "./webui.config.ts";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const isGo = product === "magitrickle";
const demo = isGo && (process.env.WEBUI_DEMO === "1" || process.env.WEBUI_DEMO === "true");
const base = demo ? "./" : "/";
const other = isGo ? "mt-c" : "magitrickle";
const forbidden = [`src/${other}/`, `static/${other}/`];
if (!demo) {
  forbidden.push("src/magitrickle/demo.ts", "dev/");
}
if (!keenetic) {
  forbidden.push(
    "src/mt-c/modules/settings/keenetic/",
    "src/magitrickle/modules/keenetic/",
    "src/shared/modules/keenetic/",
  );
}

// Excluded components must not renumber CSS selectors in another build.
const scopes = new Map(
  readdirSync(root("src"), { recursive: true })
    .map((file) => normalizePath("src/" + file))
    .filter((file) => file.endsWith(".svelte") && !forbidden.some((dir) => file.startsWith(dir)))
    .sort()
    .map((file, i) => [file, "s" + i.toString(36)]),
);
const publicDir = `static/${product}`;
const manifest = JSON.parse(readFileSync(root(`${publicDir}/manifest.json`), "utf8"));

// Also guard dynamic imports, CSS, and workers, before Rollup can tree-shake them.
function boundaries(): Plugin {
  const prefixes = forbidden.map((dir) => normalizePath(root(dir)));
  return {
    name: "product-boundaries",
    enforce: "pre",
    load(id) {
      if (prefixes.some((prefix) => normalizePath(id).startsWith(prefix))) {
        this.error(`${target} must not import ${id}`);
      }
    },
  };
}

// Check the files on disk so copied public assets and worker bundles are covered too.
function checkBundle(dir: string) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((file) =>
    file.isFile(),
  );
  const output = Buffer.concat(files.map((file) => readFileSync(join(file.parentPath, file.name))));
  const markers = isGo
    ? [
        "mt-c",
        "/profiles",
        "profile/",
        "ruleChanges",
        "/system/dns/stream",
        "/system/settings",
        "/hosts/groups",
        "/logs/stream",
        "rule name...",
      ]
    : ["MagiTrickle WebUI", "/dns/journal"];
  if (!keenetic) {
    if (isGo) markers.push("Keenetic");
    markers.push("/keenetic/policy", "/keenetic/clients", "keenetic-policy-enabled");
  }
  for (const marker of markers) {
    if (output.includes(marker)) throw new Error(`${target} contains ${marker}`);
  }
  const images = isGo
    ? ["static/mt-c/favicon.svg"]
    : ["static/magitrickle/favicon.png", "src/magitrickle/assets/logo.svg"];
  for (const image of images) {
    const bytes = readFileSync(root(image));
    if (output.includes(bytes) || output.includes(bytes.toString("base64")))
      throw new Error(`${target} contains ${image}`);
  }
}

export default defineConfig(({ command, isPreview }) => ({
  base,
  server:
    command === "serve" && !isPreview
      ? {
          host: process.env.API_URL ? "127.0.0.1" : true,
          proxy: {
            "/api/v1": {
              target: process.env.API_URL || "http://127.0.0.1:" + (process.env.MOCK_PORT ?? 6969),
              changeOrigin: true,
            },
          },
        }
      : undefined,
  publicDir,
  define: {
    "import.meta.env.VITE_APP_TITLE": JSON.stringify(manifest.name),
    "import.meta.env.VITE_ISSUE_LABEL": JSON.stringify(isGo ? "Bug Tracker" : "Issue Tracker"),
    "import.meta.env.VITE_APP_REPOSITORY": JSON.stringify(
      `https://github.com/MagiTrickle/${isGo ? "MagiTrickle" : "mt-c"}`,
    ),
    "import.meta.env.VITE_KEENETIC": JSON.stringify(keenetic),
  },
  resolve: {
    alias: {
      "#platform/settings": root(
        keenetic && !isGo
          ? "src/mt-c/modules/settings/keenetic/PolicyPanel.svelte"
          : "src/mt-c/modules/settings/PlatformSettings.empty.svelte",
      ),
      "#magitrickle/keenetic": root(
        keenetic && isGo
          ? "src/magitrickle/modules/keenetic/index.ts"
          : "src/magitrickle/components/platform.empty.ts",
      ),
      "#magitrickle/demo": root(demo ? "src/magitrickle/demo.ts" : "src/magitrickle/demo.empty.ts"),
    },
  },
  worker: { plugins: () => [boundaries()] },
  plugins: [
    boundaries(),
    {
      name: "check-bundle",
      writeBundle({ dir }) {
        if (!dir) this.error("Missing WebUI output directory");
        checkBundle(dir);
      },
    },
    {
      name: "product-entry",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          const resolveAsset = (path: string) =>
            base === "/" ? path : `${base}${path.replace(/^\/+/, "")}`;
          const { src, type, sizes } = manifest.icons[0];
          const iconHref = resolveAsset(src);
          const icon = `<link rel="icon" type="${type}" sizes="${sizes}" href="${iconHref}">`;
          return html
            .replace(
              "__ICONS__",
              isGo ? icon + `<link rel="apple-touch-icon" href="${iconHref}">` : icon,
            )
            .replace('href="/manifest.json"', `href="${resolveAsset("/manifest.json")}"`)
            .replace("__APP_TITLE__", manifest.name)
            .replace("/src/entry.ts", `/src/${product}/main.ts`);
        },
      },
    },
    svelte({
      compilerOptions:
        command === "build"
          ? {
              cssHash: ({ hash, filename, css }) =>
                (filename && scopes.get(filename)) || `s-${hash(filename ?? css)}`,
            }
          : {},
      onwarn(warning, defaultHandler) {
        if (warning.code === "a11y_interactive_supports_focus") return;
        if (warning.code === "a11y_click_events_have_key_events") return;
        if (warning.code === "a11y_no_static_element_interactions") return;
        defaultHandler(warning);
      },
    }),
    ViteMinifyPlugin(),
  ],
  build: {
    outDir: demo ? "dist/demo" : `dist/${target}`,
    modulePreload: { polyfill: false },
    cssTarget: "firefox115",
    emptyOutDir: true,
    target: "esnext",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor",
              test: /[/\\]node_modules[/\\]/,
            },
          ],
        },
      },
    },
  },
}));
