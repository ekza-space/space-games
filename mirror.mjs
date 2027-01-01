import { randomUUID } from "node:crypto";
import { mkdir, lstat, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { localRepo } from "./local-repo.mjs";
import { format, readCatalog, source, verifyRelease } from "./registry.mjs";

async function publish(root, path, contents) {
  const parts = path.split("/");
  const file = parts.pop();
  let dir = root;
  for (const part of parts) {
    dir = join(dir, part);
    try { await mkdir(dir); }
    catch (error) {
      if (error.code !== "EEXIST" || !(await lstat(dir)).isDirectory()) throw error;
    }
  }
  const stage = join(dir, ".publishing-" + randomUUID());
  await writeFile(stage, contents, { flag: "wx" });
  try { await rename(stage, join(dir, file)); }
  catch (error) { await unlink(stage); throw error; }
}

// The registry operator decides the clone and destination. Only entries from
// its exact GitHub origin can be included. Publish the release index last.
export async function mirror(current, local, out) {
  format(current);
  const entries = current.entries.filter(item => source(item.manifest) === local.repo);
  const root = resolve(out);
  await mkdir(root, { recursive: true });
  for (const entry of entries) {
    const { bytes, artifact } = await verifyRelease(entry.manifest, entry, local.fetch);
    const path = new URL(entry.manifest).pathname.slice(1);
    await publish(root, path.replace(/manifest\.json$/, "frame.html.b64"), artifact.toString("base64"));
    await publish(root, path, bytes);
  }
  await publish(root, "ekza-space/space-games/main/catalog.json", format({ ...current, entries }));
  return entries.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values: { repo, out } } = parseArgs({ options: { repo: { type: "string" }, out: { type: "string" } } });
    if (!repo || !out) throw new Error("Usage: node mirror.mjs --repo PATH --out PATH");
    const local = localRepo(repo);
    const count = await mirror(await readCatalog(), local, out);
    console.log("Mirrored", count, "verified release(s) from", local.repo, "to", out);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
