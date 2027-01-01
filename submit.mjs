import { localRepo } from "./local-repo.mjs";
import { parseArgs } from "node:util";
import { rename, writeFile } from "node:fs/promises";
import { catalog, format, inspect, propose, readApp, readCatalog, report } from "./registry.mjs";

try {
  const { values: { manifest, update, app, "local-repo": local } } = parseArgs({
    options: {
      "local-repo": { type: "string" }, manifest: { type: "string" },
      update: { type: "boolean" }, app: { type: "string" },
    },
  });
  if (!manifest) throw new Error("Usage: node submit.mjs --manifest URL [--update] [--app FILE] [--local-repo PATH]");
  const fetcher = local === undefined ? fetch : localRepo(local).fetch;
  if (local !== undefined) console.log("Local verification only. Repeat without --local-repo after publishing the game.");
  const entry = await inspect(manifest, undefined, fetcher);
  // Every release starts with no grants, including updates from the same repo.
  if (app !== undefined) entry.app = await readApp(app);
  const current = await readCatalog();
  const next = propose(current, entry, update);
  if (!entry.app && current.entries.find(item => item.id === entry.id)?.app) {
    console.warn("This update removes Kids placement and app permissions. Include --app FILE to request them again.");
  }
  const staged = new URL("./.catalog-" + process.pid + ".tmp", catalog);
  await writeFile(staged, format(next), { flag: "wx" });
  await rename(staged, catalog);
  report(entry);
  console.log("Prepared catalog.json. Review the diff and open a pull request in ekza-space/space-games.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
