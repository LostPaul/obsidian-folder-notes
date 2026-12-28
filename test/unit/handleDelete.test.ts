import { describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { handleDelete } from '../../src/events/handleDelete';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import {
	refreshAllFolderStyles, showFolderNoteInFileExplorer,
} from '../../src/functions/styleFunctions';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';

function createDeletingPlugin(...args: Parameters<typeof createPlugin>): {
	plugin: FolderNotesPlugin;
	explorer: ReturnType<typeof createFileExplorer>;
} {
	const plugin = createPlugin(...args);
	const explorer = createFileExplorer(plugin);
	refreshAllFolderStyles(true, plugin);
	plugin.app.vault.on('delete', (file) => handleDelete(file, plugin));
	return { plugin, explorer };
}

async function deletePath(plugin: FolderNotesPlugin, path: string): Promise<void> {
	await plugin.app.vault.delete(plugin.app.vault.getAbstractFileByPath(path)!, true);
}

/** Gives the plugin time to delete something that it should leave alone. */
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve));
}

describe('deleting a folder note', () => {
	it.each([
		['insideFolder', 'Garden/Garden.md'],
		['parentFolder', 'Garden.md'],
	] as const)('takes the mark off its folder in %s storage', async (storageLocation, notePath) => {
		const { plugin, explorer } = createDeletingPlugin(
			{ [notePath]: '', 'Garden/Plants.md': '', 'Garden/Tools.md': '' },
			{ storageLocation },
		);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');

		await deletePath(plugin, notePath);

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
	});

	it('takes the mark off its folder if the folder note name is fixed', async () => {
		const { plugin, explorer } = createDeletingPlugin(
			{ 'Yard/index.md': '', 'Yard/Plants.md': '' },
			{ folderNoteName: 'index' },
		);
		expect(explorer.getClasses('Yard')).toContain('has-folder-note');

		await deletePath(plugin, 'Yard/index.md');

		expect(explorer.getClasses('Yard')).not.toContain('has-folder-note');
	});

	it('takes the mark of a folder with nothing but its note off too', async () => {
		const { plugin, explorer } = createDeletingPlugin({ 'Garden/Garden.md': '' });
		expect(explorer.getParentClasses('Garden')).toContain('only-has-folder-note');

		await deletePath(plugin, 'Garden/Garden.md');

		expect(explorer.getParentClasses('Garden')).not.toContain('only-has-folder-note');
	});

	it('changes nothing if the folder has a folder note of another type left', async () => {
		const { plugin, explorer } = createDeletingPlugin({
			'Garden/Garden.md': '', 'Garden/Garden.canvas': '{}', 'Garden/Plants.md': '',
		});
		showFolderNoteInFileExplorer('Garden', plugin);

		await deletePath(plugin, 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getParentClasses('Garden')).toContain('show-folder-note-in-explorer');
	});

	it('forgets that the note was to be shown in the file explorer', async () => {
		const { plugin, explorer } = createDeletingPlugin({
			'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Yard/Yard.md': '',
		});
		const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
		plugin.settings.excludeFolders.push(excluded);
		showFolderNoteInFileExplorer('Garden', plugin);
		showFolderNoteInFileExplorer('Yard', plugin);
		expect(explorer.getParentClasses('Garden')).toContain('show-folder-note-in-explorer');

		await deletePath(plugin, 'Garden/Garden.md');

		expect(explorer.getParentClasses('Garden')).not.toContain('show-folder-note-in-explorer');
		// The user excluded Garden in the settings, and Yard still has its note.
		expect(plugin.settings.excludeFolders.map(({ path, showFolderNote }) => [path, showFolderNote]))
			.toEqual([['Garden', false], ['Yard', true]]);
	});
});

describe('deleting another file', () => {
	it('marks a folder that has nothing but its note left', async () => {
		const { plugin, explorer } = createDeletingPlugin({
			'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Garden/Tools.md': '',
		});

		await deletePath(plugin, 'Garden/Plants.md');
		expect(explorer.getParentClasses('Garden')).not.toContain('only-has-folder-note');

		await deletePath(plugin, 'Garden/Tools.md');
		expect(explorer.getParentClasses('Garden')).toContain('only-has-folder-note');
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
	});

	it('leaves the other folders alone', async () => {
		const { plugin, explorer } = createDeletingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '', 'Tools.md': '' },
			{ storageLocation: 'parentFolder' },
		);

		await deletePath(plugin, 'Tools.md');

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
	});
});

describe('deleting a folder', () => {
	it('leaves its note behind as a normal note if the two are not deleted together', async () => {
		const { plugin, explorer } = createDeletingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder', syncDelete: false },
		);
		expect(explorer.getClasses('Garden.md')).toContain('is-folder-note');

		await deletePath(plugin, 'Garden');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden.md']);
		expect(explorer.getClasses('Garden.md')).not.toContain('is-folder-note');
	});

	it.each([
		['trash', 'trash', true],
		['obsidianTrash', 'trash', false],
		['delete', 'delete', undefined],
	] as const)('deletes its note too if the setting is on, by the %s action', async (
		deleteFilesAction, method, isSystemTrash,
	) => {
		const { plugin } = createDeletingPlugin(
			{ 'Projects/Garden.md': '', 'Projects/Garden/Plants.md': '', 'Projects/Yard.md': '' },
			{ storageLocation: 'parentFolder', syncDelete: true, deleteFilesAction },
		);
		const deleteNote = vi.spyOn(plugin.app.vault, method);

		await deletePath(plugin, 'Projects/Garden');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Projects/Yard.md']));
		const [file, system] = deleteNote.mock.lastCall!;
		expect([file.path, system]).toEqual(['Projects/Garden.md', isSystemTrash]);
	});

	it.each([
		['detached from the folder', { detached: true }],
		['in a folder excluded from folder notes', {}],
	])('keeps a note that is %s', async (_, flags) => {
		const { plugin } = createDeletingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder', syncDelete: true },
		);
		const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
		plugin.settings.excludeFolders.push(
			Object.assign(excluded, { disableFolderNote: true }, flags),
		);

		await deletePath(plugin, 'Garden');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden.md']);
	});

	it('does not delete the note a second time if it went with the parent folder', async () => {
		const { plugin } = createDeletingPlugin(
			{ 'Projects/Garden/Plants.md': '', 'Projects/Garden.md': '' },
			{ storageLocation: 'parentFolder', syncDelete: true },
		);
		const trash = vi.spyOn(plugin.app.vault, 'trash');

		await deletePath(plugin, 'Projects');
		await settle();

		expect(getFilePaths(plugin)).toEqual([]);
		expect(trash).not.toHaveBeenCalled();
	});
});
