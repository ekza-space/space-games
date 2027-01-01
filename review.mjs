import { localRepo } from "./local-repo.mjs";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { checkAppReview, diff, inspect, maxCatalog, parse, readCatalog, report } from "./registry.mjs";

// Read the contributor's tree as inert data. No checkout or execution of PR code.
function fromGit(head) {
  if (!/^[a-f0-9]{40}$/.test(head)) throw new Error("Expected a full PR head SHA");
  const git = (...args) => execFileSync("git", args, { maxBuffer: maxCatalog, cwd: new URL(".", import.meta.url) });
  const changed = git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-only", "HEAD", head);
  const file = git("ls-tree", head, "--", "catalog.json");
  if (changed.toString() !== "catalog.json\n" || !file.toString().startsWith("100644 blob ")) {
    throw new Error("Only a regular catalog.json may change");
  }
  return [parse(git("show", "HEAD:catalog.json")), parse(git("show", head + ":catalog.json"))];
}

try {
  const { values: { candidate, head, moderate, "local-repo": local, "review-app": app } } = parseArgs({
    options: {
      "local-repo": { type: "string" }, candidate: { type: "string" }, head: { type: "string" },
      moderate: { type: "boolean" }, "review-app": { type: "string" },
    },
  });
  if ((candidate && head) || ((moderate || app !== undefined) && !candidate && !head)) {
    throw new Error("Usage: node review.mjs [--head SHA | --candidate FILE] [--moderate | --review-app RELEASE_ID] [--local-repo PATH]");
  }
  let entries;
  if (candidate || head) {
    const [before, after] = head ? fromGit(head) : [await readCatalog(), await readCatalog(candidate)];
    const { changed, removed, revoked } = diff(before, after, moderate);
    for (const entry of changed) {
      const prior = before.entries.find(item => item.id === entry.id);
      if (prior) console.log("Replaces", prior.id, prior.releaseId, prior.manifest);
      else console.log("New game", entry.id);
      if (prior?.app) console.log("Previous learning app permissions and course limits", JSON.stringify(prior.app));
    }
    for (const { id, releaseId } of removed) console.log("Remove", id, releaseId);
    for (const release of revoked) console.log("Revoke", release);
    entries = changed;
  } else {
    const current = await readCatalog();
    for (const id of current.revokedReleaseIds) console.log("Revoked", id);
    entries = current.entries;
  }
  const fetcher = local === undefined ? fetch : localRepo(local).fetch;
  if (local !== undefined) console.log("Local verification only. Repeat without --local-repo after publishing the game.");
  for (const entry of entries) {
    await inspect(entry.manifest, entry, fetcher);
    report(entry);
  }
  if (candidate || head) checkAppReview(entries, app);
  console.log("Verified", entries.length, "release(s). Human approval is separate.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
