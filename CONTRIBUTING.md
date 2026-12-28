# Contributing to Folder notes

Thanks for helping. This guide covers reporting problems, suggesting features and sending code.

## Reporting a bug

1. Check the [open issues](https://github.com/LostPaul/obsidian-folder-notes/issues) first, in case it has been reported already.
2. Open a new issue with the bug report template. Include your Obsidian and plugin versions, your platform, and the steps that reproduce the problem.
3. Try to reproduce it with the other community plugins turned off, so we know it comes from Folder notes.
4. A problem with the folder overview belongs in the [folder overview repository](https://github.com/LostPaul/obsidian-folder-overview/issues).

An issue that waits on an answer to a reproduction request for a few months may be closed.

## Suggesting a feature

Feature requests go to [Discussions](https://github.com/LostPaul/obsidian-folder-notes/discussions), in the **Ideas** category, not to the issues. For a larger feature, start a discussion before writing code, so we can agree on the approach first.

## Sending a pull request

1. Fork the repository and clone your fork. The folder overview is a git submodule, so run `git submodule update --init` after cloning.
2. Run `npm install`. The tests need a recent Node.js 22, 24 or newer.
3. Make your change on a branch. Keep each pull request to one change.
4. Run `npm run build`. It type-checks the code and builds `main.js`.
5. Run `npm test`. If you have Obsidian installed, also run `npm run test:integration`, which starts a separate Obsidian with a temporary vault. Add a test for what you changed where you can. `npm run test:coverage` shows which lines the unit tests run, and writes the details to `coverage/index.html`.
6. Try the change in a vault: `npm run dev:vault` creates a development vault, and `npm run dev` rebuilds on every save.
7. Open the pull request against `main` and describe what changed and why. Link the issue it fixes, if there is one.

Pull requests are merged with **squash and merge**, so the pull request title becomes the commit message.

## Code style

1. Use tabs and single quotes, as the rest of the code does. `npx eslint <files>` checks the files you changed.
2. Prefer Obsidian's public API. Where an API is newer than the `minAppVersion` in `manifest.json`, guard the call with `requireApiVersion`.
3. A change to the folder overview code goes to the [folder overview repository](https://github.com/LostPaul/obsidian-folder-overview), not to the `src/obsidian-folder-overview` submodule here.

## License

By contributing, you agree that your contribution is licensed under the [GPL-3.0-or-later](LICENSE) license of this project.
