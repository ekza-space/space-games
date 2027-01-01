import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { localRepo } from "./local-repo.mjs";
import { mirror } from "./mirror.mjs";
import { format, inspect } from "./registry.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const commit = "1".repeat(40);
const folder = "published/releases/demo/";
const prefix = "example/stars/" + commit + "/" + folder;
const manifest = "https://raw.githubusercontent.com/" + prefix + "manifest.json";
const frame = Buffer.from("<script>throw new Error('inert')</script>★\r\n");
const bytes = Buffer.from(JSON.stringify({
  protocol: 1, title: "Stars", id: "stars", frame: { url: "./frame.html", sha256: hash(frame) },
}) + "\n");
const entry = { id: "stars", title: "Stars", releaseId: hash(bytes), manifest, mode: "frame", listed: true };
const other = { ...entry, id: "moon", manifest: manifest.replace("/stars/", "/moon/"), releaseId: hash("other") };
const catalog = { version: 1, entries: [entry, other], revokedReleaseIds: [hash("blocked")] };
const catalogPath = "ekza-space/space-games/main/catalog.json";

function fixture({ origin = "https://github.com/example/stars.git", kind = "commit", mode = "100644",
  html = frame, doc = bytes } = {}) {
  const reads = [];
  const local = localRepo(".", (cwd, args, max) => {
    switch (args[0]) {
      case "rev-parse": return cwd;
      case "config": return origin;
      case "cat-file": assert.deepEqual(args, ["cat-file", "-t", commit]); return kind;
      case "ls-tree": return mode + " blob " + "b".repeat(40);
      case "show": {
        const name = args[3];
        const file = name.slice((commit + ":" + folder).length);
        assert.ok(["manifest.json", "frame.html"].includes(file));
        assert.deepEqual(args, ["show", "--no-ext-diff", "--no-textconv", commit + ":" + folder + file]);
        assert.equal(max, file === "manifest.json" ? 32768 : 16777216);
        reads.push(file);
        return file === "manifest.json" ? doc : html;
      }
      default: assert.fail("Unexpected Git command");
    }
  });
  return { local, reads };
}

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), "space-games-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("offline review checks pinned regular blobs from the specified clone only", async () => {
  for (const origin of ["https://github.com/example/stars.git", "git@github.com:example/stars.git"]) {
    const { local, reads } = fixture({ origin });
    assert.deepEqual(await inspect(manifest, entry, local.fetch), entry);
    assert.deepEqual(reads, ["manifest.json", "frame.html"]);
  }
  assert.throws(() => fixture({ origin: "https://example.org/example/stars.git" }), /GitHub origin/);
  const { local, reads } = fixture();
  await assert.rejects(inspect(other.manifest, undefined, local.fetch), /origin differ/);
  await assert.rejects(inspect(manifest.replace(commit, "main"), undefined, local.fetch), /full commit/);
  await assert.rejects(local.fetch(manifest.replace("manifest.json", "scene.mjs")), /manifest/);
  assert.deepEqual(reads, []);
  await assert.rejects(inspect(manifest, entry, fixture({ mode: "120000" }).local.fetch), /regular/);
  await assert.rejects(inspect(manifest, entry, fixture({ kind: "tree" }).local.fetch), /commit/);
  await assert.rejects(inspect(manifest, entry, fixture({ doc: bytes + " " }).local.fetch), /Manifest digest/);
  await assert.rejects(inspect(manifest, entry, fixture({ html: frame + " " }).local.fetch), /Frame digest/);
});

test("mirror preserves pins, exact bytes and revocations but excludes other origins and executable HTML", async t => {
  const out = await scratch(t);
  const file = name => join(out, prefix, name);
  const { local, reads } = fixture();
  assert.equal(await mirror(catalog, local, out), 1);
  assert.deepEqual(reads, ["manifest.json", "frame.html"]);
  assert.equal(await readFile(join(out, catalogPath), "utf8"), format({ ...catalog, entries: [entry] }));
  assert.deepEqual(await readFile(file("manifest.json")), bytes);
  assert.equal(await readFile(file("frame.html.b64"), "utf8"), frame.toString("base64"));
  await assert.rejects(access(file("frame.html")), /ENOENT/);
  const withdrawn = { ...catalog, entries: [other], revokedReleaseIds: [...catalog.revokedReleaseIds, entry.releaseId] };
  assert.equal(await mirror(withdrawn, local, out), 0);
  assert.equal(await readFile(join(out, catalogPath), "utf8"), format({ ...withdrawn, entries: [] }));
});

test("failed mirror does not replace the previous catalog or follow directory links", async t => {
  const out = await scratch(t);
  const previous = join(out, catalogPath);
  await mkdir(join(out, "ekza-space/space-games/main"), { recursive: true });
  await writeFile(previous, "previous");
  await assert.rejects(mirror(catalog, fixture({ html: "tampered" }).local, out), /Frame digest/);
  assert.equal(await readFile(previous, "utf8"), "previous");
  await symlink(out, join(out, "example"), "dir");
  await assert.rejects(mirror(catalog, fixture().local, out), /EEXIST/);
  assert.equal(await readFile(previous, "utf8"), "previous");
});

test("multi-repo mirrors preserve listing order, ignore duplicate origins and publish only after every check", async t => {
  const out = await scratch(t);
  const { local, reads } = fixture();
  const doc = Buffer.from(JSON.stringify({ ...JSON.parse(bytes), id: "moon" }));
  const moon = { ...other, releaseId: hash(doc) };
  const makeMoon = html => fixture({ origin: "git@github.com:example/moon.git", doc, html }).local;
  const data = { ...catalog, entries: [entry, moon] };
  await assert.rejects(mirror(data, [local, makeMoon("modified")], out), /Frame digest/);
  await assert.rejects(access(join(out, catalogPath)), /ENOENT/);
  reads.length = 0;
  assert.equal(await mirror(data, [makeMoon(frame), local, fixture({ html: "unused" }).local], out), 2);
  assert.deepEqual(reads, ["manifest.json", "frame.html"]);
  assert.equal(await readFile(join(out, catalogPath), "utf8"), format(data));
  assert.deepEqual(await readFile(join(out, new URL(moon.manifest).pathname)), doc);
});
