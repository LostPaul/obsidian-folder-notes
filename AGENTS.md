# Folder notes - notes for coding assistants

Conventions for anyone, human or coding assistant, who changes this repository.

## Repository

1. Default branch: `main`.
2. `src/obsidian-folder-overview` is a git submodule ([LostPaul/obsidian-folder-overview](https://github.com/LostPaul/obsidian-folder-overview)). Run `git submodule update --init` after cloning. A change to the folder overview belongs in that repository.
3. Build: `npm run fn-build` (type check, then the production bundle). `npm run dev` watches. `npm run dev:vault` creates a development vault.
4. Unit tests: `npm test`. They live in `test/unit` and run the plugin's code on an in-memory vault (`obsidian-test-mocks`). `createPlugin()` gives a plugin with the default settings, `createFileExplorer()` gives it a file explorer, and `enableFrontMatterTitle()` gives it a stand-in for the Front Matter Title plugin. `npm run test:coverage` also checks that they run every line of `src`, and fails below 100% of the lines. CI runs it. Leave out a line that no test can reach with `/* v8 ignore next <number of lines> -- <reason> */` above it, never with `coverage.exclude`. Without the number the comment leaves out the whole next statement.
5. Integration tests: `npm run test:integration`. They live in `test/integration`, build the plugin and run it in a separate Obsidian with a temporary vault (`obsidian-integration-testing`), so Obsidian has to be installed. There is one file for each feature, and the helpers that click and type are in `obsidian.ts`. `OBSIDIAN_VERSION=1.4.10` runs them in the oldest supported version. CI runs them in that one and in the current one.
6. Add a test with a bug fix where you can. Use a unit test, unless the bug depends on the file explorer, on rendering or on the order of Obsidian's events.

## Branches and pull requests

1. Maintainers push branches to this repository; contributors open pull requests from a fork.
2. Pull requests are merged with **squash and merge**.

## Releases

1. Add a `## <version>` section to `release-notes/release.md` (stable) or `release-notes/beta.md` (beta), then push the tag.
2. A tag `X.Y.Z` runs `.github/workflows/release.yaml`; a tag `X.Y.Z-N-beta` runs `.github/workflows/beta-release.yaml`.
3. The workflow fails and deletes the tag when the release notes section for that version is missing. On success it writes the version into `manifest.json` or `manifest-beta.json` on `main` and announces the release on Discord.

## Issues

1. Bug reports go to this repository's issues.
2. Feature requests go to [Discussions](https://github.com/LostPaul/obsidian-folder-notes/discussions), as the issue template says. A feature request opened as an issue is moved to Discussions.
3. Anything about the folder overview goes to the [folder overview repository](https://github.com/LostPaul/obsidian-folder-overview/issues).
4. An issue whose reporter did not answer a request for reproduction steps for a few months may be closed.
