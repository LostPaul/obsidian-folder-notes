import { describe, expect, it } from 'vitest';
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

		expect(getFilePaths(plugin)).toEqual(['Garden.md']);
		expect(explorer.getClasses('Garden.md')).not.toContain('is-folder-note');
	});
});
