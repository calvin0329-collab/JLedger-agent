// Run manually with Bun to refresh the Muse server constants mirror.
const canonical = Bun.file(new URL("../packages/core/src/constants.ts", import.meta.url));
const mirror = new URL("../server/src/constants.ts", import.meta.url);
const args = Bun.argv.slice(2);

if (args.length === 0) {
  await Bun.write(mirror, canonical);
  console.log("Updated server/src/constants.ts from packages/core/src/constants.ts.");
} else if (args.length === 1 && args[0] === "--check") {
  const [source, target] = await Promise.all([canonical.text(), Bun.file(mirror).text()]);
  if (source.replaceAll("\r\n", "\n") === target.replaceAll("\r\n", "\n")) {
    console.log("Muse server constants mirror matches packages/core/src/constants.ts.");
  } else {
    console.error("Muse server constants mirror differs. Run bun scripts/sync-core.ts to sync it.");
    process.exitCode = 1;
  }
} else {
  console.error("Usage: bun scripts/sync-core.ts [--check]");
  process.exitCode = 1;
}
