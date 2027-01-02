import { Notice } from 'obsidian-test-mocks/obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { handleRename } from '../../src/events/handleRename';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import {
	refreshAllFolderStyles, setActiveFolder, showFolderNoteInFileExplorer, updateCSSClassesForFolder,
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

/** Also gives the plugin a file explorer with the marks it sets at startup. */
function createMarkingPlugin(...args: Parameters<typeof createPlugin>): {
	explorer: ReturnType<typeof createFileExplorer>;
	plugin: FolderNotesPlugin;
} {
	const plugin = createPlugin(...args);
	const explorer = createFileExplorer(plugin);
	plugin.app.vault.on('rename', (file, oldPath) => handleRename(file, oldPath, plugin));
	refreshAllFolderStyles(plugin);
	return { explorer, plugin };
}

function exclude(
	plugin: FolderNotesPlugin, path: string, options: Partial<ExcludedFolder>,
): ExcludedFolder {
	const excludedFolder = new ExcludedFolder(
		path, plugin.settings.excludeFolders.length, undefined, plugin,
	);
	Object.assign(excludedFolder, { disableFolderNote: false, disableSync: false }, options);
	plugin.settings.excludeFolders.push(excludedFolder);
	return excludedFolder;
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

	it.each([
		['the names are not kept in sync', { syncFolderName: false }, {}],
		['the folder is excluded from the name sync', {}, { disableSync: true }],
		['the note is detached', {}, { detached: true, disableSync: true }],
	])('leaves its note alone if %s', async (_, settings, options) => {
		const { explorer, plugin } = createMarkingPlugin(
			{ 'Projects/Garden.md': '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder', ...settings },
		);
		exclude(plugin, 'Projects/Garden', options);
		expect(explorer.getClasses('Projects/Garden.md')).toContain('is-folder-note');

		await rename(plugin, 'Projects/Garden', 'Projects/Yard');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Projects/Garden.md', 'Projects/Yard/Plants.md']);
		expect(explorer.getClasses('Projects/Garden.md')).not.toContain('is-folder-note');
		expect(explorer.getClasses('Projects/Yard')).not.toContain('has-folder-note');
	});

	it('leaves its note alone if the note is named the same in every folder', async () => {
		const { explorer, plugin } = createMarkingPlugin(
			{ 'Garden/index.md': '', 'Garden/Plants.md': '' }, { folderNoteName: 'index' },
		);

		await rename(plugin, 'Garden', 'Yard');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Yard/Plants.md', 'Yard/index.md']);
		expect(explorer.getClasses('Yard/index.md')).toContain('is-folder-note');
		expect(explorer.getClasses('Yard')).toContain('has-folder-note');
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
	it('moves nothing else if the folder has no folder note', async () => {
		const plugin = createRenamingPlugin(
			{ 'Garden/Rose.md': '', 'Rose.md': '', 'Yard/Shed.md': '' }, { storageLocation: 'parentFolder' },
		);

		await rename(plugin, 'Garden', 'Yard/Garden');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Rose.md', 'Yard/Garden/Rose.md', 'Yard/Shed.md']);
	});

	it('is no error if the folder is deleted before its marks are set again', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		await plugin.app.vault.delete(plugin.app.vault.getFolderByPath('Garden')!, true);

		await expect(updateCSSClassesForFolder('Garden', plugin)).resolves.toBeUndefined();
	});

	it.each([
		['into another folder', 'Garden', 'Projects/Garden'],
		['to the top of the vault', 'Projects/Garden', 'Garden'],
	])('%s moves its note along in parentFolder storage', async (_, path, newPath) => {
		const plugin = createRenamingPlugin(
			{ [`${path}.md`]: '', [`${path}/Plants.md`]: '', 'Projects/Tools/': '' },
			{ storageLocation: 'parentFolder' },
		);

		await rename(plugin, path, newPath);

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual([`${newPath}.md`, `${newPath}/Plants.md`]);
		});
	});

	it.each([
		['the setting is off', { storageLocation: 'parentFolder', syncMove: false }],
		['the note is inside the folder', { storageLocation: 'insideFolder' }],
	] as const)('leaves a note next to it alone if %s', async (_, settings) => {
		const plugin = createRenamingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '', 'Projects/': '' }, settings,
		);

		await rename(plugin, 'Garden', 'Projects/Garden');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden.md', 'Projects/Garden/Plants.md']);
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

	it.each([
		['{{folder_name}}', 'Garden.md', 'Yard.md'],
		['Note {{folder_name}}', 'Note Garden.md', 'Note Yard.md'],
	])('renames a folder at the top of the vault in parentFolder storage, with the name %s', async (
		folderNoteName, path, newPath,
	) => {
		const plugin = createRenamingPlugin(
			{ [path]: '', 'Garden/Plants.md': '' }, { storageLocation: 'parentFolder', folderNoteName },
		);

		await rename(plugin, path, newPath);

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual([newPath, 'Yard/Plants.md']);
		});
	});

	it('renames a folder whose name repeats a part of the folder note name', async () => {
		const plugin = createRenamingPlugin(
			{ 'A Garden note.md': '', 'Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder', folderNoteName: 'A {{folder_name}} note' },
		);

		await rename(plugin, 'A Garden note.md', 'A My note book note.md');

		await vi.waitFor(() => {
			expect(getFilePaths(plugin)).toEqual(['A My note book note.md', 'My note book/Plants.md']);
		});
	});

	it.each([
		['insideFolder', 'Projects/Garden/Garden.md', 'Projects/Garden/Yard.md'],
		['parentFolder', 'Projects/Garden.md', 'Projects/Yard.md'],
	] as const)('leaves a folder excluded from the name sync alone in %s storage', async (
		storageLocation, path, newPath,
	) => {
		const { explorer, plugin } = createMarkingPlugin(
			{ [path]: '', 'Projects/Garden/Plants.md': '' }, { storageLocation },
		);
		exclude(plugin, 'Projects/Garden', { disableSync: true });

		await rename(plugin, path, newPath);
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Projects/Garden/Plants.md', newPath]);
		expect(explorer.getClasses('Projects/Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses(newPath)).not.toContain('is-folder-note');
	});

	it('takes the marks off if the new name is no folder note name', async () => {
		const { explorer, plugin } = createMarkingPlugin(
			{ 'Garden/Note Garden.md': '', 'Garden/Plants.md': '' },
			{ folderNoteName: 'Note {{folder_name}}' },
		);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');

		await rename(plugin, 'Garden/Note Garden.md', 'Garden/Old.md');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Old.md', 'Garden/Plants.md']);
		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Garden/Old.md')).not.toContain('is-folder-note');
	});

	it('moves the marks to a folder that already has the new name in parentFolder storage', async () => {
		const { explorer, plugin } = createMarkingPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '', 'Yard/Tools.md': '' },
			{ storageLocation: 'parentFolder' },
		);

		await rename(plugin, 'Garden.md', 'Yard.md');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Yard.md', 'Yard/Tools.md']);
		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Yard')).toContain('has-folder-note');
		expect(explorer.getClasses('Yard.md')).toContain('is-folder-note');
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

describe('renaming another file', () => {
	it.each([
		['{{folder_name}}', 'Garden/Garden.md'],
		['index', 'Garden/index.md'],
	])('to the folder note name %s marks it and its folder', async (folderNoteName, newPath) => {
		const { explorer, plugin } = createMarkingPlugin(
			{ 'Garden/Plants.md': '', 'Garden/Tools.md': '' }, { folderNoteName },
		);

		await rename(plugin, 'Garden/Plants.md', newPath);

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses(newPath)).toContain('is-folder-note');
	});

	it('does not mark a folder excluded from folder notes', async () => {
		const { explorer, plugin } = createMarkingPlugin({ 'Garden/Plants.md': '' });
		exclude(plugin, 'Garden', { disableFolderNote: true });

		await rename(plugin, 'Garden/Plants.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Garden/Garden.md')).not.toContain('is-folder-note');
	});

	it('leaves the folder alone if the file cannot be a folder note', async () => {
		const plugin = createRenamingPlugin(
			{ 'Garden/Garden.md': '', 'Garden/Garden.png': '' }, { supportedFileTypes: ['md'] },
		);

		await rename(plugin, 'Garden/Garden.png', 'Garden/Yard.png');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Yard.png']);
	});
});

describe('moving a note', () => {
	it('marks a folder of the same name that it is moved into', async () => {
		const { explorer, plugin } = createMarkingPlugin({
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
		const { explorer, plugin } = createMarkingPlugin({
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
		const { explorer, plugin } = createMarkingPlugin({ 'Garden/Plants.md': '', 'Projects/Garden.md': '' });
		const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
		plugin.settings.excludeFolders.push(Object.assign(excluded, { disableFolderNote: true }));

		await rename(plugin, 'Projects/Garden.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
	});

	it('does not highlight a folder whose folder note is detached', async () => {
		const { explorer, plugin } = createMarkingPlugin({ 'Garden/Plants.md': '', 'Projects/Garden.md': '' });
		exclude(plugin, 'Garden', { detached: true, disableFolderNote: true });
		const note = plugin.app.vault.getFileByPath('Projects/Garden.md')!;
		await plugin.app.workspace.getLeaf().openFile(note);

		await rename(plugin, 'Projects/Garden.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Garden')).not.toContain('fn-is-active');
	});

	it('takes the mark from its old folder to the new one in parentFolder storage', async () => {
		const { explorer, plugin } = createMarkingPlugin({
			'Old/Garden.md': '', 'Old/Garden/Plants.md': '', 'New/Garden/Tools.md': '',
		}, { storageLocation: 'parentFolder' });
		showFolderNoteInFileExplorer('Old/Garden', plugin);

		await rename(plugin, 'Old/Garden.md', 'New/Garden.md');

		expect(explorer.getClasses('New/Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Old/Garden')).not.toContain('has-folder-note');
		expect(explorer.getParentClasses('Old/Garden')).not.toContain('show-folder-note-in-explorer');
	});

	it('leaves the marks of a folder that it was only an ordinary note of', async () => {
		const { explorer, plugin } = createMarkingPlugin({
			'Plants/Plants.md': '', 'Plants/Garden.md': '', 'Garden/Tools.md': '',
		});

		await rename(plugin, 'Plants/Garden.md', 'Garden/Garden.md');

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getParentClasses('Garden')).not.toContain('only-has-folder-note');
		expect(explorer.getClasses('Plants')).toContain('has-folder-note');
		expect(explorer.getParentClasses('Plants')).toContain('only-has-folder-note');
	});

	it.each([
		['index', 'Garden/index.md', 'Yard/index.md', true],
		['Note {{folder_name}}', 'Garden/Note Garden.md', 'Yard/Note Garden.md', false],
	])('updates the marks with the folder note name %s', async (
		folderNoteName, path, newPath, isFolderNote,
	) => {
		const { explorer, plugin } = createMarkingPlugin(
			{ [path]: '', 'Garden/Plants.md': '', 'Yard/Tools.md': '' }, { folderNoteName },
		);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');

		await rename(plugin, path, newPath);

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Yard').includes('has-folder-note')).toBe(isFolderNote);
		expect(explorer.getClasses(newPath).includes('is-folder-note')).toBe(isFolderNote);
	});

	it('stays there if its old folder has another folder note in parentFolder storage', async () => {
		const plugin = createRenamingPlugin({
			'A/Garden.md': '', 'A/Garden.canvas': '', 'A/Garden/Plants.md': '', 'B/Garden/Tools.md': '',
		}, { storageLocation: 'parentFolder' });
		const excluded = { ...exclude(plugin, 'B/Garden', { disableAutoCreate: true }) };

		await rename(plugin, 'A/Garden.md', 'B/Garden.md');
		await settle();

		expect(getFilePaths(plugin)).toEqual([
			'A/Garden.canvas', 'A/Garden/Plants.md', 'B/Garden.md', 'B/Garden/Tools.md',
		]);
		expect(plugin.settings.excludeFolders).toEqual([excluded]);
	});

	it('takes the marks off its folder if it is moved out', async () => {
		const { explorer, plugin } = createMarkingPlugin({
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
