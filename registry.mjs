import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

export const catalog = new URL("./catalog.json", import.meta.url);
export const maxCatalog = 256 * 1024;
const hash = /^[a-f0-9]{64}$/;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const decode = bytes => new TextDecoder("utf-8", { fatal: true }).decode(bytes);

function check(value, error) {
  if (!value) throw new Error(error);
}

function fields(record, expected) {
  const keys = expected.split(" ");
  check(record && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key)),
    "Unexpected catalog fields");
}

function metadata({ id, title }) {
  check(typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,47}$/.test(id), "Invalid game id");
  check(typeof title === "string" && title.trim() === title && title.length && title.length <= 80 &&
    !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(title), "Invalid game title");
}

// Match the raw input first. Never normalize attacker-supplied path segments,
// follow redirects, forward credentials, or fetch a second author-provided URL.
export function source(url) {
  check(typeof url === "string" && url.length <= 512, "Invalid manifest URL");
  const match = /^https:\/\/raw\.githubusercontent\.com\/([a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9._-]{1,100})\/[a-f0-9]{40}\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*manifest\.json$/.exec(url);
  check(match && new URL(url).href === url, "Expected raw GitHub manifest at a full commit SHA");
  return match[1];
}

// Only this capability set is currently supported. The approved catalog entry,
// never a self-asserted permission in a downloaded manifest, controls access.
function appValid(app) {
  fields(app, "schemaVersion placements permissions units steps");
  check(app.schemaVersion === 1, "Unsupported app schema");
  check(Array.isArray(app.placements) && app.placements.length === 1 &&
    app.placements[0] === "kids", "Expected only the kids placement");
  const permissions = ["save.self", "progress.self", "practice.append"];
  check(Array.isArray(app.permissions) && app.permissions.length === permissions.length &&
    permissions.every((permission, i) => app.permissions[i] === permission), "Unsupported app permissions");
  check(Number.isInteger(app.units) && app.units >= 1 && app.units <= 1000, "Expected 1–1,000 units");
  check(Number.isInteger(app.steps) && app.steps >= 1 && app.steps <= 100, "Expected 1–100 steps");
}

export async function readApp(file) {
  const info = await stat(file);
  check(info.isFile() && info.size <= 4096, "Expected an app JSON file up to 4 KiB");
  const app = JSON.parse(decode(await readFile(file)));
  appValid(app);
  return app;
}

// These four IDs are also used by permanent 3D doors and local save imports.
// Other reviewed apps appear in the lesson shelf without a code change.
const doors = new Map([
  ["letter-isles", ["ekza-space/letter-isles", 59, 4]],
  ["counting-islands", ["ekza-space/counting-islands", 12, 5]],
  ["memory-islands", ["ekza-space/logic-islands", 999, 4]],
  ["pattern-islands", ["ekza-space/logic-islands", 999, 5]],
]);

function entryValid(entry) {
  const hasApp = Object.hasOwn(entry ?? {}, "app");
  fields(entry, "id listed manifest mode releaseId title" + (hasApp ? " app" : ""));
  if (hasApp) appValid(entry.app);
  metadata(entry);
  check(typeof entry.releaseId === "string" && hash.test(entry.releaseId), "Invalid release id");
  check(entry.mode === "frame" && entry.listed === true, "Only listed frame releases are allowed");
  const repo = source(entry.manifest);
  const door = doors.get(entry.id);
  if (door) {
    check(repo === door[0], "Reserved Kids source");
    if (hasApp) check(entry.app.units === door[1] && entry.app.steps === door[2], "Incompatible Kids course limits");
  }
  check(entry.id !== "nightshift" || !hasApp, "Nightshift cannot request Kids access");
  check(entry.id !== "nightshift" || repo === "ekza-space/nightshift", "Reserved Nightshift source");
}

export function format(data) {
  fields(data, "entries revokedReleaseIds version");
  const { entries, revokedReleaseIds: revoked } = data;
  check(data.version === 1 && Array.isArray(entries) && entries.length <= 1024 &&
    Array.isArray(revoked) && revoked.length <= 4096, "Invalid catalog");
  check(revoked.every(id => typeof id === "string" && hash.test(id)) &&
    new Set(revoked).size === revoked.length, "Invalid revocations");
  const ids = new Set();
  const pins = new Set(revoked);
  for (const entry of entries) {
    entryValid(entry);
    check(!ids.has(entry.id) && !pins.has(entry.releaseId), "Duplicate game or revoked release");
    ids.add(entry.id);
    pins.add(entry.releaseId);
  }
  const text = JSON.stringify(data, null, 2) + "\n";
  check(Buffer.byteLength(text) <= maxCatalog, "Catalog exceeds 256 KiB");
  return text;
}

export function parse(bytes) {
  check(bytes.length <= maxCatalog, "Catalog exceeds 256 KiB");
  const text = decode(bytes);
  const data = JSON.parse(text);
  // A single canonical representation makes duplicate keys and hidden changes fail.
  check(format(data) === text, "Use submit.mjs or two-space JSON with a final newline");
  return data;
}

export async function readCatalog(file = catalog) {
  const info = await stat(file);
  check(info.isFile() && info.size <= maxCatalog, "Expected a small catalog file");
  return parse(await readFile(file));
}

async function download(url, limit, fetcher) {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(30_000), redirect: "error", credentials: "omit", referrerPolicy: "no-referrer",
  });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Missing or oversized release file (HTTP " + response.status + ")");
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    check(length <= limit, "Release file exceeds size limit");
    chunks.push(chunk);
  }
  check(length > 0, "Empty release file");
  return Buffer.concat(chunks, length);
}

export async function inspect(manifest, expected, fetcher = fetch) {
  return (await verifyRelease(manifest, expected, fetcher)).entry;
}

export async function verifyRelease(manifest, expected, fetcher = fetch) {
  source(manifest);
  const bytes = await download(manifest, 32 * 1024, fetcher);
  const releaseId = digest(bytes);
  if (expected) check(expected.releaseId === releaseId, "Manifest digest mismatch");
  const { protocol, id, title, frame } = JSON.parse(decode(bytes));
  const entry = { id, title, releaseId, manifest, mode: "frame", listed: true };
  entryValid(entry);
  if (expected) check(expected.id === id && expected.title === title, "Catalog metadata mismatch");
  check(protocol === 1 && ["frame.html", "./frame.html"].includes(frame?.url) &&
    typeof frame.sha256 === "string" && hash.test(frame.sha256), "Invalid protocol or frame");
  const artifact = await download(new URL("frame.html", manifest).href, 16 * 1024 * 1024, fetcher);
  check(digest(artifact) === frame.sha256, "Frame digest mismatch");
  return { entry, bytes, artifact };
}

export function report(entry) {
  const { id, title, manifest, releaseId } = entry;
  console.log(id, JSON.stringify(title), releaseId);
  console.log("Source", manifest);
  if (entry.app) console.log("Learning app permissions and course limits", JSON.stringify(entry.app));
  console.log("Preview", "https://space.ekza.io/play.html?" + new URLSearchParams({ release: releaseId, manifest }));
  console.log("Portal after approval", "https://space.ekza.io/space/1#game/" + id);
}

export function checkAppReview(entries, releaseId) {
  const request = entries.find(entry => entry.app);
  if (request) {
    check(releaseId === request.releaseId,
      "Review Kids content, saved data and all permissions for this release. Repeat with --review-app " + request.releaseId);
  } else check(releaseId === undefined, "No app permissions requested for this submission");
}

// For public submissions the candidate must exactly reproduce one authorized
// upsert. Removals and revocations are separate maintainer actions.
export function propose(current, entry, update) {
  entryValid(entry);
  check(!doors.has(entry.id) || entry.app, "Permanent Kids doors require a reviewed learning app");
  const entries = current.entries.slice();
  const index = entries.findIndex(item => item.id === entry.id);
  if (index < 0) {
    check(!update, "Cannot update an unknown game");
    entries.push(entry);
  } else {
    check(update, "Existing id requires --update");
    check(source(entries[index].manifest) === source(entry.manifest), "Changing source repository is forbidden");
    check(entries[index].releaseId !== entry.releaseId, "Release is already current");
    entries[index] = entry;
  }
  const next = { ...current, entries };
  format(next);
  return next;
}

export function diff(current, next, moderation = false) {
  const previous = new Map(current.entries.map(entry => [entry.id, entry]));
  const changed = next.entries.filter(entry => previous.get(entry.id)?.releaseId !== entry.releaseId);
  if (!moderation) {
    check(changed.length === 1, "Submit exactly one game");
    const entry = changed[0];
    const expected = propose(current, entry, previous.has(entry.id));
    check(format(expected) === format(next), "Submission contains unrelated changes");
    return { changed, removed: [], revoked: [] };
  }
  const kept = new Set(next.entries.map(entry => entry.id));
  const removed = current.entries.filter(entry => !kept.has(entry.id));
  const revoked = next.revokedReleaseIds.slice(current.revokedReleaseIds.length);
  const expected = {
    ...current,
    entries: current.entries.filter(entry => kept.has(entry.id)),
    revokedReleaseIds: [...current.revokedReleaseIds, ...revoked],
  };
  check((removed.length || revoked.length) && format(expected) === format(next),
    "Moderation can only remove listings and append revocations");
  return { changed: [], removed, revoked };
}
