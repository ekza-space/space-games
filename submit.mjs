import { localRepo } from "./local-repo.mjs";
import { parseArgs } from "node:util";
import { rename, writeFile } from "node:fs/promises";
import { catalog, format, inspect, propose, readCatalog, report } from "./registry.mjs";

try {
  const { values: { manifest, update, "local-repo": local } } = parseArgs({
    options: { "local-repo": { type: "string" }, manifest: { type: "string" }, update: { type: "boolean" } },
  });
  if (!manifest) throw new Error("Usage: node submit.mjs --manifest URL [--update] [--local-repo PATH]");
  const fetcher = local === undefined ? fetch : localRepo(local).fetch;
  if (local !== undefined) console.log("Local verification only. Repeat without --local-repo after publishing the game.");
  const entry = await inspect(manifest, undefined, fetcher);
  const next = propose(await readCatalog(), entry, update);
  const staged = new URL("./.catalog-" + process.pid + ".tmp", catalog);
  await writeFile(staged, format(next), { flag: "wx" });
  await rename(staged, catalog);
  report(entry);
  console.log("Prepared catalog.json. Review the diff and open a pull request in ekza-space/space-games.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
