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
5. Run `npm test`. If you have Obsidian installed, also run `npm run test:integration`, which starts a separate Obsidian with a temporary vault. Add a test for what you changed. The check on your pull request runs `npm run test:coverage`, which fails when the unit tests leave out a line of `src`. It lists those lines, and writes the details to `coverage/index.html`. See [Test coverage](#test-coverage) and [Integration tests](#integration-tests).
6. Try the change in a vault: `npm run dev:vault` creates a development vault, and `npm run dev` rebuilds on every save.
7. Open the pull request against `main` and describe what changed and why. Link the issue it fixes, if there is one.

Pull requests are merged with **squash and merge**, so the pull request title becomes the commit message.

## Test coverage

The unit tests run every line of the code in `src`, and `npm run test:coverage` fails below 100% of the lines. The folder overview isn't counted, because it has a repository of its own.

If no test can reach a line, leave it out with a comment above it that gives the number of lines and the reason:

```ts
/* v8 ignore next 3 -- A file that is in the vault always has a parent. */
if (!(parentFolder instanceof TFolder)) {
	throw new FolderNotesApiPathError(`Note has no parent folder: ${notePath}`, notePath);
}
```

1. Always write the number, also for one line: `v8 ignore next 1`. Without it, the comment leaves out the whole next statement.
2. Don't leave out a line only because it is hard to test, and don't add files to `coverage.exclude`. If you can't find a way to test a line, open the pull request anyway and ask there.

## Integration tests

The integration tests do what a user does, with real clicks and key presses, in a real Obsidian. They are in `test/integration`, one file for each feature, and `obsidian.ts` there has the helpers, such as `clickFolder` and `chooseInMenu`.

1. Run `npm run build` first, because the tests use the built plugin. Then run `npm run test:integration`, or `npm run test:integration -- click` for one file.
2. The tests use the Obsidian that you have installed. To use another version, set the environment variable `OBSIDIAN_VERSION`, for example to `1.4.10`, the oldest version that the plugin supports. It is downloaded the first time.
3. The check on your pull request runs them in the current version and in the oldest one.
4. `mobile.test.ts` uses the layout that Obsidian has on a phone, in the desktop app. Nothing runs in the Android or iOS app, so try a change for mobile on a phone.
5. Add an integration test for a new thing that a user can do, and for a bug that only shows in the real app. The combinations of settings belong in the unit tests.

## Code style

1. Use tabs and single quotes, as the rest of the code does. `npx eslint <files>` checks the files you changed.
2. Prefer Obsidian's public API. Where an API is newer than the `minAppVersion` in `manifest.json`, guard the call with `requireApiVersion`.
3. A change to the folder overview code goes to the [folder overview repository](https://github.com/LostPaul/obsidian-folder-overview), not to the `src/obsidian-folder-overview` submodule here.

## License

By contributing, you agree that your contribution is licensed under the [GPL-3.0-or-later](LICENSE) license of this project.
