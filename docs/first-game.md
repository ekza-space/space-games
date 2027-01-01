# Ship a game to Ekza Space

[Play Nightshift](https://space.ekza.io/space/1#nightshift) · [See the approved catalog](../catalog.json) · [Read the SDK API](https://github.com/ekza-space/space-game-sdk#first-html-game)

Submit through [Ekza Hub](https://hub.ekza.io/developers) or a GitHub pull request. You own the game repository. This repository owns the listing. The Space client reads the listing when a player opens **Map → Games**. You can ship a standard game without changing the client or running a server.

## 1. Try the HTML starter

Use Node.js 24, npm and Git. Run these commands in a new directory. The SDK comes from a tagged GitHub archive. You do not need an npm publishing account.

```sh
npm init -y
npm install --save-dev https://raw.githubusercontent.com/ekza-space/space-game-sdk/v0.3.0/published/sdk/ekza-space-game-sdk-0.3.0.tgz
npx ekza-game init --html
npx ekza-game pack --html game.html --id starlight --title "Starlight" --out published
```

Open `game.html`, catch a star and check that the score changes. Inspect the generated `published/releases/<releaseId>/manifest.json`. Its sibling `frame.html` is the game Space will run.

Build your own game before submitting. Edit the title, content and `id` in the starter. Pick a unique lowercase ID such as `moon-garden`. Keep that ID stable across updates. For a different renderer, use the [frame API](https://github.com/ekza-space/space-game-sdk#first-html-game) or the [React Three Fiber example](https://github.com/ekza-space/space-game-sdk#build-your-own-game).

- Inline scripts, styles, assets and required credits in the HTML. The frame limit is 16 MiB. Space blocks external requests inside the game.
- Leave the upper-left 52 CSS pixels plus the safe area clear for Space controls. Test keyboard, touch, pause and exit.
- Use `connectGame` for language, exit and save data. Save up to 64 KiB of JSON. A standard release has a separate local save. Expect missing data on other devices and in private browsing. See [learning apps](../README.md#learning-apps-pilot) for the optional Kids submission and progress API.
- Custom servers, new 3D gates and extra permissions need a separate integration. A listing alone grants none of them.

## 2. Pin your build

The example uses a new Git repository. Create an empty, public repository on GitHub and replace `OWNER` and `REPO` below. Include your sources, reproduction steps and licences. Only commit files you intend to publish.

For Hub, **before committing the release**, sign in to [Game submissions](https://hub.ekza.io/developers) and choose **New submission → Download**. Save `ekza-hub.json` in your repository root. It contains your public publisher ID. Hub checks this file in the release commit and on the default branch. The example pushes the same commit to both. Skip the file for a pull request.

```sh
OWNER=your-github-name
REPO=moon-garden
MANIFEST=$(npx ekza-game pack --html game.html --id moon-garden --title "Moon Garden" --out published)
RELEASE=$(basename "$(dirname "$MANIFEST")")
git init -b main
printf 'node_modules/\n' >> .gitignore
printf 'published/releases/** -text\n' >> .gitattributes
if [ -f ekza-hub.json ]; then git add ekza-hub.json; fi
git add .gitignore .gitattributes game.html package.json package-lock.json "published/releases/$RELEASE"
git diff --cached --stat
git commit -m "Publish Moon Garden"
git remote add origin "https://github.com/$OWNER/$REPO.git"
git push -u origin main
SHA=$(git rev-parse HEAD)
URL="https://raw.githubusercontent.com/$OWNER/$REPO/$SHA/published/releases/$RELEASE/manifest.json"
echo "$URL"
```

The Git commit identifies the source revision. The release ID is the digest of the manifest. The manifest contains the digest of the HTML. Preserve the bytes of both files, including line endings. A branch name or a tag in the manifest URL will be rejected.

## 3. Submit one listing

### Ekza Hub

1. Paste the printed URL into **GitHub link to manifest.json** in [New submission](https://hub.ekza.io/developers). A GitHub permalink copied by opening the file and pressing **Y** works too.
2. Describe the goal, keyboard and touch controls and what the reviewer should test in 10–1,200 characters. Keep credentials and personal details out of the notes.
3. For an educational game, select **Also submit to Ekza Kids**. Enter the number of lessons (1–1,000) and questions per lesson (1–100) matching your SDK integration. See the [learning permissions](../README.md#learning-apps-pilot). Hub creates the request from these fields.
4. Send the build for review. Find it under **My submissions** and open **Test build** to play the pinned release. Continue to step 4 below.

### GitHub pull request

Use this route if your game is already maintained through Git or you prefer to propose a catalog change directly. Submit each release through just one route.

[Fork the catalog](https://github.com/ekza-space/space-games/fork). In the same shell, with your fork under `$OWNER`, run

```sh
cd ..
git clone "https://github.com/$OWNER/space-games.git"
cd space-games
git switch -c submit-moon-garden
node submit.mjs --manifest "$URL"
git diff -- catalog.json
```

For a Kids request, add `--app ../moon-garden/app.json` to the submit command, using the path to your [permission request](../README.md#learning-apps-pilot). Open the printed preview in a fresh browser profile. Test playing, saving and returning. You can verify your build before opening a PR. The preview does not grant access to the Nightshift arena.

```sh
git add catalog.json
git commit -m "List Moon Garden"
git push -u origin submit-moon-garden
```

[Open a pull request](https://github.com/ekza-space/space-games/compare) into `ekza-space/space-games:main`. Include the source commit, release ID, preview URL, instructions, controls, licences and data handling. Only change `catalog.json`.

## 4. Review and launch

The reviewer follows the [review checklist](../README.md#review-and-publish) for the exact release, including a playtest, source and licence checks. In Hub, **Approve & publish** writes the verified listing to the catalog. For a pull request, a maintainer merges the approved change. A pending review is visible only to the author and admins in Hub. The game repository itself is public.

Once published, open **Map → Games** or visit `https://space.ekza.io/space/1#game/moon-garden` with your ID. The visible shelf refreshes every 90 seconds and on focus. GitHub caches can delay propagation. Space checks the catalog and both digests again at launch. Open **⋯** to confirm the repository and release.

## 5. Update or withdraw

For a new version, keep the same ID and source repository, produce a new release directory, commit and push. Preserve the previous release files. Every replacement needs another review.

- **Hub** — Open **My submissions** under the same account. Select **Withdraw** to cancel a pending submission. If a reviewer asked for changes, read the feedback and fix the game. Choose **Submit a new build** on the returned or published submission, then paste the new pinned manifest URL. Keep `ekza-hub.json` and the approved Kids settings unchanged.
- **GitHub** — Start from the latest catalog on a fresh branch and run `node submit.mjs --manifest "$URL" --update` with the new URL. Include `--app` again for Kids.

If players see a stale listing, inspect [the served catalog](https://raw.githubusercontent.com/ekza-space/space-games/main/catalog.json), then open the pinned manifest and frame URLs without logging in. A missing file, redirect, digest mismatch or revoked release prevents launch. Follow [withdrawal and rollback](../README.md#withdraw-or-roll-back) to take a listing out of rotation.

## Reference release

Compare [the Nightshift source revision](https://github.com/ekza-space/nightshift/tree/70d3eb1dae342f2c7567a57423a1b3663b0fc1bb) with [its manifest](https://raw.githubusercontent.com/ekza-space/nightshift/70d3eb1dae342f2c7567a57423a1b3663b0fc1bb/published/releases/a2e07f1166b79513c9073c99e68c24a7e1b0c3d9b858b5aff93a0b57878ed94a/manifest.json) and the [catalog entry](../catalog.json). Run `npm ci` and `npm run release` in the game repository to reproduce the standalone build. The standard frame supports solo play. Space grants the official Nightshift release a separate arena channel for 2v2.
