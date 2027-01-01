import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { diff, format, inspect, parse, propose } from "./registry.mjs";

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
