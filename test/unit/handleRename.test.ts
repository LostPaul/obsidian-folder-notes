import { describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { handleRename } from '../../src/events/handleRename';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { createPlugin, getFilePaths } from './createPlugin';

async function rename(plugin: FolderNotesPlugin, path: string, newPath: string): Promise<void> {
	const file = plugin.app.vault.getAbstractFileByPath(path);
	await plugin.app.fileManager.renameFile(file!, newPath);
}

function createRenamingPlugin(...args: Parameters<typeof createPlugin>): FolderNotesPlugin {
	const plugin = createPlugin(...args);
	plugin.app.vault.on('rename', (file, oldPath) => handleRename(file, oldPath, plugin));
	return plugin;
}

describe('renaming a folder', () => {
	// For insideFolder storage see the integration tests: Obsidian reports the renamed folder
	// before it moves the files inside, and the in-memory vault does it the other way around.
	it('renames its note in parentFolder storage', async () => {
		const plugin = createRenamingPlugin(
			{ 'Projects/Garden.md': '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder' },
		);

		await rename(plugin, 'Projects/Garden', 'Projects/Yard');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Projects/Yard.md', 'Projects/Yard/Plants.md']);
		});
	});

	it('updates the paths of excluded folders below it, and no others (#93)', async () => {
		const plugin = createRenamingPlugin({
			'Garden/Plants/Rose.md': '',
			'Garden 2/Tools.md': '',
		});
		plugin.settings.excludeFolders = ['Garden', 'Garden/Plants', 'Garden 2'].map(
			(path, index) => new ExcludedFolder(path, index, undefined, plugin),
		);

		await rename(plugin, 'Garden', 'Yard');

		expect(plugin.settings.excludeFolders.map((folder) => folder.path))
			.toEqual(['Yard', 'Yard/Plants', 'Garden 2']);
	});
});

describe('moving a folder', () => {
	it('moves its note along in parentFolder storage', async () => {
		const plugin = createRenamingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '', 'Projects/': '' },
			{ storageLocation: 'parentFolder' },
		);

		await rename(plugin, 'Garden', 'Projects/Garden');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Projects/Garden.md', 'Projects/Garden/Plants.md']);
		});
	});
});

describe('renaming a folder note', () => {
	it('renames the folder', async () => {
		const plugin = createRenamingPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await rename(plugin, 'Garden/Garden.md', 'Garden/Yard.md');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Yard/Plants.md', 'Yard/Yard.md']);
		});
	});

	it('takes the rename back if the new folder name is taken', async () => {
		const plugin = createRenamingPlugin({ 'Garden/Garden.md': '', 'Yard/Tools.md': '' });

		await rename(plugin, 'Garden/Garden.md', 'Garden/Yard.md');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Yard/Tools.md']);
		});
	});
});
