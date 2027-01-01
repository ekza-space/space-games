import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { source } from "./registry.mjs";

function readGit(cwd, args, maxBuffer = 4096) {
  return execFileSync("git", ["--no-pager", "--no-replace-objects", "--literal-pathspecs", ...args], {
    cwd, maxBuffer, timeout: 30_000, stdio: ["ignore", "pipe", "pipe"],
    // No implicit partial-clone downloads, interactive prompts or index updates.
    env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1",
      GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" },
  });
}

// Work only with an operator-provided clone. Read committed blobs, never a
// checkout, a branch, a URL derived from the manifest body or executable JS.
export function localRepo(path, git = readGit) {
  if (!path) throw new Error("Provide the root of a local Git clone");
  const cwd = realpathSync(path);
  const text = (...args) => git(cwd, args).toString().trimEnd();
  if (text("rev-parse", "--show-toplevel") !== cwd) throw new Error("Expected the root of a local Git clone");
  const origin = text("config", "--local", "--no-includes", "--get-all", "remote.origin.url");
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-zA-Z0-9-]{1,39}\/[a-zA-Z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(origin);
  if (!match) throw new Error("Expected a single GitHub origin");
  const repo = match[1];
  async function fetch(url) {
    const frame = url.endsWith("/frame.html");
    const manifest = frame ? url.slice(0, -"frame.html".length) + "manifest.json" : url;
    if (source(manifest) !== repo) throw new Error("Pinned URL and local origin differ");
    const [sha, ...parts] = new URL(url).pathname.split("/").slice(3);
    const file = parts.join("/");
    if (text("cat-file", "-t", sha) !== "commit") throw new Error("Expected the exact pinned commit");
    const tree = text("ls-tree", sha, "--", file);
    if (!/^100(?:644|755) blob /.test(tree)) throw new Error("Expected a regular release file");
    const bytes = git(cwd, ["show", "--no-ext-diff", "--no-textconv", sha + ":" + file], frame ? 16 * 1024 * 1024 : 32 * 1024);
    return new Response(bytes);
  }
  return { repo, fetch };
}
