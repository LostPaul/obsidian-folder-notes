import { describe, expect, it, vi } from 'vitest';
import { TFolder, type TAbstractFile, type Vault } from 'obsidian';
import type FolderNotesPlugin from '../../src/main';
import { handleCreate } from '../../src/events/handleCreate';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { createPlugin, getFilePaths } from './createPlugin';

const SETTLE_MS = 20;

function createCreatingPlugin(...args: Parameters<typeof createPlugin>): FolderNotesPlugin {
	const plugin = createPlugin(...args);
	plugin.app.workspace.layoutReady = true;
	plugin.app.vault.on('create', (file) => void handleCreate(file, plugin));
	return plugin;
}

// For checking that nothing happened, when there is no result to wait for.
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

/** Creates the folder or file and then `onDisk`, which Obsidian has not reported yet, as another program does. */
async function createOnDisk(plugin: FolderNotesPlugin, path: string, onDisk: string): Promise<TAbstractFile> {
	const { vault } = plugin.app;
	plugin.app.workspace.layoutReady = true;
	const created = path.endsWith('.md') ? await vault.create(path, 'Mine') : await vault.createFolder(path);
	await (onDisk.endsWith('/') ? vault.adapter.mkdir(onDisk.replace(/\/$/, '')) : vault.adapter.write(onDisk, 'Mine'));
	return created;
}

describe('auto-create for files', () => {
	it('moves a new note into a folder of the same name', async () => {
		const plugin = createCreatingPlugin({ 'Projects/': '' }, { autoCreateForFiles: true });

		await plugin.app.vault.create('Projects/Garden.md', '');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Projects/Garden/Garden.md']);
		});
	});

	it('creates the folder of a new note next to it in parentFolder storage', async () => {
		const plugin = createCreatingPlugin(
			{ 'Projects/': '' }, { autoCreateForFiles: true, storageLocation: 'parentFolder' },
		);

		await plugin.app.vault.create('Projects/Garden.md', '');

		await vi.waitFor(() => {
			expect(plugin.app.vault.getAbstractFileByPath('Projects/Garden')).toBeInstanceOf(TFolder);
		});
		await settle();
		expect(getFilePaths(plugin)).toEqual(['Projects/Garden.md']);
	});

	it.each([
		['the note', ['Projects/Garden.md'], ['Projects/Garden/Garden.md']],
		['the first of two files with one name', ['Projects/Garden.md', 'Projects/Garden.canvas'],
			['Projects/Garden.canvas', 'Projects/Garden/Garden.md']],
	])('gives the new folder only %s, also if new folders get a folder note', async (_, paths, expected) => {
		const plugin = createPlugin({ 'Projects/': '' }, { autoCreate: true, autoCreateForFiles: true });
		plugin.app.workspace.layoutReady = true;
		const handled: Promise<void>[] = [];
		plugin.app.vault.on('create', (file) => handled.push(handleCreate(file, plugin)));
		const create = vi.spyOn(plugin.app.vault, 'create');

		await Promise.all(paths.map((path) => plugin.app.vault.create(path, 'Mine')));
		await settle();

		await Promise.all(handled);
		expect(getFilePaths(plugin)).toEqual(expected);
		expect(create).toHaveBeenCalledTimes(paths.length);
	});

	it('leaves a new note alone if its folder is on disk already', async () => {
		const plugin = createPlugin({ 'Projects/': '' }, { autoCreateForFiles: true });
		const file = await createOnDisk(plugin, 'Projects/Garden.md', 'Projects/Garden/');

		await handleCreate(file, plugin);

		expect(getFilePaths(plugin)).toEqual(['Projects/Garden.md']);
	});

	it('leaves a file of an unsupported type alone (#283)', async () => {
		const plugin = createCreatingPlugin({}, { autoCreateForFiles: true });

		await plugin.app.vault.create('photo.png', '');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['photo.png']);
	});
});

describe('auto-create for folders', () => {
	it('creates a note for a new folder', async () => {
		const plugin = createCreatingPlugin({}, { autoCreate: true });

		await plugin.app.vault.createFolder('Garden');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		});
	});

	it('opens the note, except in a new attachment folder', async () => {
		const plugin = createCreatingPlugin(
			{}, { autoCreate: true, autoCreateFocusFiles: true, autoCreateForAttachmentFolder: true },
		);
		plugin.app.vault.setConfig('attachmentFolderPath', './attachments');

		await plugin.app.vault.createFolder('attachments');
		await settle();
		expect(getFilePaths(plugin)).toEqual(['attachments/attachments.md']);
		expect(plugin.app.workspace.getActiveFile()).toBeNull();

		await plugin.app.vault.createFolder('Garden');
		await vi.waitFor(() => {
			expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md');
		});
	});

	it('skips an excluded folder', async () => {
		const plugin = createCreatingPlugin({}, { autoCreate: true });
		const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
		excluded.disableAutoCreate = true;
		plugin.settings.excludeFolders.push(excluded);

		await plugin.app.vault.createFolder('Garden');
		await settle();

		expect(getFilePaths(plugin)).toEqual([]);
	});

	it.each([
		['the folder note', {}, 'Projects/Garden/Garden.md'],
		['a folder note of another type', {}, 'Projects/Garden/Garden.canvas'],
		['a folder note with a fixed name', { folderNoteName: 'index' }, 'Projects/Garden/index.md'],
		['the folder note next to it', { storageLocation: 'parentFolder' as const }, 'Projects/Garden.md'],
	])('creates nothing if %s is on disk already', async (_, settings, onDisk) => {
		const plugin = createPlugin({ 'Projects/': '' }, { autoCreate: true, ...settings });
		const folder = await createOnDisk(plugin, 'Projects/Garden', onDisk);

		await handleCreate(folder, plugin);

		expect(getFilePaths(plugin)).toEqual([]);
		expect(await plugin.app.vault.adapter.read(onDisk)).toBe('Mine');
	});

	it.each([
		['the folder note is written at the same moment', async ({ adapter }: Vault): Promise<void> => adapter.write('Garden/Garden.md', 'Mine')],
		['the folder is removed at the same moment', async ({ adapter }: Vault): Promise<void> => adapter.rmdir('Garden', true)],
	])('only logs the error if %s', async (_, interfere) => {
		const logError = vi.spyOn(console, 'error').mockReturnValue(undefined);
		const plugin = createPlugin({}, { autoCreate: true });
		plugin.app.workspace.layoutReady = true;
		const { vault } = plugin.app;
		const folder = await vault.createFolder('Garden');
		const error = new Error('File already exists.');
		vi.spyOn(vault, 'create').mockImplementation(async () => {
			await interfere(vault);
			throw error;
		});

		await handleCreate(folder, plugin);

		expect(logError).toHaveBeenCalledExactlyOnceWith(error);
	});
});
