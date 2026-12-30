import { Notice } from 'obsidian-test-mocks/obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { handleRename } from '../../src/events/handleRename';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import {
	refreshAllFolderStyles, setActiveFolder, showFolderNoteInFileExplorer,
} from '../../src/functions/styleFunctions';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';

async function rename(plugin: FolderNotesPlugin, path: string, newPath: string): Promise<void> {
	const file = plugin.app.vault.getAbstractFileByPath(path);
	await plugin.app.fileManager.renameFile(file!, newPath);
}

afterEach(() => {
	vi.restoreAllMocks();
});

// Obsidian's FileManager runs nested renames after the current rename; a nested
// call resolves when queued, not when its operation has actually finished.
function mockQueuedRenames(plugin: FolderNotesPlugin): void {
	const { fileManager } = plugin.app;
	const renameFile = fileManager.renameFile.bind(fileManager);
	const queue: (() => void | Promise<void>)[] = [];
	let inProgress = false;

	async function run(step: () => void | Promise<void>): Promise<void> {
		if (inProgress) {
			queue.push(step);
			return;
		}
		inProgress = true;
		try {
			await step();
			while (queue.length) {
				await queue.shift()!();
			}
		} finally {
			inProgress = false;
		}
	}

	// The in-memory FileManager does not implement this internal method.
	Object.defineProperty(fileManager, 'runAsyncLinkUpdate', { value: run });
	vi.spyOn(fileManager, 'renameFile').mockImplementation(
		(file, path) => run(() => renameFile(file, path)),
	);
}

function watchRenameNotices(plugin: FolderNotesPlugin): {
	message: unknown;
	paths: string[];
}[] {
	const notices: { message: unknown; paths: string[] }[] = [];
	vi.spyOn(Notice.prototype, 'constructor__').mockImplementation((message) => {
		notices.push({ message, paths: getFilePaths(plugin) });
	});
	return notices;
}

function createRenamingPlugin(...args: Parameters<typeof createPlugin>): FolderNotesPlugin {
	const plugin = createPlugin(...args);
	mockQueuedRenames(plugin);
	plugin.app.vault.on('rename', (file, oldPath) => handleRename(file, oldPath, plugin));
	return plugin;
}

/** Gives the plugin time to rename something that it should leave alone. */
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve));
}

describe('renaming a folder', () => {
	it('renames its note in insideFolder storage', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		const { vault } = plugin.app;
		const note = vault.getAbstractFileByPath('Garden/Garden.md');
		const getAbstractFileByPath = vault.getAbstractFileByPath.bind(vault);
		vault.on('rename', (file, oldPath) => {
			// Obsidian reports the renamed folder before the files inside, which can still be found
			// at their old paths. The in-memory vault has moved them already.
			const lookup = vi.spyOn(vault, 'getAbstractFileByPath').mockImplementation(
				(path) => path === 'Garden/Garden.md' ? note : getAbstractFileByPath(path),
			);
			handleRename(file, oldPath, plugin);
			lookup.mockRestore();
		});

		await rename(plugin, 'Garden', 'Yard');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Yard/Plants.md', 'Yard/Yard.md']);
		});
	});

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

	it.each([
		['insideFolder', 'Projects/Garden/Garden.md', 'Projects/Garden/Yard.md', 'Projects/Yard/Yard.md'],
		['parentFolder', 'Projects/Garden.md', 'Projects/Yard.md', 'Projects/Yard.md'],
	] as const)('renames a folder below another one in %s storage', async (
		storageLocation, path, newPath, expectedPath,
	) => {
		const plugin = createRenamingPlugin(
			{ [path]: '', 'Projects/Garden/Plants.md': '' }, { storageLocation },
		);

		await rename(plugin, path, newPath);

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Projects/Yard/Plants.md', expectedPath].sort());
		});
	});

	it('leaves the folder alone if the names are not kept in sync', async () => {
		const plugin = createRenamingPlugin(
			{ 'Garden/Garden.md': '', 'Garden/Plants.md': '' }, { syncFolderName: false },
		);

		await rename(plugin, 'Garden/Garden.md', 'Garden/Yard.md');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Garden/Yard.md']);
	});

	it('takes the rename back if the new folder name is taken', async () => {
		const plugin = createRenamingPlugin({ 'Garden/Garden.md': '', 'Yard/Tools.md': '' });

		await rename(plugin, 'Garden/Garden.md', 'Garden/Yard.md');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Yard/Tools.md']);
		});
	});

	it.each([
		['insideFolder', 'Projects/Garden/Garden.md', 'Projects/Garden/Yard.md'],
		['parentFolder', 'Projects/Garden.md', 'Projects/Yard.md'],
	] as const)('takes the rename back if the queued folder rename fails in %s storage', async (
		storageLocation, path, newPath,
	) => {
		const files = { [path]: '', 'Projects/Garden/Plants.md': '', 'Projects/Tools.md': '' };
		const plugin = createRenamingPlugin(files, { storageLocation });
		const notices = watchRenameNotices(plugin);
		const { vault } = plugin.app;
		const renameVault = vault.rename.bind(vault);
		const folderError = new Error('EBUSY: could not rename folder');
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(vault, 'rename').mockImplementation((file, target) => {
			if (target === 'Projects/Yard') {
				expect(getFilePaths(plugin)).toContain(newPath);
				expect(notices).toEqual([]);
				return Promise.reject(folderError);
			}
			return renameVault(file, target);
		});

		await expect(rename(plugin, path, newPath)).resolves.toBeUndefined();

		const expectedPaths = Object.keys(files).sort();
		expect(getFilePaths(plugin)).toEqual(expectedPaths);
		expect(vault.getAbstractFileByPath('Projects/Garden')).not.toBeNull();
		expect(vault.getAbstractFileByPath('Projects/Yard')).toBeNull();
		expect(notices).toEqual([{
			message: 'Could not rename the folder, so the folder note was renamed back',
			paths: expectedPaths,
		}]);
		expect(console.error).toHaveBeenCalledWith(folderError);
	});

	it('reports a failed rollback without saying the note was renamed back', async () => {
		const plugin = createRenamingPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		const notices = watchRenameNotices(plugin);
		const { vault } = plugin.app;
		const renameVault = vault.rename.bind(vault);
		const folderError = new Error('EBUSY: could not rename folder');
		const noteError = new Error('EBUSY: could not restore note');
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(vault, 'rename').mockImplementation((file, path) => {
			if (path === 'Yard') return Promise.reject(folderError);
			if (path === 'Garden/Garden.md') return Promise.reject(noteError);
			return renameVault(file, path);
		});

		await expect(rename(plugin, 'Garden/Garden.md', 'Garden/Yard.md')).resolves.toBeUndefined();

		expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Garden/Yard.md']);
		expect(notices).toEqual([{
			message: 'Could not rename the folder or rename the folder note back',
			paths: ['Garden/Plants.md', 'Garden/Yard.md'],
		}]);
		expect(console.error).toHaveBeenCalledWith(folderError);
		expect(console.error).toHaveBeenCalledWith(noteError);
	});
});

describe('moving a note', () => {
	function createMovingPlugin(...args: Parameters<typeof createPlugin>): {
		explorer: ReturnType<typeof createFileExplorer>;
		plugin: FolderNotesPlugin;
	} {
		const plugin = createRenamingPlugin(...args);
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(true, plugin);
		return { explorer, plugin };
	}

	it('marks a folder of the same name that it is moved into', async () => {
		const { explorer, plugin } = createMovingPlugin({
			'Garden/Plants.md': '', 'Garden/Tools.md': '', 'Projects/Garden.md': '', 'Projects/Yard.md': '',
		});
		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');

		await rename(plugin, 'Projects/Garden.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Projects')).not.toContain('has-folder-note');
	});

	it.each([
		['highlights that folder instead of the old one if the note is open', 'Projects/Garden.md', 'Garden'],
		['keeps the highlighted folder if another note is open', 'Yard/Yard.md', 'Yard'],
	])('%s', async (_, openPath, activeFolder) => {
		const { explorer, plugin } = createMovingPlugin({
			'Garden/Plants.md': '', 'Projects/Garden.md': '', 'Yard/Yard.md': '',
		});
		const openFile = plugin.app.vault.getFileByPath(openPath)!;
		await plugin.app.workspace.getLeaf().openFile(openFile);
		setActiveFolder('Yard', plugin);

		await rename(plugin, 'Projects/Garden.md', 'Garden/Garden.md');

		expect(['Garden', 'Yard'].filter((path) => explorer.getClasses(path).includes('fn-is-active')))
			.toEqual([activeFolder]);
	});

	it('does not mark a folder excluded from folder notes', async () => {
		const { explorer, plugin } = createMovingPlugin({ 'Garden/Plants.md': '', 'Projects/Garden.md': '' });
		const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
		plugin.settings.excludeFolders.push(Object.assign(excluded, { disableFolderNote: true }));

		await rename(plugin, 'Projects/Garden.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
	});

	it('takes the mark from its old folder to the new one in parentFolder storage', async () => {
		const { explorer, plugin } = createMovingPlugin({
			'Old/Garden.md': '', 'Old/Garden/Plants.md': '', 'New/Garden/Tools.md': '',
		}, { storageLocation: 'parentFolder' });
		showFolderNoteInFileExplorer('Old/Garden', plugin);

		await rename(plugin, 'Old/Garden.md', 'New/Garden.md');

		expect(explorer.getClasses('New/Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Old/Garden')).not.toContain('has-folder-note');
		expect(explorer.getParentClasses('Old/Garden')).not.toContain('show-folder-note-in-explorer');
	});

	it('takes the marks off its folder if it is moved out', async () => {
		const { explorer, plugin } = createMovingPlugin({
			'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Projects/Yard.md': '',
		});
		showFolderNoteInFileExplorer('Garden', plugin);
		setActiveFolder('Garden', plugin);

		await rename(plugin, 'Garden/Garden.md', 'Projects/Garden.md');

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Garden')).not.toContain('fn-is-active');
		expect(explorer.getParentClasses('Garden')).not.toContain('show-folder-note-in-explorer');
		expect(plugin.settings.excludeFolders).toEqual([]);
	});
});
