import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileView, Modal, type TFile, type TFolder, type WorkspaceLeaf } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import type FolderNotesPlugin from '../../src/main';
import {
	createFolderNote, deleteFolderNote, detachFolderNote, extractFolderName, getFolder, getFolderNote,
	getFolderNoteFolder, openFolderNote, turnIntoFolderNote,
} from '../../src/functions/folderNoteFunctions';
import {
	refreshAllFolderStyles, showFolderNoteInFileExplorer,
} from '../../src/functions/styleFunctions';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { handleRename } from '../../src/events/handleRename';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';

const EXCALIDRAW_MARK = '==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this activeDocument. ⚠==';

function getFile(plugin: FolderNotesPlugin, path: string): TFile {
	return plugin.app.vault.getFileByPath(path)!;
}

function getFolderByPath(plugin: FolderNotesPlugin, path: string): TFolder {
	return plugin.app.vault.getFolderByPath(path)!;
}

async function readFile(plugin: FolderNotesPlugin, path: string): Promise<string> {
	return plugin.app.vault.read(getFile(plugin, path));
}

function getActivePath(plugin: FolderNotesPlugin): string | undefined {
	return plugin.app.workspace.getActiveFile()?.path;
}

async function openInNewTab(plugin: FolderNotesPlugin, path: string): Promise<WorkspaceLeaf> {
	const leaf = plugin.app.workspace.getLeaf('tab');
	await leaf.openFile(getFile(plugin, path));
	return leaf;
}

/** Reacts to renames, as the plugin does in Obsidian. */
function watchRenames(plugin: FolderNotesPlugin): void {
	plugin.app.vault.on('rename', (file, oldPath) => handleRename(file, oldPath, plugin));
}

/** Installs community plugins, by their id. */
function installPlugins(plugin: FolderNotesPlugin, plugins: Record<string, object> = {}): void {
	Object.assign(plugin.app, {
		internalPlugins: { plugins: {} },
		plugins: { plugins, enabledPlugins: new Set(Object.keys(plugins)) },
	});
}

/** Returns a list that gets the text of every dialog that opens. */
function watchDialogs(): string[] {
	const texts: string[] = [];
	const { open } = Modal.prototype;
	vi.spyOn(Modal.prototype, 'open').mockImplementation(function (this: Modal) {
		open.call(this);
		texts.push(this.contentEl.textContent);
	});
	return texts;
}

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('getFolderNote', () => {
	it.each([
		['insideFolder', 'Projects/Garden/Garden.md'],
		['parentFolder', 'Projects/Garden.md'],
	] as const)('finds the note stored in %s', (storageLocation, notePath) => {
		const plugin = createPlugin({
			[notePath]: '',
			'Projects/Garden/Plants.md': '',
		}, { storageLocation });

		expect(getFolderNote(plugin, 'Projects/Garden')?.path).toBe(notePath);
	});

	it('finds the note of a folder at the vault root in parentFolder storage', () => {
		const plugin = createPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder' },
		);

		expect(getFolderNote(plugin, 'Garden')?.path).toBe('Garden.md');
	});

	it.each([
		['{{folder_name}}', 'Garden/Garden.md'],
		['_{{folder_name}}', 'Garden/_Garden.md'],
		['{{folder_name}} note', 'Garden/Garden note.md'],
		['index', 'Garden/index.md'],
	])('uses the name template %s', (folderNoteName, notePath) => {
		const plugin = createPlugin({ [notePath]: '' }, { folderNoteName });

		expect(getFolderNote(plugin, 'Garden')?.path).toBe(notePath);
	});

	it.each([
		['insideFolder', 'A $& B/A $& B.md'],
		['parentFolder', 'A $& B.md'],
	] as const)('finds the note of a folder with $& in its name in %s storage', (storageLocation, notePath) => {
		const plugin = createPlugin({ [notePath]: '', 'A $& B/Plants.md': '' }, { storageLocation });

		expect(getFolderNote(plugin, 'A $& B')?.path).toBe(notePath);
	});

	it('returns null for a folder without a note', () => {
		const plugin = createPlugin({ 'Garden/Plants.md': '' });

		expect(getFolderNote(plugin, 'Garden')).toBeNull();
	});

	it('returns null without a folder, also if a file has the fixed name', () => {
		const plugin = createPlugin({ 'index.md': '' }, { folderNoteName: 'index' });

		expect(getFolderNote(plugin, '')).toBeNull();
	});

	it('prefers the default file type over the other supported ones', () => {
		const files = { 'Garden/Garden.md': '', 'Garden/Garden.canvas': '{}' };

		expect(getFolderNote(createPlugin(files), 'Garden')?.path).toBe('Garden/Garden.md');
		expect(getFolderNote(createPlugin(files, { folderNoteType: '.canvas' }), 'Garden')?.path)
			.toBe('Garden/Garden.canvas');
	});

	it('ignores a file type that is not supported', () => {
		const plugin = createPlugin({ 'Garden/Garden.canvas': '{}' }, { supportedFileTypes: ['md'] });

		expect(getFolderNote(plugin, 'Garden')).toBeNull();
	});

	it('finds a note stored as a raw .excalidraw file (#345)', () => {
		const plugin = createPlugin(
			{ 'Garden/Garden.excalidraw': '' },
			{ supportedFileTypes: ['md', 'excalidraw'] },
		);

		expect(getFolderNote(plugin, 'Garden')?.path).toBe('Garden/Garden.excalidraw');
	});
});

describe('getFolder', () => {
	it.each([
		['insideFolder', '{{folder_name}}', 'Projects/Garden/Garden.md'],
		['insideFolder', 'index', 'Projects/Garden/index.md'],
		['parentFolder', '{{folder_name}}', 'Projects/Garden.md'],
		['parentFolder', '_{{folder_name}}', 'Projects/_Garden.md'],
	] as const)('finds the folder in %s storage with the name %s', (
		storageLocation, folderNoteName, notePath,
	) => {
		const plugin = createPlugin(
			{ [notePath]: '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation, folderNoteName },
		);
		const note = plugin.app.vault.getFileByPath(notePath);

		expect(getFolder(plugin, note!)?.path).toBe('Projects/Garden');
	});

	it('finds nothing for a name that is not a folder note name', () => {
		const plugin = createPlugin({ 'Garden/Rose.md': '' }, { folderNoteName: '{{folder_name}} note' });

		expect(getFolder(plugin, getFile(plugin, 'Garden/Rose.md'))).toBeNull();
	});
});

describe('extractFolderName', () => {
	it.each([
		['{{folder_name}}', 'Garden', 'Garden'],
		['_{{folder_name}}', '_Garden', 'Garden'],
		['_{{folder_name}}', 'Garden', null],
		['{{folder_name}} note', 'Garden note', 'Garden'],
		['{{folder_name}} note', 'Garden', null],
		['({{folder_name}})', '(Garden)', 'Garden'],
		['x {{folder_name}} note', 'x My note book note', 'My note book'],
		['index', 'index', null],
		['', 'Garden', null],
	])('with the template %s, %s gives %s', (template, fileName, folderName) => {
		expect(extractFolderName(template, fileName)).toBe(folderName);
	});
});

describe('createFolderNote', () => {
	it.each([
		['insideFolder', 'Projects/Garden/Garden.md'],
		['parentFolder', 'Projects/Garden.md'],
	] as const)('creates the note in %s', async (storageLocation, notePath) => {
		const plugin = createPlugin({ 'Projects/Garden/': '' }, { storageLocation });

		await createFolderNote(plugin, 'Projects/Garden', false);

		expect(getFilePaths(plugin)).toEqual([notePath]);
	});

	it('creates a canvas with valid content', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { folderNoteType: '.canvas' });

		await createFolderNote(plugin, 'Garden', false);

		const note = plugin.app.vault.getFileByPath('Garden/Garden.canvas');
		expect(await plugin.app.vault.read(note!)).toBe('{}');
	});

	it('fills the note from a template of the same type', async () => {
		const plugin = createPlugin(
			{ 'Garden/': '', 'Yard/': '', 'Template.canvas': '{"nodes":[]}' },
			{ templatePath: 'Template.canvas' },
		);
		installPlugins(plugin);

		await createFolderNote(plugin, 'Garden', false, '.canvas');
		await createFolderNote(plugin, 'Yard', false, '.md');

		expect(await readFile(plugin, 'Garden/Garden.canvas')).toBe('{"nodes":[]}');
		expect(await readFile(plugin, 'Yard/Yard.md')).toBe('');
	});

	it('creates an empty note if the template is gone', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { templatePath: 'Template.base' });
		installPlugins(plugin);

		await createFolderNote(plugin, 'Garden', false, '.base');

		expect(await readFile(plugin, 'Garden/Garden.base')).toBe('');
	});

	it('leaves the template of a Markdown note to Templater', async () => {
		const plugin = createPlugin(
			{ 'Garden/': '', 'Template.md': '<% tp.file.title %>' }, { templatePath: 'Template.md' },
		);
		const writeTemplate = vi.fn().mockResolvedValue(undefined);
		installPlugins(plugin, {
			'templater-obsidian': { templater: { write_template_to_file: writeTemplate } },
		});

		await createFolderNote(plugin, 'Garden', false);

		const note = getFile(plugin, 'Garden/Garden.md');
		await vi.waitFor(() => {
			expect(writeTemplate).toHaveBeenCalledExactlyOnceWith(getFile(plugin, 'Template.md'), note);
		});
		expect(await plugin.app.vault.read(note)).toBe('');
	});

	it('copies a template that is not a text file byte by byte', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { templatePath: 'Template.pdf' });
		installPlugins(plugin);
		// Not valid as UTF-8, so reading it as text would change it.
		const bytes = [37, 80, 68, 70, 0, 255, 254, 128];
		await plugin.app.vault.createBinary('Template.pdf', new Uint8Array(bytes).buffer);

		const create = vi.spyOn(plugin.app.vault, 'create');
		await createFolderNote(plugin, 'Garden', true, '.pdf');

		const content = await plugin.app.vault.readBinary(getFile(plugin, 'Garden/Garden.pdf'));
		expect([...new Uint8Array(content)]).toEqual(bytes);
		expect(create).not.toHaveBeenCalled();
	});

	it('opens a folder note that exists already and does not change it', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'My plants', 'Garden/Plants.md': '' });

		await createFolderNote(plugin, 'Garden', true, '.md');

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants.md']);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('My plants');
		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
	});

	it('highlights the folder if its note is open already', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Yard/Yard.md': '' });
		const explorer = createFileExplorer(plugin);
		await openInNewTab(plugin, 'Yard/Yard.md');
		await createFolderNote(plugin, 'Yard', true, '.md');
		expect(explorer.getClasses('Yard')).toContain('fn-is-active');
		await openInNewTab(plugin, 'Garden/Garden.md');

		await createFolderNote(plugin, 'Garden', true, '.md');

		expect(explorer.getClasses('Garden')).toContain('fn-is-active');
		expect(explorer.getClasses('Yard')).not.toContain('fn-is-active');
	});

	it('attaches a detached note to its folder again', async () => {
		const plugin = createPlugin({
			'Garden/Garden.md': 'My plants', 'Garden/Garden (1).md': 'Another note', 'Yard/Yard.md': '',
		});
		const explorer = createFileExplorer(plugin);
		detachFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));
		detachFolderNote(plugin, getFile(plugin, 'Yard/Yard.md'));

		await createFolderNote(plugin, 'Garden', false, '.md');

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden (1).md', 'Garden/Garden.md', 'Yard/Yard.md']);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('My plants');
		expect(await readFile(plugin, 'Garden/Garden (1).md')).toBe('Another note');
		expect(plugin.settings.excludeFolders.map(({ path }) => path)).toEqual(['Yard']);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Garden/Garden.md')).toContain('is-folder-note');
	});

	it.each(['.canvas', undefined])('does not turn a folder note into another file type: %s', async (extension) => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'My plants' }, { folderNoteType: '.canvas' });
		const explorer = createFileExplorer(plugin);

		await createFolderNote(plugin, 'Garden', true, extension);

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('My plants');
		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(explorer.getClasses('Garden/Garden.md')).toContain('is-folder-note');
	});

	it('does not fill a folder note from a template of another file type', async () => {
		const plugin = createPlugin(
			{ 'Garden/Garden.md': '', 'Template.canvas': '{"nodes":[]}' }, { templatePath: 'Template.canvas' },
		);
		installPlugins(plugin);

		await createFolderNote(plugin, 'Garden', false, '.canvas');
		await new Promise((resolve) => window.setTimeout(resolve));

		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('');
	});

	it('keeps a detached note of another file type under another name', async () => {
		const plugin = createPlugin({
			'Garden/Garden.md': 'My plants', 'Garden/Garden (1).md': 'Another note',
		});
		watchRenames(plugin);
		detachFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		await createFolderNote(plugin, 'Garden', false, '.canvas');

		expect(getFilePaths(plugin)).toEqual([
			'Garden/Garden (1).md', 'Garden/Garden (2).md', 'Garden/Garden.canvas',
		]);
		expect(await readFile(plugin, 'Garden/Garden (2).md')).toBe('My plants');
		expect(await readFile(plugin, 'Garden/Garden.canvas')).toBe('');
		expect(plugin.settings.excludeFolders).toEqual([]);
	});

	it.each(['md', 'excalidraw'])('attaches a detached drawing again: .%s', async (fileType) => {
		const notePath = `Garden/Garden.${fileType}`;
		const plugin = createPlugin(
			{ [notePath]: 'My drawing' }, { supportedFileTypes: ['md', 'excalidraw'] },
		);
		detachFolderNote(plugin, getFile(plugin, notePath));

		await createFolderNote(plugin, 'Garden', false, '.excalidraw');

		expect(getFilePaths(plugin)).toEqual([notePath]);
		expect(await readFile(plugin, notePath)).toBe('My drawing');
		expect(plugin.settings.excludeFolders).toEqual([]);
	});

	it('attaches a new folder note if the detached one got another name', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'My plants' });
		const explorer = createFileExplorer(plugin);
		detachFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));
		await plugin.app.vault.rename(getFile(plugin, 'Garden/Garden.md'), 'Garden/Old.md');

		await createFolderNote(plugin, 'Garden', false);

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Old.md']);
		expect(plugin.settings.excludeFolders).toEqual([]);
		refreshAllFolderStyles(plugin);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
	});

	it('moves a given note even if the folder was detached', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Garden.md': 'My plants' });
		plugin.settings.excludeFolders.push(
			Object.assign(new ExcludedFolder('Garden', 0, undefined, plugin), { detached: true }),
		);

		await createFolderNote(plugin, 'Garden', false, '.md', false, getFile(plugin, 'Garden.md'));

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		expect(plugin.settings.excludeFolders).toEqual([]);
	});

	it('marks the folder, and the note once the file explorer shows it', async () => {
		vi.useFakeTimers();
		const plugin = createPlugin({ 'Garden/Plants.md': '', 'Yard/Tools.md': '' });
		const explorer = createFileExplorer(plugin);

		await createFolderNote(plugin, 'Garden', false);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Yard')).not.toContain('has-folder-note');

		// Obsidian adds the element of a new file a moment later.
		await vi.advanceTimersByTimeAsync(1000);
		const updated = createFileExplorer(plugin);
		await vi.advanceTimersByTimeAsync(1000);
		expect(updated.getClasses('Garden/Garden.md')).toContain('is-folder-note');
	});

	it('gives up on marking a note that the file explorer never shows', async () => {
		vi.useFakeTimers();
		const plugin = createPlugin({ 'Garden/Plants.md': '' });
		createFileExplorer(plugin);

		await createFolderNote(plugin, 'Garden', false);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(vi.getTimerCount()).toBe(0);
	});

	it('asks for the file type if it is not fixed, with one dialog at a time', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { folderNoteType: '.ask' });
		const open = vi.spyOn(Modal.prototype, 'open').mockReturnValue(undefined);

		await createFolderNote(plugin, 'Garden', false);
		await createFolderNote(plugin, 'Garden', false);

		expect(open).toHaveBeenCalledOnce();
		expect(getFilePaths(plugin)).toEqual([]);
	});
});

describe('createFolderNote for Excalidraw', () => {
	function createDrawingPlugin(...args: Parameters<typeof createPlugin>): {
		plugin: FolderNotesPlugin;
		openDrawing: ReturnType<typeof vi.fn>;
	} {
		const plugin = createPlugin(...args);
		const openDrawing = vi.fn();
		installPlugins(plugin, {
			'obsidian-excalidraw-plugin': { getBlankDrawing: async () => 'a blank drawing', openDrawing },
		});
		return { plugin, openDrawing };
	}

	it.each([
		['by default', '.excalidraw', undefined],
		['when asked for', '.md', '.excalidraw'],
	] as const)('creates a blank drawing as a markdown file and opens it, %s', async (
		_, folderNoteType, extension,
	) => {
		const { plugin, openDrawing } = createDrawingPlugin({ 'Garden/': '' }, { folderNoteType });

		await createFolderNote(plugin, 'Garden', true, extension);

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('a blank drawing');
		await vi.waitFor(() => {
			expect(openDrawing).toHaveBeenCalledExactlyOnceWith(getFile(plugin, 'Garden/Garden.md'));
		});
	});

	it.each([
		['uses a template that is a drawing', EXCALIDRAW_MARK, EXCALIDRAW_MARK],
		['does not use a template that is a text', '# Folder', 'a blank drawing'],
	])('%s', async (_, template, content) => {
		const { plugin } = createDrawingPlugin(
			{ 'Garden/': '', 'Template.md': template },
			{ folderNoteType: '.excalidraw', templatePath: 'Template.md' },
		);

		await createFolderNote(plugin, 'Garden', false);

		expect(await readFile(plugin, 'Garden/Garden.md')).toBe(content);
	});

	it('does not open another note as a drawing', async () => {
		const { plugin, openDrawing } = createDrawingPlugin({ 'Garden/': '' });

		await createFolderNote(plugin, 'Garden', true);

		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(openDrawing).not.toHaveBeenCalled();
	});

	it('creates an empty note without the Excalidraw plugin', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { folderNoteType: '.excalidraw' });
		installPlugins(plugin);

		await createFolderNote(plugin, 'Garden', true);

		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('');
		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
	});
});

describe('turnIntoFolderNote', () => {
	it.each([
		['insideFolder', 'Projects/Garden/Garden.md'],
		['parentFolder', 'Projects/Garden.md'],
	] as const)('moves the note to its place in %s storage and marks both', async (
		storageLocation, notePath,
	) => {
		const plugin = createPlugin({ 'Projects/Garden/Plants.md': 'My plants' }, { storageLocation });
		const explorer = createFileExplorer(plugin);

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Projects/Garden/Plants.md'), getFolderByPath(plugin, 'Projects/Garden'),
		);

		expect(getFilePaths(plugin)).toEqual([notePath]);
		expect(await readFile(plugin, notePath)).toBe('My plants');
		expect(explorer.getClasses('Projects/Garden')).toEqual(
			expect.arrayContaining(['has-folder-note', 'fn-is-active']),
		);
		expect(explorer.getClasses(notePath)).toContain('is-folder-note');
	});

	it('highlights only the folder of the new folder note', async () => {
		const plugin = createPlugin({ 'Garden/Plants.md': '', 'Yard/Tools.md': '' });
		const explorer = createFileExplorer(plugin);
		await turnIntoFolderNote(plugin, getFile(plugin, 'Yard/Tools.md'), getFolderByPath(plugin, 'Yard'));

		await turnIntoFolderNote(plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'));

		expect(explorer.getClasses('Garden')).toContain('fn-is-active');
		expect(explorer.getClasses('Yard')).not.toContain('fn-is-active');
	});

	it('asks before it replaces a folder note', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		const dialogs = watchDialogs();

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'),
			getFile(plugin, 'Garden/Garden.md'),
		);

		expect(dialogs).toEqual([expect.stringContaining('A folder note for this folder already exists')]);
		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants.md']);
	});

	it.each([
		['after the dialog', true, true],
		['without a dialog if the setting is off', false, false],
	])('keeps the old folder note under another name, %s', async (
		_, showRenameConfirmation, skipConfirmation,
	) => {
		const plugin = createPlugin(
			{ 'Garden/Garden.md': 'Old', 'Garden/Plants.md': 'New' }, { showRenameConfirmation },
		);
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(plugin);
		const dialogs = watchDialogs();

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'),
			getFile(plugin, 'Garden/Garden.md'), skipConfirmation,
		);

		const [oldNote, newNote] = getFilePaths(plugin);
		expect(oldNote).toMatch(/^Garden\/Garden \(\d+\)\.md$/);
		expect(newNote).toBe('Garden/Garden.md');
		expect(await readFile(plugin, oldNote)).toBe('Old');
		expect(await readFile(plugin, newNote)).toBe('New');
		expect(dialogs).toEqual([]);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses(oldNote)).not.toContain('is-folder-note');
	});

	it.each([
		['Garden/Garden.canvas', 'Garden/Plants.md', 'md', 'canvas'],
		['Garden/Garden.md', 'Garden/Plants.canvas', 'canvas', 'md'],
	])('keeps the file type of the old folder note: %s', async (oldPath, newPath, newType, oldType) => {
		const plugin = createPlugin({ [oldPath]: 'Old', [newPath]: 'New' });

		await turnIntoFolderNote(
			plugin, getFile(plugin, newPath), getFolderByPath(plugin, 'Garden'), getFile(plugin, oldPath), true,
		);

		const oldNote = getFilePaths(plugin).find((path) => path.includes('('))!;
		expect(oldNote).toMatch(new RegExp(`^Garden/Garden \\(\\d+\\)\\.${oldType}$`));
		expect(await readFile(plugin, oldNote)).toBe('Old');
		expect(await readFile(plugin, `Garden/Garden.${newType}`)).toBe('New');
	});

	it.each([
		['is not excluded', undefined],
		['is excluded with the name sync on', false],
		['is excluded with the name sync off', true],
	])('keeps the folder and its settings if it %s', async (_, disableSync) => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'Old', 'Garden/Plants.md': 'New' });
		if (disableSync !== undefined) {
			const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
			plugin.settings.excludeFolders.push(Object.assign(excluded, { disableSync }));
		}
		const excludedBefore = structuredClone(plugin.settings.excludeFolders);
		watchRenames(plugin);

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'),
			getFile(plugin, 'Garden/Garden.md'), true,
		);

		expect(getFilePaths(plugin)).toEqual([
			expect.stringMatching(/^Garden\/Garden \(\d+\)\.md$/), 'Garden/Garden.md',
		]);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('New');
		expect(plugin.settings.excludeFolders).toEqual(excludedBefore);
	});

	it('syncs the names again after the old folder note was renamed', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'Old', 'Garden/Plants.md': 'New' });
		const oldNote = getFile(plugin, 'Garden/Garden.md');
		watchRenames(plugin);
		const folder = getFolderByPath(plugin, 'Garden');
		await turnIntoFolderNote(plugin, getFile(plugin, 'Garden/Plants.md'), folder, oldNote, true);
		await turnIntoFolderNote(plugin, oldNote, folder, getFile(plugin, 'Garden/Garden.md'), true);

		await plugin.app.fileManager.renameFile(oldNote, 'Garden/Yard.md');

		await vi.waitFor(() => expect(folder.path).toBe('Yard'));
	});

	it('attaches a detached note again', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'My plants' });
		const explorer = createFileExplorer(plugin);
		const note = getFile(plugin, 'Garden/Garden.md');
		detachFolderNote(plugin, note);

		await turnIntoFolderNote(plugin, note, getFolderByPath(plugin, 'Garden'), note);

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
		expect(plugin.settings.excludeFolders).toEqual([]);
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Garden/Garden.md')).toContain('is-folder-note');
	});

	it('marks the note of a folder at the vault root in parentFolder storage', async () => {
		const plugin = createPlugin({ 'Garden/Plants.md': '' }, { storageLocation: 'parentFolder' });
		const explorer = createFileExplorer(plugin);

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'),
		);

		expect(getFilePaths(plugin)).toEqual(['Garden.md']);
		expect(explorer.getClasses('Garden.md')).toContain('is-folder-note');
	});

	it('replaces a detached note without a dialog and forgets that it was detached', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': 'Old', 'Garden/Plants.md': 'New' });
		detachFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));
		const dialogs = watchDialogs();

		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolderByPath(plugin, 'Garden'),
			getFile(plugin, 'Garden/Garden.md'),
		);

		expect(dialogs).toEqual([]);
		expect(await readFile(plugin, 'Garden/Garden.md')).toBe('New');
		expect(getFilePaths(plugin)).toHaveLength(2);
		await vi.waitFor(() => {
			expect(plugin.settings.excludeFolders.filter(({ detached }) => detached)).toEqual([]);
		});
	});
});

describe('detachFolderNote', () => {
	it('takes the marks off and remembers which note was detached', () => {
		const plugin = createPlugin({
			'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Yard/Yard.md': '',
		});
		// The settings for a folder that the user excludes must not matter here.
		plugin.settings.excludeFolderDefaultSettings.disableSync = false;
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(plugin);
		expect(explorer.getClasses('Garden/Garden.md')).toContain('is-folder-note');

		detachFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(explorer.getClasses('Garden/Garden.md')).not.toContain('is-folder-note');
		expect(explorer.getClasses('Yard')).toContain('has-folder-note');
		expect(plugin.settings.excludeFolders).toEqual([expect.objectContaining({
			path: 'Garden',
			detached: true,
			detachedFilePath: 'Garden/Garden.md',
			disableFolderNote: true,
			disableSync: true,
			excludeFromFolderOverview: false,
			hideInSettings: true,
			showFolderNote: true,
			subFolders: false,
		})]);
	});

	it('does nothing for a note without a folder', () => {
		const plugin = createPlugin(
			{ 'Rose.md': '', 'Garden/Plants.md': '' }, { storageLocation: 'parentFolder' },
		);

		detachFolderNote(plugin, getFile(plugin, 'Rose.md'));

		expect(plugin.settings.excludeFolders).toEqual([]);
	});
});

describe('openFolderNote', () => {
	const files = { 'Garden/Garden.md': '', 'Yard/Yard.md': '' };

	/** Adds a view that shows files or, without navigation, a pane about a file. */
	function registerFileView(plugin: FolderNotesPlugin, type: string, navigation = true): void {
		class TestView extends FileView {
			navigation = navigation;

			getViewType(): string {
				return type;
			}
		}
		App.fromOriginalType__(plugin.app).viewRegistry.registerView(type, (leaf) => new TestView(leaf));
	}

	function countTabs(plugin: FolderNotesPlugin): number {
		return plugin.app.workspace.getLeavesOfType('markdown').length;
	}

	it.each([
		['the same tab', false, 1],
		['a new tab if the setting is on', true, 2],
	])('opens the note in %s', async (_, isNewTab, tabs) => {
		const plugin = createPlugin(files, { openInNewTab: isNewTab });
		await openInNewTab(plugin, 'Yard/Yard.md');

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(countTabs(plugin)).toBe(tabs);
	});

	it('opens a new tab for a click with the modifier key, also if the note is active', async () => {
		const plugin = createPlugin(files);
		await openInNewTab(plugin, 'Garden/Garden.md');
		const click = new MouseEvent('click', { ctrlKey: true, metaKey: true });

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), click);

		expect(countTabs(plugin)).toBe(2);
	});

	it('does nothing if the note is active already', async () => {
		const plugin = createPlugin(files, { openInNewTab: true });
		const leaf = await openInNewTab(plugin, 'Garden/Garden.md');
		const openFile = vi.spyOn(leaf, 'openFile');

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), new MouseEvent('click'));

		expect(countTabs(plugin)).toBe(1);
		expect(openFile).not.toHaveBeenCalled();
	});

	it.each([
		['goes to the tab that shows the note if the setting is on', true, 2],
		['opens the note in one more tab if the setting is off', false, 3],
	])('%s', async (_, focusExistingTab, tabs) => {
		const plugin = createPlugin(files, { openInNewTab: true, focusExistingTab });
		await openInNewTab(plugin, 'Garden/Garden.md');
		await openInNewTab(plugin, 'Yard/Yard.md');

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(countTabs(plugin)).toBe(tabs);
	});

	it.each(['canvas', 'base'])('goes to the tab that shows a .%s folder note', async (extension) => {
		const notePath = `Garden/Garden.${extension}`;
		const plugin = createPlugin(
			{ [notePath]: '', 'Yard/Yard.md': '' }, { openInNewTab: true, focusExistingTab: true },
		);
		registerFileView(plugin, extension);
		App.fromOriginalType__(plugin.app).viewRegistry.registerExtensions([extension], extension);
		const leaf = await openInNewTab(plugin, notePath);
		await openInNewTab(plugin, 'Yard/Yard.md');

		await openFolderNote(plugin, getFile(plugin, notePath));

		expect(plugin.app.workspace.activeLeaf === leaf).toBe(true);
		expect(plugin.app.workspace.getLeavesOfType(extension)).toHaveLength(1);
	});

	it('goes to a tab that Obsidian has not loaded since it started', async () => {
		const plugin = createPlugin(files, { openInNewTab: true, focusExistingTab: true });
		const leaf = await openInNewTab(plugin, 'Garden/Garden.md');
		await openInNewTab(plugin, 'Yard/Yard.md');
		// Until it is loaded, such a tab has a placeholder for its view.
		const { view } = leaf;
		const viewState = leaf.getViewState();
		leaf.view = { navigation: false } as never;
		vi.spyOn(leaf, 'getViewState').mockReturnValue(viewState);
		vi.spyOn(leaf, 'loadIfDeferred').mockImplementation(async () => { leaf.view = view; });

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(plugin.app.workspace.activeLeaf === leaf).toBe(true);
		expect(countTabs(plugin)).toBe(2);
	});

	it('does not take a pane about the note, such as its outline, for the note', async () => {
		const plugin = createPlugin(files, { openInNewTab: true, focusExistingTab: true });
		registerFileView(plugin, 'outline', false);
		const outline = plugin.app.workspace.getLeaf('tab');
		await outline.setViewState({ type: 'outline', state: { file: 'Garden/Garden.md' } });
		expect((outline.view as FileView).file?.path).toBe('Garden/Garden.md');
		await openInNewTab(plugin, 'Yard/Yard.md');

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(plugin.app.workspace.activeLeaf === outline).toBe(false);
		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(countTabs(plugin)).toBe(2);
	});

	it('opens a new tab if no tab shows the note', async () => {
		const plugin = createPlugin(files, { openInNewTab: true, focusExistingTab: true });
		await openInNewTab(plugin, 'Yard/Yard.md');

		await openFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'));

		expect(getActivePath(plugin)).toBe('Garden/Garden.md');
		expect(countTabs(plugin)).toBe(2);
	});
});

describe('deleteFolderNote', () => {
	it('asks first', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		const dialogs = watchDialogs();

		await deleteFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), true);

		expect(dialogs).toEqual([expect.stringContaining('Are you sure you want to delete the folder note')]);
		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
	});

	it.each([
		['after the dialog', true, false],
		['if the setting is off', false, true],
	])('deletes the note without asking, %s', async (_, showDeleteConfirmation, displayModal) => {
		const plugin = createPlugin(
			{ 'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Yard/Yard.md': '' }, { showDeleteConfirmation },
		);
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(plugin);
		showFolderNoteInFileExplorer('Garden', plugin);
		showFolderNoteInFileExplorer('Yard', plugin);
		const dialogs = watchDialogs();

		await deleteFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), displayModal);

		expect(dialogs).toEqual([]);
		expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Yard/Yard.md']);
		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
		expect(plugin.settings.excludeFolders.map(({ path }) => path)).toEqual(['Yard']);
	});

	it.each([
		['system', 'It will be moved to your system trash.', false],
		['local', 'It will be moved to your Obsidian trash, which is located in the ".trash" hidden folder in your vault.', true],
		['none', 'It will be permanently deleted.', false],
	])('follows the setting "Deleted files" of Obsidian: %s', async (trashOption, text, isInObsidianTrash) => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		plugin.app.vault.setConfig('trashOption', trashOption);
		const trashSystem = vi.spyOn(plugin.app.vault.adapter, 'trashSystem');
		const dialogs = watchDialogs();
		const file = getFile(plugin, 'Garden/Garden.md');

		await deleteFolderNote(plugin, file, true);
		await deleteFolderNote(plugin, file, false);

		expect(dialogs).toEqual([expect.stringContaining(text)]);
		expect(getFilePaths(plugin)).toEqual([]);
		expect(trashSystem).toHaveBeenCalledTimes(trashOption === 'system' ? 1 : 0);
		expect(await plugin.app.vault.adapter.exists('.trash/Garden.md')).toBe(isInObsidianTrash);
	});

	it('leaves a note alone that belongs to no folder', async () => {
		const plugin = createPlugin(
			{ 'Rose.md': '', 'Garden/Plants.md': '' }, { storageLocation: 'parentFolder' },
		);

		await deleteFolderNote(plugin, getFile(plugin, 'Rose.md'), false);

		expect(getFilePaths(plugin)).toEqual(['Garden/Plants.md', 'Rose.md']);
	});
});

describe('getFolderNoteFolder', () => {
	it.each([
		['insideFolder', '{{folder_name}}', 'Projects/Garden/Garden.md'],
		['insideFolder', 'index', 'Projects/Garden/index.md'],
		['parentFolder', '{{folder_name}}', 'Projects/Garden.md'],
	] as const)('finds the folder in %s storage with the name %s', (
		storageLocation, folderNoteName, notePath,
	) => {
		const plugin = createPlugin(
			{ [notePath]: '', 'Projects/Garden/Plants.md': '' }, { storageLocation, folderNoteName },
		);

		expect(getFolderNoteFolder(plugin, notePath)?.path).toBe('Projects/Garden');
	});

	it('finds nothing for a name that is not a folder note name, or without a folder', () => {
		const plugin = createPlugin(
			{ 'Projects/Rose.md': '', 'Projects/_Rose.md': '' },
			{ storageLocation: 'parentFolder', folderNoteName: '_{{folder_name}}' },
		);

		expect(getFolderNoteFolder(plugin, 'Projects/Rose.md')).toBeNull();
		expect(getFolderNoteFolder(plugin, 'Projects/_Rose.md')).toBeNull();
	});
});
