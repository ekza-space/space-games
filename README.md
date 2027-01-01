# Ekza Space games

[Play in Space](https://space.ekza.io/space/1#games) · [Game SDK](https://github.com/ekza-space/space-game-sdk) · [Nightshift source](https://github.com/ekza-space/nightshift) · [Submit a pull request](https://github.com/ekza-space/space-games/compare)

This is the public game catalog for Ekza Space. Submit a build through [Ekza Hub](https://hub.ekza.io/developers) or open a catalog pull request. Each approved listing points to an exact build in the author's public GitHub repository. Space reads [catalog.json](catalog.json) from `main` and runs the game in an isolated iframe. The listing appears in **Map → Games** on the next catalog refresh, without a Space rebuild.

## Submit a game

**[Build and submit your first game](docs/first-game.md)** walks through the Starlight sample, a new listing, verification, updates and troubleshooting. [Play the first approved game](https://space.ekza.io/space/1#nightshift) or [inspect its release](https://github.com/ekza-space/nightshift/tree/v1.0.0).

### Submit through Ekza Hub

1. Sign in to [Game submissions](https://hub.ekza.io/developers) and select **New submission**. Download `ekza-hub.json`. This public file identifies your Hub account. Commit it at the root of your game repository **before copying the release SHA**. Keep it on the default branch and in the release commit.
2. Push the SDK build and source. Paste a GitHub permalink to `manifest.json` pinned to that full 40-character commit SHA. Describe the game and controls. For a [learning app](#learning-apps-pilot), select **Also submit to Ekza Kids** and enter its lesson and step counts.
3. Track the review under **My submissions**. You can withdraw a pending build. If the reviewer requests changes, read the feedback, push your fixes and select **Submit a new build**. Use the same Hub account, repository, game ID and approved course settings for updates.
4. After publication, follow **Play in Space**. Hub records the public catalog commit. A submission alone never puts a game in front of players.

### Submit through GitHub

Use this route for listings already maintained through Git. It also works for a first release. Choose one route per build. Pull requests do not require `ekza-hub.json`.

Use Node.js 24 and Git. The registry scripts only use Node built-ins.

1. In your own repository, follow the [Game SDK guide](https://github.com/ekza-space/space-game-sdk). Build a game that implements the Space message protocol. The SDK's `pack` command packages an existing HTML game. Its `build` command also supports React Three Fiber games.

   ```sh
   npx ekza-game pack --html build/index.html --id moon-garden --title "Moon Garden" --out published
   ```

2. Commit and push the release directory to your public GitHub repository. Include the source, reproduction instructions and applicable credits or licences there. Copy the full commit SHA with `git rev-parse HEAD`. You will need the raw URL of `published/releases/<releaseId>/manifest.json` at that commit. Keep the release reachable after publishing updates.

3. Fork this catalog, clone your fork and create a branch. Replace the placeholders below with the real repository, commit and release digest.

   ```sh
   git switch -c submit-moon-garden
   node submit.mjs --manifest 'https://raw.githubusercontent.com/OWNER/REPO/COMMIT/published/releases/RELEASE/manifest.json'
   git diff -- catalog.json
   ```

   The script checks the manifest and frame, prints a preview URL and prepares only `catalog.json`. Open the preview in a fresh browser profile, check startup and controls, then exit. Run the same command with `--update` when replacing your game's current release. Keep its ID and source repository.

4. Commit the catalog, push your branch to your fork and [open a pull request](https://github.com/ekza-space/space-games/compare). Include the preview, controls, source, licences and changes for the reviewer. An open pull request does not put a game into Space.

   ```sh
   git add catalog.json
   git commit -m "List Moon Garden"
   git push -u origin submit-moon-garden
   ```

## Learning apps (pilot)

All reviewed learning apps can appear in My lessons. Four IDs also have dedicated 3D doors. Keep these sources and course limits stable across updates. A replacement needs the same permissions and a new release review.

| Game ID | Source | Units | Steps |
| --- | --- | ---: | ---: |
| `letter-isles` | [Letter Isles](https://github.com/ekza-space/letter-isles) | 59 | 4 |
| `counting-islands` | [Counting Islands](https://github.com/ekza-space/counting-islands) | 12 | 5 |
| `memory-islands` | [Logic Islands](https://github.com/ekza-space/logic-islands) | 999 | 4 |
| `pattern-islands` | [Logic Islands](https://github.com/ekza-space/logic-islands) | 999 | 5 |

For the two replayable games, 999 is the cap on displayed victories. They have separate IDs, checkpoints and practice history even though they share a repository.

Hub creates the following permission request from the two counts in the form. For a GitHub pull request, put it in `app.json` in your game repository. Use the [SDK frame bridge](https://github.com/ekza-space/space-game-sdk#learning-apps-pilot) to send a small progress summary with your save and a practice record after each completed lesson.

```json
{
  "schemaVersion": 1,
  "placements": ["kids"],
  "permissions": ["save.self", "progress.self", "practice.append"],
  "units": 12,
  "steps": 5
}
```

Set `units` to the number of lessons (1–1,000) and `steps` to the number of questions per lesson (1–100). The pilot supports exactly the placement and permissions above, in the order shown. Keep the file within 4 KiB. No additional keys are accepted.

| Permission | Purpose |
| --- | --- |
| `save.self` | Resume the current player's snapshot for this app |
| `progress.self` | Display completed units and a short localized hint in Space |
| `practice.append` | Record a finished attempt with its UUID, lesson slug and correct answer count |

For a pull request, submit from your catalog fork with the pinned manifest URL and local request file.

```sh
node submit.mjs --manifest "$MANIFEST" --app ../my-game/app.json
```

The script copies the validated request into the proposed catalog entry. For each new build use `--update --app ../my-game/app.json`. Omitting `--app` drops the placement and permissions on update. Changing an approved entry's permissions in place is forbidden. Document the data stored, how an earlier save is handled and the supported languages in the review notes or pull request. Never include personal data in a hint or a lesson ID. Keep the app playable with local saves only. Guest sessions and standalone previews cannot rely on cloud storage.

## Review and publish

Treat submitted code and game content as untrusted. Apply the checklist below to both routes.

**Hub admins** open **Review queue → Review build** in [Ekza Hub](https://hub.ekza.io/developers). Check **Source** and **Test build** for the exact release. Choose **Request changes** to send feedback, or confirm the checks and select **Approve & publish**. Kids content and permissions require an extra confirmation. Hub revalidates the release and writes the listing to `main` through the configured catalog publisher. Check **Review history** for the catalog commit. If publication fails, resolve the error and retry from the queue.

**GitHub maintainers** review pull requests from a trusted checkout. Run the checks from a clean, trusted clone of **this registry**, using the current `main` as the baseline. Fetch the pull request as data. Leave its code unchecked out.

```sh
git switch main
git pull --ff-only origin main
git fetch --no-tags origin refs/pull/42/head
head=$(git rev-parse FETCH_HEAD)
echo "$head"
node review.mjs --head "$head"
```

Replace `42` with the pull request number. The review script checks that only a regular `catalog.json` file changed, compares the proposed listing with the current catalog and verifies the release bytes. For a local draft, `node review.mjs --candidate path/to/draft.json` checks the JSON change alone. `node review.mjs` audits all currently listed releases. `node --test` runs offline tests.

- Match the author and repository to the game. Check for impersonation, misleading titles and ID reuse, including prior delistings. Check the history and asset licences.
- Inspect source and reproduce the release in an isolated environment. Compare the digest. A matching checksum identifies bytes and says nothing about content or behaviour.
- Open the build preview in a clean browser profile. Test desktop and touch controls, pause, exit, saves, and behaviour without optional host features. Check content, privacy, performance and console errors.
- For a Kids request, check age suitability, links, tracking, data minimization, save compatibility and the claimed course limits. Confirm that each requested permission is necessary. For updates, compare the old and new permissions and check that the publisher still owns the repository.
- For a pull request, request changes or approve the exact head SHA. If either the pull request or `main` changes, rerun review. A maintainer merges the approved catalog change on GitHub. Verify the printed portal link after the catalog cache refreshes.

For a new or updated learning app in a pull request, the check prints the scope and stops for explicit review. After reviewing the exact release, repeat the check using its 64-character manifest digest for `RELEASE_ID`. A full catalog audit without a candidate still works without this flag.

```sh
node review.mjs --head "$head" --review-app "$RELEASE_ID"
```

Restrict Hub admin access and GitHub write permissions. The local review scripts never merge or grant permissions. If branch rules require a pull request for every change, use the GitHub route. Hub publication requires permission to commit directly to `main`.

## Stage a release offline

Use a trusted local clone with a GitHub `origin` and an already committed game build. Pass the same pinned raw GitHub URL as in a public submission. Offline verification reads the two regular files from that exact commit, ignoring uncommitted changes. It never falls back to the network. The local origin setting cannot prove that the commit is public. Repeat the online checks before merging a public listing.

```sh
node submit.mjs --manifest "$MANIFEST" --local-repo ../nightshift
node review.mjs --local-repo ../nightshift
node mirror.mjs --repo ../nightshift --out ../space/dist/games/mirror
```

For a multi-repository catalog, use `review.mjs --candidate FILE` from the trusted baseline with `--local-repo` to check just the new submission. Verify and approve changes before mirroring. The mirror only includes listed releases from the specified GitHub origins. Repeat `--repo PATH` for additional games. If two clones share an origin, the first one supplies the files. It checks both digests, preserves revocations, stores HTML as `frame.html.b64` and publishes `ekza-space/space-games/main/catalog.json` last. Use a dedicated output directory. Delisting updates the index but leaves old files on disk.

## Withdraw or roll back

Withdraw pending Hub submissions in **My submissions**. For a published game, use a separate maintainer pull request. To delist a game, remove its entry. To revoke a build, also append its full `releaseId` to `revokedReleaseIds`. A historical build may be revoked after a replacement has already shipped. Preserve existing revocations. Inspect and verify this change with `node review.mjs --head "$head" --moderate`.

To roll back to a known good, unrevoked build, submit the older pinned manifest with `--update` and review it normally. If the current build may harm players, revoke it first and then submit the good build as a fresh listing. A catalog action only affects clients that consult this registry on a subsequent load. It cannot remove published files, stop an active game or recall copies elsewhere. This catalog covers the community shelf, its game links and the Nightshift portal. Standalone previews and manually placed room experiences have a [separate loading policy](https://github.com/ekza-space/space/blob/main/docs/experiences.md).

## Release contract

- Catalog version 1 allows one listed `frame` entry per ID. The ID is 1–48 lowercase ASCII letters, digits or hyphens, beginning with a letter or digit. Titles are trimmed and limited to 80 UTF-16 code units. The `nightshift` ID is reserved for `ekza-space/nightshift`.
- Use `https://raw.githubusercontent.com/OWNER/REPO/FULL_COMMIT_SHA/.../manifest.json` up to 512 characters. Use a lowercase 40-character commit SHA, plain directory names without leading dots, and no query, fragment, credentials or redirects.
- The release ID is the lowercase SHA-256 of the exact protocol 1 manifest bytes, including whitespace. The manifest names `frame.html` or `./frame.html` in the same directory and pins its SHA-256. The registry accepts a 32 KiB manifest and a 16 MiB frame at most. Keep assets, styles and code inside the frame.
- The catalog grants no native script execution or access to account credentials. Host capabilities are controlled by Space separately. The review tools do not run game code or use GitHub credentials when downloading release files.

## Licence

The registry code and documentation use the [MIT licence](LICENSE). Each game and its assets retain their own licences.
