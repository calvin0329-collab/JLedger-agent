// Standalone shim for "@hatch/space-sdk/build": bundles the web
// client with Bun.build + Tailwind into client/dist, which
// standalone/server.ts then serves as static files.

import { rm } from "node:fs/promises";
import { join } from "node:path";
import tailwind from "bun-plugin-tailwind";

// client/src imports actionFields with { type: "macro" }; macros are a
// Muse build feature. Strip the attribute so the runtime proxy in
// fields.ts is used instead. Client sources are not modified.
const stripMacroAttribute: Bun.BunPlugin = {
  name: "standalone-strip-macro",
  setup(build) {
    build.onLoad({ filter: /\.tsx?$/ }, async (args) => {
      const text = await Bun.file(args.path).text();
      if (!text.includes('type: "macro"')) return undefined;
      return {
        contents: text.replaceAll(' with { type: "macro" }', ""),
        loader: args.path.endsWith(".tsx") ? "tsx" : "ts",
      };
    });
  },
};

export async function buildClient(): Promise<void> {
  // `bun add file:./standalone/sdk` copies this package into
  // node_modules, so import.meta.dir is not the repo root. The build
  // is run from the repo root (bun run build:client); fall back to
  // the in-repo location when invoked from standalone/sdk directly.
  const root = (await Bun.file(join(process.cwd(), "client", "index.html")).exists())
    ? process.cwd()
    : join(import.meta.dir, "..", "..");
  const outdir = join(root, "client", "dist");
  await rm(outdir, { recursive: true, force: true });
  const result = await Bun.build({
    entrypoints: [join(root, "client", "index.html")],
    outdir,
    target: "browser",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [stripMacroAttribute, tailwind],
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error("client build failed");
  }
  console.log(`client built -> ${outdir}`);
}

if (import.meta.main) {
  await buildClient();
}
