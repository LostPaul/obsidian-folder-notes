import { afterEach, describe, expect, it } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';

const vaultPath = getTemporaryVault().path;

// The callbacks run inside Obsidian, so they can't use anything from this file except `input`.

async function createFiles(files: Record<string, string>): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { files },
		callback: async ({ app, files: contents }) => {
			for (const [path, content] of Object.entries(contents)) {
				const folderPath = path.slice(0, path.lastIndexOf('/'));
				if (!app.vault.getFolderByPath(folderPath)) await app.vault.createFolder(folderPath);
				if (!path.endsWith('/')) await app.vault.create(path, content);
			}
		},
	});
}

async function renameAndWaitFor(
	path: string, newPath: string, expectedPath: string,
): Promise<string[]> {
	return evalInObsidian({
		vaultPath,
		input: { path, newPath, expectedPath },
		callback: async ({ app, lib, path: from, newPath: to, expectedPath: expected }) => {
			await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from)!, to);
			await lib.waitUntil({
				message: `${expected} did not appear`,
				predicate: () => app.vault.getFileByPath(expected) !== null,
			});
			return app.vault.getFiles().map((file) => file.path).sort();
		},
	});
}

interface ClickResult {
	activeFile: string | null;
	isCollapsed: boolean;
}

async function clickFolder(folderPath: string, modifiers: 'Mod'[] = []): Promise<ClickResult> {
	return evalInObsidian({
		vaultPath,
		input: { folderPath, modifiers },
		callback: async ({ app, lib, folderPath: path, modifiers: keys }) => {
			const SETTLE_MS = 500;
			const wait = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));
			const findTitle = (): HTMLElement | null => document.querySelector<HTMLElement>(
				`.nav-folder-title[data-path="${path}"] .nav-folder-title-content`,
			);
			app.workspace.leftSplit.expand();
			await lib.waitUntil({
				message: `${path} is not in the file explorer`,
				predicate: () => Boolean(findTitle()?.offsetHeight),
			});
			// Chromium drops a click on an element that it hasn't painted yet.
			await wait(SETTLE_MS);
			lib.clickElement({ element: findTitle()!, modifiers: keys });
			// A fixed wait, because some of the clicks must not do anything.
			await wait(SETTLE_MS);
			return {
				activeFile: app.workspace.getActiveFile()?.path ?? null,
				isCollapsed: findTitle()!.closest('.nav-folder')!.hasClass('is-collapsed'),
			};
		},
	});
}

afterEach(async () => {
	await evalInObsidian({
		vaultPath,
		callback: async ({ app }) => {
			app.workspace.detachLeavesOfType('markdown');
			for (const file of [...app.vault.getRoot().children]) await app.vault.delete(file, true);
		},
	});
});

describe('renaming', () => {
	it('renames the folder note with its folder', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		const files = await renameAndWaitFor('Garden', 'Yard', 'Yard/Yard.md');

		expect(files).toEqual(['Yard/Plants.md', 'Yard/Yard.md']);
	});

	it('renames the folder with its folder note', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		const files = await renameAndWaitFor('Garden/Garden.md', 'Garden/Yard.md', 'Yard/Yard.md');

		expect(files).toEqual(['Yard/Plants.md', 'Yard/Yard.md']);
	});
});

describe('clicking a folder in the file explorer', () => {
	it('opens its folder note and leaves the folder collapsed', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		expect(await clickFolder('Garden')).toEqual({ activeFile: 'Garden/Garden.md', isCollapsed: true });
	});

	it('expands a folder without a folder note', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		expect(await clickFolder('Garden')).toEqual({ activeFile: null, isCollapsed: false });
	});

	it('creates the folder note on Ctrl/Cmd + click', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		const { activeFile } = await clickFolder('Garden', ['Mod']);

		expect(activeFile).toBe('Garden/Garden.md');
	});
});

describe('the folder overview', () => {
	it('lists the notes of the folder', async () => {
		await createFiles({
			'Garden/Garden.md': '```folder-overview\nfolderPath: ""\n```\n',
			'Garden/Plants.md': '',
			'Garden/Tools.md': '',
			'Yard/Other.md': '',
		});

		const text = await evalInObsidian({
			vaultPath,
			callback: async ({ app, lib }) => {
				const leaf = app.workspace.getLeaf(true);
				await leaf.setViewState({
					type: 'markdown', state: { file: 'Garden/Garden.md', mode: 'preview' },
				});
				const getText = (): string => leaf.view.containerEl
					.querySelector('.block-language-folder-overview')?.textContent ?? '';
				await lib.waitUntil({
					message: 'the overview did not list the notes',
					predicate: () => getText().includes('Plants'),
				});
				return getText();
			},
		});

		expect(text).toContain('Tools');
		expect(text).not.toContain('Other');
	});
});
