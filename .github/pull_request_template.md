## Game and release

- Game ID and title
- Source repository at the full commit SHA
- Release digest and preview URL printed by `node submit.mjs`
- Build instructions and permissions for code, artwork and audio
- Controls, languages, saved data and content notes
- Changes since the previous release, if any
- For Ekza Kids, explain the requested permissions, lesson limits and save compatibility

## Author checks

- [ ] This PR changes only one listing in `catalog.json`.
- [ ] The public manifest and frame are pinned to a commit and the preview loads.
- [ ] I tested startup, play and exit on desktop and a touch screen.

## Reviewer checks

- [ ] I verified the exact PR head using trusted registry tooling and reviewed the source and licences.
- [ ] I checked the preview in isolation, including controls, exit and behaviour without optional features.
- [ ] The game ID belongs to this publisher. The reviewed revision still matches the PR head.
- [ ] If this release requests Ekza Kids access, I reviewed its content, data use and grants with `--review-app`.

For a maintainer-only withdrawal, list the IDs, affected release digests and reason. Use `--moderate` to verify that change separately.
