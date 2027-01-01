import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkAppReview, diff, format, inspect, parse, propose, readApp } from "./registry.mjs";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const empty = { version: 1, entries: [], revokedReleaseIds: [] };
const base = "https://raw.githubusercontent.com/owner/game/" + "a".repeat(40) + "/published/";
const manifest = base + "manifest.json";
const frame = "<html>Art</html>";
const doc = { protocol: 1, id: "sky-1", title: "Sky", frame: { url: "./frame.html", sha256: sha(frame) } };
const bytes = JSON.stringify(doc) + "\n";
const entry = { id: doc.id, title: doc.title, releaseId: sha(bytes), manifest, mode: "frame", listed: true };
const added = propose(empty, entry);
const update = { ...entry, releaseId: sha("new release"), manifest: manifest.replace("a".repeat(40), "b".repeat(40)) };
const app = {
  schemaVersion: 1, placements: ["kids"], permissions: ["save.self", "progress.self", "practice.append"],
  units: 12, steps: 5,
};

function serve(body = bytes, html = frame) {
  return async (url, opts) => {
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    assert.ok(opts.signal instanceof AbortSignal);
    assert.ok([manifest, base + "frame.html"].includes(url));
    return new Response(url === manifest ? body : html);
  };
}

test("frame-only and dual SDK manifests use the digest of the original bytes", async () => {
  assert.deepEqual(await inspect(manifest, undefined, serve()), entry);
  assert.deepEqual(await inspect(manifest, entry, serve()), entry);
  const old = JSON.stringify({ ...doc, scene: {}, frame: { ...doc.frame, url: "frame.html" } });
  assert.equal((await inspect(manifest, undefined, serve(old))).mode, "frame");
});

test("incompatible metadata and any changed bytes fail verification", async () => {
  await assert.rejects(inspect(manifest, entry, serve(bytes.trim())), /Manifest digest/);
  await assert.rejects(inspect(manifest, entry, serve(bytes, frame + " ")), /Frame digest/);
  await assert.rejects(inspect(manifest, { ...entry, title: "Different" }, serve()), /metadata/);
  await assert.rejects(inspect(manifest, undefined, serve(JSON.stringify({ ...doc, protocol: 2 }))), /protocol/);
  await assert.rejects(inspect(manifest, undefined, serve(JSON.stringify({ ...doc, frame: undefined }))), /frame/);
});

test("allow only pinned raw GitHub manifests and the neighboring HTML file", async () => {
  let requests = 0;
  for (const bad of [
    manifest.replace("a".repeat(40), "main"), manifest.replace("/published/", "/../"),
    manifest.replace("/published/", "/.private/"),
    manifest.replace("https:", "http:"), manifest.replace("githubusercontent.com", "example.com"),
    manifest + "#x", manifest + "?extra=true", base + "%2f/manifest.json",
    manifest.replace("raw.", "example@raw."), base + " ".repeat(512) + "manifest.json",
  ]) await assert.rejects(inspect(bad, undefined, () => { requests++; }), /manifest/);
  assert.equal(requests, 0);
  for (const url of ["https://example.com/frame.html", "../frame.html", "frame.html?x=1"]) {
    const body = JSON.stringify({ ...doc, frame: { ...doc.frame, url } });
    await assert.rejects(inspect(manifest, undefined, serve(body)), /frame/);
  }
  await assert.rejects(inspect(manifest, undefined, async () => new Response(null, { status: 302 })), /302/);
});

test("cap declared and streamed release sizes", async () => {
  const big = () => new Response("short", { headers: { "content-length": 32769 } });
  await assert.rejects(inspect(manifest, undefined, big), /oversized/);
  await assert.rejects(inspect(manifest, undefined, serve(" ".repeat(32769))), /limit/);
  await assert.rejects(inspect(manifest, undefined, serve(bytes, new Uint8Array(16 * 1024 * 1024 + 1))), /limit/);
});

test("accept one new or explicitly updated listing and keep the original publisher", () => {
  assert.deepEqual(diff(empty, added).changed, [entry]);
  assert.throws(() => propose(added, update), /--update/);
  assert.throws(() => propose(empty, update, true), /unknown/);
  assert.throws(() => propose(added, entry, true), /already/);
  assert.deepEqual(diff(added, propose(added, update, true)).changed, [update]);
  const impostor = { ...update, manifest: manifest.replace("/owner/", "/other/") };
  assert.throws(() => diff(added, { ...empty, entries: [impostor] }), /repository/);
  for (const repo of ["owner/game", "EKZA-SPACE/Nightshift"]) {
    assert.throws(() => propose(empty, { ...entry, id: "nightshift", manifest: manifest.replace("owner/game", repo) }), /Reserved/);
  }
  assert.doesNotThrow(() => propose(empty, {
    ...entry, id: "nightshift", manifest: manifest.replace("owner/game", "ekza-space/nightshift"),
  }));
});

test("a game submission cannot delist, revoke, edit another entry or add fields", () => {
  const other = { ...entry, id: "another", releaseId: sha("another") };
  const pair = propose(added, other);
  assert.throws(() => diff(empty, pair), /exactly one/);
  assert.throws(() => diff(added, empty), /exactly one/);
  assert.throws(() => diff(added, { ...pair, revokedReleaseIds: [sha("x")] }), /unrelated/);
  assert.throws(() => diff(added, { ...pair, entries: [{ ...entry, title: "Spoof" }, other] }), /unrelated/);
  assert.throws(() => format({ ...empty, extra: true }), /fields/);
  assert.throws(() => format({ ...empty, entries: [entry, entry] }), /Duplicate/);
  for (const field of [
    { mode: "scene" }, { id: "bad/id" }, { listed: false }, { title: " " },
    { title: "unsafe\u202e" }, { title: "x".repeat(81) }, { grant: "host" },
  ]) assert.throws(() => propose(empty, { ...entry, ...field }));
});

test("moderators may delist and append revocations but cannot silently un-revoke", () => {
  const revoked = { ...empty, revokedReleaseIds: [entry.releaseId] };
  assert.deepEqual(diff(added, revoked, true), { changed: [], removed: [entry], revoked: [entry.releaseId] });
  assert.throws(() => diff(revoked, empty, true), /Moderation/);
  assert.throws(() => diff(added, propose(added, update, true), true), /Moderation/);
  assert.throws(() => propose(revoked, entry), /revoked/);
  assert.throws(() => format({ ...added, revokedReleaseIds: [entry.releaseId] }), /revoked/);
});

test("round-trip the catalog and reject duplicate keys, invalid UTF-8 and oversized input", () => {
  const text = format(added);
  assert.deepEqual(parse(Buffer.from(text)), added);
  assert.throws(() => parse(Buffer.from(text.replace("{", '{\n  "version": 1,'))), /two-space/);
  assert.throws(() => parse(Buffer.from([0xff])));
  assert.throws(() => parse(Buffer.alloc(256 * 1024 + 1)), /exceeds/);
});

test("learning app grants need fresh review for each release, including a routine update", () => {
  const first = propose(empty, { ...entry, app });
  assert.deepEqual(parse(Buffer.from(format(first))), first);
  const next = propose(first, { ...update, app }, true);
  for (const [before, after, id] of [[empty, first, entry.releaseId], [first, next, update.releaseId]]) {
    const { changed } = diff(before, after);
    assert.throws(() => checkAppReview(changed), /--review-app/);
    assert.throws(() => checkAppReview(changed, sha("unrelated release")), /--review-app/);
    assert.doesNotThrow(() => checkAppReview(changed, id));
  }
  assert.throws(() => checkAppReview(diff(first, next).changed, entry.releaseId), /--review-app/);
  assert.throws(() => diff(added, first), /exactly one/);
  assert.throws(() => diff(added, first, true), /Moderation/);
  const noGrants = diff(first, propose(first, update, true)).changed;
  assert.deepEqual(noGrants, [update]);
  assert.doesNotThrow(() => checkAppReview(noGrants));
  assert.throws(() => checkAppReview(noGrants, update.releaseId), /No app/);
});

test("grant schema rejects unknown powers, extra fields and invalid limits", () => {
  for (const bad of [null, [], 0, false, "kids", {},
    ...[
      { schemaVersion: 2 }, { futureAccess: true }, { placements: ["kids", "other"] },
      { placements: [] }, { placements: "kids" }, { permissions: ["save.self"] },
      { permissions: [...app.permissions, "profile.read"] }, { permissions: ["save.self", "save.self", "progress.self"] },
      { units: 0 }, { units: 1001 }, { units: 1.5 }, { steps: -1 }, { steps: 101 }, { steps: "5" },
    ].map(fields => ({ ...app, ...fields })),
  ]) assert.throws(() => propose(empty, { ...entry, app: bad }));
  for (const [units, steps] of [[1, 1], [1000, 100]]) {
    assert.doesNotThrow(() => propose(empty, { ...entry, app: { ...app, units, steps } }));
  }
});

test("only the explicit local request file can supply grants", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ekza-request-"));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, "app.json");
  await writeFile(path, JSON.stringify(app));
  assert.deepEqual(await readApp(path), app);
  await writeFile(path, JSON.stringify({ ...app, unrestricted: true }));
  await assert.rejects(readApp(path), /fields/);
  await writeFile(path, " ".repeat(4097));
  await assert.rejects(readApp(path), /4 KiB/);
  const submitted = await inspect(manifest, undefined, serve(JSON.stringify({ ...doc, app })));
  assert.equal(submitted.app, undefined);
});

test("permanent Kids doors require the right publisher, grants and compatible limits", () => {
  for (const [id, source, units, steps] of [
    ["letter-isles", "letter-isles", 59, 4],
    ["counting-islands", "counting-islands", 12, 5],
    ["memory-islands", "logic-islands", 999, 4],
    ["pattern-islands", "logic-islands", 999, 5],
  ]) {
    const grant = { ...app, units, steps };
    const game = { ...entry, id, manifest: manifest.replace("owner/game", "ekza-space/" + source) };
    assert.doesNotThrow(() => propose(empty, { ...game, app: grant }));
    assert.throws(() => propose(empty, { ...game, manifest, app: grant }), /Reserved Kids/);
    assert.throws(() => propose(empty, game), /reviewed learning app/);
    for (const change of [{ steps: 2 }, { units: 10 }]) {
      assert.throws(() => propose(empty, { ...game, app: { ...grant, ...change } }), /limits/);
    }
  }
  const arena = { ...entry, id: "nightshift", manifest: manifest.replace("owner/game", "ekza-space/nightshift") };
  assert.throws(() => propose(empty, { ...arena, app }), /Nightshift/);
});
