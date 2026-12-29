import { Modal, type Command, type Editor, type MarkdownView, type TAbstractFile } from 'obsidian';
import { App, Menu, Notice, Plugin } from 'obsidian-test-mocks/obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { Commands } from '../../src/Commands';
import { handleCreate } from '../../src/events/handleCreate';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ExcludePattern } from '../../src/ExcludeFolders/ExcludePattern';
import { detachFolderNote } from '../../src/functions/folderNoteFunctions';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';

let notices: string[];

beforeEach(() => {
	notices = [];
	vi.spyOn(Notice.prototype, 'constructor__').mockImplementation((message) => {
		notices.push(message as string);
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

function createCommandPlugin(...args: Parameters<typeof createPlugin>): FolderNotesPlugin {
	const plugin = createPlugin(...args);
	plugin.settings.showDeleteConfirmation = false;
	// The in-memory app opens only Markdown files.
	App.fromOriginalType__(plugin.app).viewRegistry.registerExtensions(['canvas', 'base'], 'markdown');
	new Commands(plugin.app, plugin).registerCommands();
	return plugin;
}

/** Turns "Auto create" on, and reacts to new folders as the loaded plugin does. */
function autoCreate(plugin: FolderNotesPlugin): void {
	plugin.settings.autoCreate = true;
	plugin.app.workspace.layoutReady = true;
	plugin.app.vault.on('create', (file) => void handleCreate(file, plugin));
}

async function openFile(plugin: FolderNotesPlugin, path: string): Promise<void> {
	await plugin.app.workspace.getLeaf('tab').openFile(plugin.app.vault.getFileByPath(path)!);
}

function getActivePath(plugin: FolderNotesPlugin): string | undefined {
	return plugin.app.workspace.getActiveFile()?.path;
}

function getFolderPaths(plugin: FolderNotesPlugin): string[] {
	return plugin.app.vault.getAllFolders().map(({ path }) => path).sort();
}

function getCommand(plugin: FolderNotesPlugin, id: string): Command {
	return Plugin.fromOriginalType2__(plugin).commands__.get(id)!;
}

/** Runs a command as Obsidian does: only if it is available. Returns whether it was. */
async function runCommand(plugin: FolderNotesPlugin, id: string): Promise<boolean> {
	const { callback, checkCallback } = getCommand(plugin, id);
	if (callback) {
		await callback();
		return true;
	}
	if (!checkCallback!(true)) return false;
	checkCallback!(false);
	return true;
}

/** Selects a folder in the file explorer, which is the active view. */
function selectInFileExplorer(plugin: FolderNotesPlugin, path: string | null): void {
	vi.spyOn(plugin.app.workspace, 'getActiveViewOfType').mockReturnValue({
		getViewType: () => 'file-explorer',
		tree: { focusedItem: path && { file: plugin.app.vault.getAbstractFileByPath(path) } },
		activeDom: null,
	} as never);
}

function exclude(
	plugin: FolderNotesPlugin, path: string, changes: Partial<ExcludedFolder> = {},
): ExcludedFolder {
	const excluded = new ExcludedFolder(path, plugin.settings.excludeFolders.length, undefined, plugin);
	plugin.settings.excludeFolders.push(Object.assign(excluded, changes));
	return excluded;
}

describe('the commands for the folder of the open note', () => {
	const CREATE = 'create-folder-note-for-current-folder';
	const CREATE_CANVAS = 'create-canvas-folder-note-for-current-folder';
	const DELETE = 'delete-folder-note-for-current-folder';
	const OPEN = 'open-folder-note-for-current-folder';
	const TURN_INTO = 'turn-into-folder-note';

	it('turn the note into the folder note', async () => {
		const plugin = createCommandPlugin({ 'Garden/Plants.md': 'My plants' });
		await openFile(plugin, 'Garden/Plants.md');

		expect(await runCommand(plugin, TURN_INTO)).toBe(true);

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']));
	});

	it.each([
		[CREATE, 'Garden/Garden.md'],
		[CREATE_CANVAS, 'Garden/Garden.canvas'],
		['create-base-folder-note-for-current-folder', 'Garden/Garden.base'],
	])('create a folder note and open it: %s', async (id, notePath) => {
		const plugin = createCommandPlugin({ 'Garden/Plants.md': '' });
		await openFile(plugin, 'Garden/Plants.md');

		expect(await runCommand(plugin, id)).toBe(true);

		await vi.waitFor(() => expect(getActivePath(plugin)).toBe(notePath));
		expect(getFilePaths(plugin)).toEqual([notePath, 'Garden/Plants.md'].sort());
	});

	it('open the folder note', async () => {
		const plugin = createCommandPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile(plugin, 'Garden/Plants.md');

		expect(await runCommand(plugin, OPEN)).toBe(true);

		await vi.waitFor(() => expect(getActivePath(plugin)).toBe('Garden/Garden.md'));
	});

	it('delete the folder note', async () => {
		const plugin = createCommandPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile(plugin, 'Garden/Plants.md');

		expect(await runCommand(plugin, DELETE)).toBe(true);

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md']));
	});

	it('are available only where they can do something', async () => {
		const plugin = createCommandPlugin({
			'Garden/Garden.md': '', 'Yard/Tools.md': '', 'Loose.md': '',
		});
		const getAvailable = (): string[] => [TURN_INTO, CREATE, CREATE_CANVAS, DELETE, OPEN]
			.filter((id) => getCommand(plugin, id).checkCallback!(true));

		expect(getAvailable()).toEqual([]);
		await openFile(plugin, 'Loose.md');
		expect(getAvailable()).toEqual([]);
		await openFile(plugin, 'Yard/Tools.md');
		expect(getAvailable()).toEqual([TURN_INTO, CREATE, CREATE_CANVAS]);
		await openFile(plugin, 'Garden/Garden.md');
		expect(getAvailable()).toEqual([DELETE, OPEN]);
		detachFolderNote(plugin, plugin.app.vault.getFileByPath('Garden/Garden.md')!);
		expect(getAvailable()).toEqual([CREATE, CREATE_CANVAS, DELETE, OPEN]);
	});

	it('change nothing while Obsidian only asks whether they are available', async () => {
		const plugin = createCommandPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile(plugin, 'Garden/Plants.md');

		for (const id of [TURN_INTO, CREATE, CREATE_CANVAS, DELETE, OPEN]) {
			getCommand(plugin, id).checkCallback!(true);
		}
		await Promise.resolve();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants.md']);
		expect(getActivePath(plugin)).toBe('Garden/Plants.md');
	});
});

describe('the commands for the folder selected in the file explorer', () => {
	const CREATE = 'create-markdown-folder-note-for-active-file-explorer-folder';
	const CREATE_CANVAS = 'create-canvas-folder-note-for-active-file-explorer-folder';
	const DELETE = 'delete-folder-note-of-active-file-explorer-folder';
	const OPEN = 'open-folder-note-of-active-file-explorer-folder';
	const files = { 'Garden/Garden.md': '', 'Yard/Tools.md': '' };

	it.each([
		[CREATE, 'Yard/Yard.md'],
		[CREATE_CANVAS, 'Yard/Yard.canvas'],
	])('create a folder note and open it: %s', async (id, notePath) => {
		const plugin = createCommandPlugin(files);
		selectInFileExplorer(plugin, 'Yard');

		expect(await runCommand(plugin, id)).toBe(true);

		await vi.waitFor(() => expect(getActivePath(plugin)).toBe(notePath));
	});

	it('open the folder note', async () => {
		const plugin = createCommandPlugin(files);
		selectInFileExplorer(plugin, 'Garden');

		expect(await runCommand(plugin, OPEN)).toBe(true);

		await vi.waitFor(() => expect(getActivePath(plugin)).toBe('Garden/Garden.md'));
	});

	it('delete the folder note', async () => {
		const plugin = createCommandPlugin(files);
		selectInFileExplorer(plugin, 'Garden');

		expect(await runCommand(plugin, DELETE)).toBe(true);

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Yard/Tools.md']));
	});

	it.each([
		['a folder with a folder note', 'Garden', [DELETE, OPEN]],
		['a folder without one', 'Yard', [CREATE, CREATE_CANVAS]],
		['no folder', null, []],
	])('are available only where they can do something: %s', async (_, path, available) => {
		const plugin = createCommandPlugin(files);
		selectInFileExplorer(plugin, path);

		const ids = [CREATE, CREATE_CANVAS, DELETE, OPEN];
		expect(ids.filter((id) => getCommand(plugin, id).checkCallback!(true))).toEqual(available);
		await Promise.resolve();
		expect(getFilePaths(plugin)).toEqual(Object.keys(files));
	});
});

interface MenuActions {
	/** The titles of the items that the plugin adds. */
	titles: string[];
	/** The titles of the items that are not in the submenu. */
	topTitles: string[];
	click(title: string): Promise<void>;
}

function readMenu(menu: Menu): MenuActions {
	const items = menu.menuItems__.flatMap((item) => item.submenu ? item.submenu.menuItems__ : [item]);
	return {
		titles: items.map(({ title__ }) => title__ as string),
		topTitles: menu.menuItems__.map(({ title__ }) => title__ as string),
		click: async (title): Promise<void> => {
			await items.find(({ title__ }) => title__ === title)!.onClick__!(new MouseEvent('click'));
		},
	};
}

function openFileMenu(plugin: FolderNotesPlugin, path: string): MenuActions {
	const menu = Menu.create2__();
	const file = plugin.app.vault.getAbstractFileByPath(path) as TAbstractFile;
	plugin.app.workspace.trigger('file-menu', menu.asOriginalType2__(), file, 'file-explorer-context-menu');
	return readMenu(menu);
}

type DeleteNote = (plugin: FolderNotesPlugin) => Promise<unknown>;
it.each<[string, DeleteNote]>([
	['the command for the open note', async (plugin): Promise<void> => {
		await openFile(plugin, 'Garden/Garden.md');
		await runCommand(plugin, 'delete-folder-note-for-current-folder');
	}],
	['the command for the file explorer', (plugin): Promise<unknown> => {
		selectInFileExplorer(plugin, 'Garden');
		return runCommand(plugin, 'delete-folder-note-of-active-file-explorer-folder');
	}],
	['the menu item', (plugin): Promise<unknown> => openFileMenu(plugin, 'Garden').click('Delete folder note')],
])('deleting a folder note asks first if the setting is on, with %s', async (_, deleteNote) => {
	const plugin = createCommandPlugin({ 'Garden/Garden.md': '' });
	plugin.settings.showDeleteConfirmation = true;
	const open = vi.spyOn(Modal.prototype, 'open').mockReturnValue(undefined);

	await deleteNote(plugin);

	expect(open).toHaveBeenCalledOnce();
	expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
});

const MAKE_FOLDER = 'Create folder note';

describe.each([
	['the command', (plugin: FolderNotesPlugin): Promise<unknown> => runCommand(plugin, 'create-folder-note')],
	['the menu item', (plugin: FolderNotesPlugin): Promise<unknown> =>
		openFileMenu(plugin, getActivePath(plugin)!).click(MAKE_FOLDER)],
])('making a folder with a note as its folder note, with %s', (_, makeFolder) => {
	it.each([
		['Projects/Garden.md', 'insideFolder', 'Projects/Garden/Garden.md'],
		['Garden.md', 'insideFolder', 'Garden/Garden.md'],
		['Garden.canvas', 'insideFolder', 'Garden/Garden.canvas'],
		['Projects/Garden.md', 'parentFolder', 'Projects/Garden.md'],
	] as const)('moves %s with %s storage to %s', async (path, storageLocation, newPath) => {
		const plugin = createCommandPlugin({ [path]: '{}' }, { storageLocation });
		await openFile(plugin, path);

		await makeFolder(plugin);

		expect(getFilePaths(plugin)).toEqual([newPath]);
		expect(getFolderPaths(plugin)).toContain(path.replace(/\.\w+$/, ''));
		expect(await plugin.app.vault.read(plugin.app.vault.getFileByPath(newPath)!)).toBe('{}');
	});

	it('does not let the new folder get a second folder note, and keeps that setting', async () => {
		const plugin = createCommandPlugin({ 'Garden.md': 'My garden' });
		autoCreate(plugin);
		await openFile(plugin, 'Garden.md');
		const create = vi.spyOn(plugin.app.vault, 'create');
		const saveSettings = vi.spyOn(plugin, 'saveSettings');

		await makeFolder(plugin);

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		expect(create).not.toHaveBeenCalled();
		expect(saveSettings).not.toHaveBeenCalled();
		expect(plugin.settings.autoCreate).toBe(true);
	});

	it('says why it failed, and still creates folder notes for new folders', async () => {
		const plugin = createCommandPlugin({ 'P/garden.md': '' });
		autoCreate(plugin);
		await openFile(plugin, 'P/garden.md');
		// Windows and macOS answer this if there is a folder "P/Garden".
		vi.spyOn(plugin.app.vault, 'createFolder').mockRejectedValueOnce(new Error('Folder already exists.'));
		const logError = vi.spyOn(console, 'error').mockReturnValue(undefined);

		await makeFolder(plugin);

		expect(notices).toEqual(['Could not create the folder note: Folder already exists.']);
		expect(logError).toHaveBeenCalledOnce();
		await plugin.app.vault.createFolder('Yard');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['P/garden.md', 'Yard/Yard.md']));
	});

	it('says that the folder is already being created if it is started twice', async () => {
		const plugin = createCommandPlugin({ 'Garden.md': '' });
		await openFile(plugin, 'Garden.md');
		vi.spyOn(console, 'error').mockReturnValue(undefined);

		await Promise.all([makeFolder(plugin), makeFolder(plugin)]);

		expect(notices).toEqual(['Could not create the folder note: The folder is already being created: Garden']);
		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
	});

	it.each([
		['a detached note', 'P/Garden.md', true],
		['a second file with the name of the folder', 'P/Garden.canvas', false],
	])('refuses for %s next to its folder', async (__, path, isDetached) => {
		const files = { 'P/Garden.md': '', 'P/Garden/Plants.md': '', [path]: '' };
		const plugin = createCommandPlugin(files, { storageLocation: 'parentFolder' });
		if (isDetached) detachFolderNote(plugin, plugin.app.vault.getFileByPath(path)!);
		await openFile(plugin, path);

		await makeFolder(plugin);

		expect(notices).toEqual(['Folder already exists']);
		expect(getFilePaths(plugin)).toEqual(Object.keys(files).sort());
		expect(getFolderPaths(plugin)).toEqual(['P', 'P/Garden']);
	});

	it('refuses if the folder exists', async () => {
		const plugin = createCommandPlugin({ 'Garden.md': '', 'Garden/Plants.md': '' });
		await openFile(plugin, 'Garden.md');

		await makeFolder(plugin);

		expect(notices).toEqual(['Folder already exists']);
		expect(getFilePaths(plugin)).toEqual(['Garden.md', 'Garden/Plants.md']);
	});
});

it('making a folder with the command does nothing without an open note', async () => {
	const plugin = createCommandPlugin({ 'Garden.md': '' });

	await runCommand(plugin, 'create-folder-note');

	expect(getFilePaths(plugin)).toEqual(['Garden.md']);
	expect(getFolderPaths(plugin)).toEqual([]);
});

interface Selection {
	editor: Editor;
	view: MarkdownView;
}

/** Opens a note that contains only this text, and selects all of it. */
async function select(plugin: FolderNotesPlugin, path: string, text: string): Promise<Selection> {
	await openFile(plugin, path);
	const view = plugin.app.workspace.activeLeaf!.view as MarkdownView;
	const { editor } = view;
	editor.setValue(text);
	editor.setSelection({ line: 0, ch: 0 }, editor.offsetToPos(text.length));
	return { editor, view };
}

async function runSelectionCommand(plugin: FolderNotesPlugin, { editor, view }: Selection): Promise<void> {
	const { editorCheckCallback } = getCommand(plugin, 'create-folder-note-from-selected-text');
	expect(editorCheckCallback!(true, editor, view)).toBe(true);
	editorCheckCallback!(false, editor, view);
}

function openEditorMenu(plugin: FolderNotesPlugin, { editor, view }: Selection): MenuActions {
	const menu = Menu.create2__();
	plugin.app.workspace.trigger('editor-menu', menu.asOriginalType2__(), editor, view);
	return readMenu(menu);
}

describe.each([
	['the command', runSelectionCommand],
	['the menu item', async (plugin: FolderNotesPlugin, selection: Selection): Promise<void> =>
		openEditorMenu(plugin, selection).click(MAKE_FOLDER)],
])('creating a folder note from the selected text, with %s', (_, createFromSelection) => {
	it.each([
		['Projects/Note.md', '{{folder_name}}', 'Projects/Garden/Garden.md', '[[Garden|Garden]]'],
		['Projects/Note.md', '_{{folder_name}}', 'Projects/Garden/_Garden.md', '[[_Garden]]'],
		['Projects/Note.md', '{{folder_name}}', 'Projects/A $& B/A $& B.md', '[[A $& B|A $& B]]', ' A $& B '],
		['Note.md', '{{folder_name}}', 'Garden/Garden.md', '[[Garden|Garden]]'],
	])('puts it next to %s, with the name %s, and links it', async (
		path, folderNoteName, notePath, link, text = ' Garden ',
	) => {
		const plugin = createCommandPlugin({ [path]: '' }, { folderNoteName });
		const selection = await select(plugin, path, text);

		await createFromSelection(plugin, selection);

		await vi.waitFor(() => expect(selection.editor.getValue()).toBe(link));
		expect(getFilePaths(plugin)).toEqual([notePath, path].sort());
		expect(getActivePath(plugin)).toBe(path);
	});

	it.each(['a*', 'a\\', 'a"', 'a/b', '<a', 'a>', 'a?', 'a|b', 'a:'])('refuses the name %s', async (text) => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		const selection = await select(plugin, 'Projects/Note.md', text);

		await createFromSelection(plugin, selection);

		expect(notices).toEqual([expect.stringContaining('cannot contain any of the following characters')]);
		expect(selection.editor.getValue()).toBe(text);
		expect(getFolderPaths(plugin)).toEqual(['Projects']);
	});

	it.each([
		['the name ends with a dot', 'Garden.', 'insideFolder', 'File name cannot end with a dot'],
		['the name has two lines', 'Garden\nShed', 'insideFolder', 'File name cannot contain a line break'],
		['the folder exists', 'Yard', 'insideFolder', 'Folder note already exists'],
		['the note exists', 'Plants', 'parentFolder', 'File already exists'],
		['the note exists as another file type', 'Map', 'parentFolder', 'File already exists'],
		['the note exists, with $& in its name', 'A $& B', 'parentFolder', 'File already exists'],
	] as const)('refuses if %s', async (__, text, storageLocation, notice) => {
		for (const folder of ['', 'Projects/']) {
			const names = ['A $& B.md', 'Map.canvas', 'Note.md', 'Plants.md', 'Yard/Tools.md'];
			const paths = names.map((name) => folder + name);
			const plugin = createCommandPlugin(
				Object.fromEntries(paths.map((path) => [path, ''])), { storageLocation },
			);
			const folderPaths = getFolderPaths(plugin);
			const selection = await select(plugin, `${folder}Note.md`, text);

			await createFromSelection(plugin, selection);

			expect(notices.splice(0)).toEqual([notice]);
			expect(selection.editor.getValue()).toBe(text);
			expect(getFilePaths(plugin)).toEqual(paths);
			expect(getFolderPaths(plugin)).toEqual(folderPaths);
		}
	});

	it.each([
		['refuses if the note exists', 'P/_Garden.md', ['File already exists'], ['P']],
		['ignores a note with the name of the folder', 'P/Garden.md', [], ['P', 'P/Garden']],
	])('%s, with a name of its own next to the folder', async (__, path, expectedNotices, folderPaths) => {
		const plugin = createCommandPlugin(
			{ [path]: 'Old', 'P/Note.md': '' },
			{ folderNoteName: '_{{folder_name}}', storageLocation: 'parentFolder' },
		);
		const { editor, view } = await select(plugin, 'P/Note.md', 'Garden');

		await createFromSelection(plugin, { editor, view });

		await vi.waitFor(() => expect(getFolderPaths(plugin)).toEqual(folderPaths));
		expect(notices).toEqual(expectedNotices);
		await vi.waitFor(() => expect(editor.getValue()).toBe(expectedNotices.length ? 'Garden' : '[[_Garden]]'));
		expect(await plugin.app.vault.read(plugin.app.vault.getFileByPath(path)!)).toBe('Old');
	});

	it('creates the note only once if new folders get one by themselves', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		autoCreate(plugin);
		const selection = await select(plugin, 'Projects/Note.md', 'Garden');
		const create = vi.spyOn(plugin.app.vault, 'create');

		await createFromSelection(plugin, selection);

		await vi.waitFor(() => expect(selection.editor.getValue()).toBe('[[Garden|Garden]]'));
		expect(create).toHaveBeenCalledOnce();
	});

	it('says why it failed, and leaves the text as it is', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		const selection = await select(plugin, 'Projects/Note.md', 'Garden');
		vi.spyOn(plugin.app.vault, 'createFolder').mockRejectedValue(new Error('No space left'));
		vi.spyOn(console, 'error').mockReturnValue(undefined);

		await createFromSelection(plugin, selection);

		await vi.waitFor(() => expect(notices).toEqual(['Could not create the folder note: No space left']));
		expect(selection.editor.getValue()).toBe('Garden');
	});

	it('creates the folder of a note stored next to it', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' }, { storageLocation: 'parentFolder' });

		await createFromSelection(plugin, await select(plugin, 'Projects/Note.md', 'Garden'));

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Projects/Garden.md', 'Projects/Note.md']));
		expect(getFolderPaths(plugin)).toEqual(['Projects', 'Projects/Garden']);
	});
});

describe('creating a folder note from the selected text', () => {
	const ID = 'create-folder-note-from-selected-text';

	it('is not offered without a selection', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		const { editor, view } = await select(plugin, 'Projects/Note.md', '  ');

		expect(getCommand(plugin, ID).editorCheckCallback!(true, editor, view)).toBe(false);
		expect(openEditorMenu(plugin, { editor, view }).titles).toEqual([]);
	});

	it('does nothing in an editor without a file', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		const { editor, view } = await select(plugin, 'Projects/Note.md', 'Garden');
		const fileless = { app: view.app, file: null } as unknown as MarkdownView;

		expect(getCommand(plugin, ID).editorCheckCallback!(true, editor, fileless)).toBe(false);
		await openEditorMenu(plugin, { editor, view: fileless }).click(MAKE_FOLDER);

		expect(getFolderPaths(plugin)).toEqual(['Projects']);
		expect(editor.getValue()).toBe('Garden');
	});

	it('changes nothing while Obsidian only asks whether it is available', async () => {
		const plugin = createCommandPlugin({ 'Projects/Note.md': '' });
		const { editor, view } = await select(plugin, 'Projects/Note.md', 'Garden');

		getCommand(plugin, ID).editorCheckCallback!(true, editor, view);

		expect(editor.getValue()).toBe('Garden');
		expect(getFolderPaths(plugin)).toEqual(['Projects']);
	});
});

describe('the menu of a file', () => {
	const files = {
		'Garden/Garden.md': '', 'Garden/Plants.md': 'My plants', 'Yard/Tools.md': '', 'Loose.md': '',
	};

	it('offers to make it the folder note of its folder', async () => {
		const plugin = createCommandPlugin(files);
		const menu = openFileMenu(plugin, 'Yard/Tools.md');

		expect(menu.titles).toEqual([MAKE_FOLDER, 'Turn into folder note for Yard']);
		await menu.click('Turn into folder note for Yard');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toContain('Yard/Yard.md'));
		expect(getFilePaths(plugin)).not.toContain('Yard/Tools.md');
	});

	it('has only the first item for a file at the root of the vault', () => {
		expect(openFileMenu(createCommandPlugin(files), 'Loose.md').titles).toEqual([MAKE_FOLDER]);
	});

	it.each([
		['insideFolder', '{{folder_name}}', 'Garden/Garden.md'],
		['parentFolder', '{{folder_name}}', 'Garden.md'],
		['parentFolder', '_{{folder_name}}', 'Projects/_Garden.md'],
	] as const)('has no items for a folder note in %s storage, named %s', (
		storageLocation, folderNoteName, notePath,
	) => {
		const plugin = createCommandPlugin(
			{ [notePath]: '', 'Garden/Plants.md': '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation, folderNoteName },
		);

		expect(openFileMenu(plugin, notePath).topTitles).toEqual([]);
	});

	it.each([
		// A folder with the name of the note, and another file that is its folder note.
		['Projects/Garden.canvas', '{{folder_name}}', 'Garden'],
		// No folder with the name of the note.
		['Projects/Yard.md', '{{folder_name}}', 'Projects'],
		// Not a name that a folder note can have.
		['Projects/Garden.canvas', '_{{folder_name}}', 'Projects'],
	])('offers to make %s, with folder notes named %s next to their folders, the one of %s', (
		path, folderNoteName, folderName,
	) => {
		const plugin = createCommandPlugin(
			{ [path]: '', 'Projects/Garden.md': '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder', folderNoteName },
		);

		expect(openFileMenu(plugin, path).titles).toContain(`Turn into folder note for ${folderName}`);
	});

	it('offers to attach a detached folder note again', () => {
		const plugin = createCommandPlugin(files);
		detachFolderNote(plugin, plugin.app.vault.getFileByPath('Garden/Garden.md')!);

		expect(openFileMenu(plugin, 'Garden/Garden.md').titles).toContain('Turn into folder note for Garden');
	});
});

describe('the menu of a folder', () => {
	const files = { 'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Yard/Tools.md': '' };
	const EXCLUDE = 'Exclude folder from folder notes';
	const NOTE_ACTIONS = ['Delete folder note', 'Open folder note', 'Detach folder note', 'Copy Obsidian URL'];

	it.each([
		['Create Markdown folder note', 'Yard/Yard.md'],
		['Create canvas folder note', 'Yard/Yard.canvas'],
		['Create base folder note', 'Yard/Yard.base'],
	])('has an item that creates a folder note and opens it: %s', async (title, notePath) => {
		const plugin = createCommandPlugin(files);
		const menu = openFileMenu(plugin, 'Yard');

		expect(menu.titles).toEqual([
			EXCLUDE, 'Create Markdown folder note', 'Create canvas folder note', 'Create base folder note',
		]);
		await menu.click(title);

		await vi.waitFor(() => expect(getActivePath(plugin)).toBe(notePath));
	});

	it('has items for the folder note', async () => {
		const plugin = createCommandPlugin(files, { hideFolderNote: false });
		const copyObsidianUrl = vi.fn();
		Object.assign(plugin.app, { copyObsidianUrl });
		const menu = openFileMenu(plugin, 'Garden');

		expect(menu.titles).toEqual([EXCLUDE, ...NOTE_ACTIONS]);
		await menu.click('Copy Obsidian URL');
		expect(copyObsidianUrl).toHaveBeenCalledExactlyOnceWith(
			plugin.app.vault.getFileByPath('Garden/Garden.md'),
		);
		await menu.click('Open folder note');
		await vi.waitFor(() => expect(getActivePath(plugin)).toBe('Garden/Garden.md'));
		await menu.click('Delete folder note');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Yard/Tools.md']));
	});

	it('can detach the folder note, and attach it again', async () => {
		const plugin = createCommandPlugin(files);
		await openFileMenu(plugin, 'Garden').click('Detach folder note');
		expect(plugin.settings.excludeFolders).toMatchObject([{ path: 'Garden', detached: true }]);

		const menu = openFileMenu(plugin, 'Garden');
		expect(menu.titles).toEqual(['Remove folder from detached folders']);
		await menu.click('Remove folder from detached folders');

		expect(plugin.settings.excludeFolders).toEqual([]);
		expect(openFileMenu(plugin, 'Garden').titles).toEqual(expect.arrayContaining(NOTE_ACTIONS));
	});

	it('can show a hidden folder note, and hide it again', async () => {
		const SHOW = 'Show folder note in explorer';
		const HIDE = 'Hide folder note in explorer';
		const plugin = createCommandPlugin(files);
		const explorer = createFileExplorer(plugin);

		const menu = openFileMenu(plugin, 'Garden');
		expect(menu.titles).toEqual([EXCLUDE, ...NOTE_ACTIONS, SHOW]);
		await menu.click(SHOW);
		expect(explorer.getParentClasses('Garden')).toContain('show-folder-note-in-explorer');

		const menuOfShown = openFileMenu(plugin, 'Garden');
		expect(menuOfShown.titles).toEqual([EXCLUDE, ...NOTE_ACTIONS, HIDE]);
		await menuOfShown.click(HIDE);
		expect(explorer.getParentClasses('Garden')).not.toContain('show-folder-note-in-explorer');
		expect(openFileMenu(plugin, 'Garden').titles).toContain(SHOW);
	});

	it('can exclude the folder, and include it again', async () => {
		const plugin = createCommandPlugin(files);
		exclude(plugin, 'Yard');
		const saveSettings = vi.spyOn(plugin, 'saveSettings');
		await openFileMenu(plugin, 'Garden').click(EXCLUDE);
		expect(plugin.settings.excludeFolders).toMatchObject([
			{ path: 'Yard', position: 0 }, { path: 'Garden', position: 1 },
		]);

		const menu = openFileMenu(plugin, 'Garden');
		expect(menu.titles).toEqual(['Remove folder from excluded folders']);
		await menu.click('Remove folder from excluded folders');

		expect(plugin.settings.excludeFolders.map(({ path }) => path)).toEqual(['Yard']);
		// Each time with the marks in the file explorer.
		expect(saveSettings.mock.calls).toEqual([[true], [true]]);
		expect(notices).toEqual([
			'Successfully excluded folder from folder notes',
			'Successfully removed folder from excluded folders',
		]);
	});

	it.each([
		['its parent folder', 'P', (plugin: FolderNotesPlugin): void => void exclude(plugin, 'P', { subFolders: true })],
		['a pattern', 'Gard*', (plugin: FolderNotesPlugin): void => {
			plugin.settings.excludeFolders.push(new ExcludePattern('Gard*', 0, undefined, plugin));
		}],
	])('says that the folder is still excluded by %s', async (_, rule, addRule) => {
		const plugin = createCommandPlugin({ 'P/Garden/Plants.md': '' });
		addRule(plugin);
		exclude(plugin, 'P/Garden');
		const detached = exclude(plugin, 'P/Garden', { detached: true, hideInSettings: true });
		const rules = [plugin.settings.excludeFolders[0], detached];

		await openFileMenu(plugin, 'P/Garden').click('Remove folder from excluded folders');

		expect(notices).toEqual([
			`The folder is still excluded by "${rule}". You can change this in the settings.`,
		]);
		expect(plugin.settings.excludeFolders).toEqual(rules);
	});

	it.each([true, false])('is empty for the root of the vault, with a submenu: %s', (useSubmenus) => {
		const plugin = createCommandPlugin(files, { useSubmenus });

		expect(openFileMenu(plugin, '/').topTitles).toEqual([]);
	});

	it('keeps the folder note detached if the folder is no longer excluded', async () => {
		const plugin = createCommandPlugin(files);
		exclude(plugin, 'Garden');
		exclude(plugin, 'Garden', { detached: true });

		await openFileMenu(plugin, 'Garden').click('Remove folder from excluded folders');

		expect(plugin.settings.excludeFolders).toMatchObject([{ path: 'Garden', detached: true }]);
	});

	it.each([
		[true, ['Folder note commands']],
		[false, [EXCLUDE, 'Create Markdown folder note']],
	])('uses a submenu if the setting is on: %s', (useSubmenus, topTitles) => {
		const plugin = createCommandPlugin(files, { useSubmenus, supportedFileTypes: ['md'] });

		const menu = openFileMenu(plugin, 'Yard');

		expect(menu.topTitles).toEqual(topTitles);
		expect(menu.titles).toEqual([EXCLUDE, 'Create Markdown folder note']);
	});
});
