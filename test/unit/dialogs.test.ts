import { Modal, Platform, type TFile, type TFolder } from 'obsidian';
import { Notice } from 'obsidian-test-mocks/obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ListComponent } from '../../src/functions/ListComponent';
import {
	createFolderNote, deleteFolderNote, turnIntoFolderNote,
} from '../../src/functions/folderNoteFunctions';
import AddSupportedFileModal from '../../src/modals/AddSupportedFileType';
import type { AskForExtensionModal } from '../../src/modals/AskForExtension';
import NewFolderNameModal from '../../src/modals/NewFolderName';
import BackupWarningModal from '../../src/settings/modals/BackupWarning';
import ConfirmationModal from '../../src/settings/modals/CreateFnForEveryFolder';
import RenameFolderNotesModal from '../../src/settings/modals/RenameFns';
import { SettingsTab, type FolderNotesSettings } from '../../src/settings/SettingsTab';
import { createPlugin, getFilePaths } from './createPlugin';
import { clickButton, getDialog, getFocusedButton, getTexts, pressKey, showDialogs, type } from './dialogs';
import { installTemplatePlugins, type InstalledPlugins } from './installTemplatePlugins';

let notices: string[];

beforeEach(() => {
	showDialogs();
	notices = [];
	vi.spyOn(Notice.prototype, 'constructor__').mockImplementation((message) => {
		notices.push(message as string);
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

const getFile = (plugin: FolderNotesPlugin, path: string): TFile => plugin.app.vault.getFileByPath(path)!;
const getFolder = (plugin: FolderNotesPlugin, path: string): TFolder =>
	plugin.app.vault.getFolderByPath(path)!;
const getFolderPaths = (plugin: FolderNotesPlugin): string[] =>
	plugin.app.vault.getAllFolders().map(({ path }) => path).sort();
const getSaved = async (plugin: FolderNotesPlugin): Promise<FolderNotesSettings | null> =>
	await plugin.loadData() as FolderNotesSettings | null;

// Saving and renaming go on after the dialog is closed.
const settle = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

describe('the dialog that asks for the type of a folder note', () => {
	const getAskDialog = (): AskForExtensionModal =>
		vi.mocked(Modal.prototype.open).mock.contexts.at(-1) as unknown as AskForExtensionModal;
	const choose = (item: string): void =>
		getAskDialog().selectSuggestion({ item, match: { score: 0, matches: [] } }, new MouseEvent('click'));

	it('offers the supported file types', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, {
			folderNoteType: '.ask', supportedFileTypes: ['md', '.ask', 'canvas'],
		});

		await createFolderNote(plugin, 'Garden', false);

		const dialog = getAskDialog();
		expect(dialog.getItems().map((item) => dialog.getItemText(item))).toEqual(['md', 'canvas']);
	});

	it('creates the folder note with the chosen type, and asks again for the next one', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Yard/': '' }, { folderNoteType: '.ask' });

		await createFolderNote(plugin, 'Garden', false);
		choose('canvas');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Garden.canvas']));
		expect(getDialog()).toBeNull();
		expect(plugin.app.workspace.getActiveFile()).toBeNull();

		await createFolderNote(plugin, 'Yard', false);
		choose('md');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Garden.canvas', 'Yard/Yard.md']));
	});

	it('opens the new folder note if that was asked for', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { folderNoteType: '.ask' });

		await createFolderNote(plugin, 'Garden', true);
		choose('md');

		await vi.waitFor(() => expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md'));
	});

	it('makes the given note the folder note', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Plants.md': 'My plants' }, { folderNoteType: '.ask' });

		await createFolderNote(plugin, 'Garden', false, undefined, undefined, getFile(plugin, 'Plants.md'));
		choose('md');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']));
	});

	it('opens again for the next folder after it was closed without a choice', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Yard/': '' }, { folderNoteType: '.ask' });

		await createFolderNote(plugin, 'Garden', false);
		getAskDialog().close();
		await createFolderNote(plugin, 'Yard', false);
		expect(getDialog()).not.toBeNull();
		choose('md');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Yard/Yard.md']));
	});

	it('is not opened twice', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Yard/': '' }, { folderNoteType: '.ask' });

		await createFolderNote(plugin, 'Garden', false);
		await createFolderNote(plugin, 'Yard', false);

		expect(document.querySelectorAll('.modal')).toHaveLength(1);
	});
});

describe('the dialog that adds a supported file type', () => {
	function openDialog(supportedFileTypes: string[]): {
		plugin: FolderNotesPlugin;
		dialog: AddSupportedFileModal;
		inputEl: HTMLInputElement;
		refresh: ReturnType<typeof vi.fn>;
	} {
		const plugin = createPlugin({}, { supportedFileTypes });
		const settingsTab = new SettingsTab(plugin.app, plugin);
		const refresh = vi.fn();
		vi.spyOn(settingsTab, 'refresh').mockImplementation(refresh);
		const list = new ListComponent(createDiv(), supportedFileTypes);
		// As the settings do.
		list.on('update', (values) => { plugin.settings.supportedFileTypes = values as string[]; });
		const dialog = new AddSupportedFileModal(plugin.app, plugin, settingsTab, list);
		dialog.open();
		return { plugin, dialog, inputEl: getDialog()!.find('input') as HTMLInputElement, refresh };
	}

	it.each([
		['pdf', 'pdf'],
		[' PDF ', 'pdf'],
		['Markdown', 'md'],
		['.pdf', 'pdf'],
	])('adds "%s" as %s when Enter is pressed', async (text, extension) => {
		const { plugin, inputEl, refresh } = openDialog(['canvas']);

		type(inputEl, text);
		pressKey('input', 'Enter');
		await settle();

		expect(getDialog()).toBeNull();
		expect((await getSaved(plugin))?.supportedFileTypes).toEqual(['canvas', extension]);
		expect(refresh).toHaveBeenCalledOnce();
		expect(notices).toEqual([]);
	});

	it('adds the type with its button', async () => {
		const { plugin, inputEl } = openDialog(['md']);

		type(inputEl, 'pdf');
		clickButton('Add');
		await settle();

		expect(getDialog()).toBeNull();
		expect((await getSaved(plugin))?.supportedFileTypes).toEqual(['md', 'pdf']);
	});

	it.each([
		['Cancel', (): void => clickButton('Cancel')],
		['a click outside', (dialog: AddSupportedFileModal): void => dialog.close()],
	])('adds nothing when it is closed with %s, and resets the settings page', async (_, close) => {
		const { plugin, dialog, inputEl, refresh } = openDialog(['md']);

		type(inputEl, 'pdf');
		close(dialog);
		await settle();

		expect(getDialog()).toBeNull();
		expect(plugin.settings.supportedFileTypes).toEqual(['md']);
		expect(refresh).toHaveBeenCalledOnce();
	});

	it('adds nothing after the text is erased', async () => {
		const { plugin, inputEl } = openDialog(['md']);

		type(inputEl, 'p');
		type(inputEl, '');
		pressKey('input', 'Enter');
		await settle();

		expect(plugin.settings.supportedFileTypes).toEqual(['md']);
	});

	it('stays open for any other key', () => {
		const { inputEl } = openDialog(['md']);

		type(inputEl, 'pdf');
		pressKey('input', 'f');

		expect(getDialog()).not.toBeNull();
	});

	it.each(['CANVAS', 'markdown'])('says that %s is supported already, and stays open', async (text) => {
		const { plugin, inputEl } = openDialog(['md', 'canvas']);

		type(inputEl, text);
		pressKey('input', 'Enter');
		await settle();

		expect(notices).toEqual(['This extension is already supported']);
		expect(plugin.settings.supportedFileTypes).toEqual(['md', 'canvas']);
		expect(getDialog()).not.toBeNull();
	});

	it.each(['', '  '])('adds nothing for "%s", and resets the settings page', async (text) => {
		const { plugin, inputEl, refresh } = openDialog(['md']);

		type(inputEl, text);
		pressKey('input', 'Enter');
		await settle();

		expect(plugin.settings.supportedFileTypes).toEqual(['md']);
		expect(refresh).toHaveBeenCalledOnce();
	});
});

describe('the dialog that confirms deleting a folder note', () => {
	async function openDialog(settings: Partial<FolderNotesSettings> = {}): Promise<FolderNotesPlugin> {
		const plugin = createPlugin({ 'Garden/Garden.md': '' }, settings);
		await deleteFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), true);
		return plugin;
	}

	it.each([
		['system', 0],
		['none', 1],
	] as const)('warns only about a permanent deletion: %s', async (trashOption, warnings) => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		plugin.app.vault.setConfig('trashOption', trashOption);

		await deleteFolderNote(plugin, getFile(plugin, 'Garden/Garden.md'), true);

		expect(getTexts('h2, p').slice(0, 2)).toEqual([
			'Delete folder note', 'Are you sure you want to delete the folder note \'Garden.md\' ?',
		]);
		expect(getDialog()!.findAll('.fn-warning-text')).toHaveLength(warnings);
	});

	it('deletes the note', async () => {
		const plugin = await openDialog();

		clickButton('Delete');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual([]));

		expect(getDialog()).toBeNull();
		expect(plugin.settings.showDeleteConfirmation).toBe(true);
	});

	it('keeps the note when it is canceled', async () => {
		const plugin = await openDialog();

		clickButton('Cancel');
		await settle();

		expect(getDialog()).toBeNull();
		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
	});

	it.each([
		['once', 1, false],
		['twice', 2, true],
	])('saves "Don\'t ask again", clicked %s, when the note is deleted', async (_, clicks, expected) => {
		const plugin = await openDialog();

		for (let i = 0; i < clicks; i++) getDialog()!.find('input[type=checkbox]').click();
		clickButton('Delete');
		await settle();

		expect(getFilePaths(plugin)).toEqual([]);
		expect((await getSaved(plugin))?.showDeleteConfirmation).toBe(expected);
	});

	it('forgets "Don\'t ask again" when it is canceled', async () => {
		const plugin = await openDialog();

		getDialog()!.find('input[type=checkbox]').click();
		clickButton('Cancel');
		await settle();

		expect(plugin.settings.showDeleteConfirmation).toBe(true);
		expect(await getSaved(plugin)).toEqual({});
	});

	it('deletes with Enter', async () => {
		await openDialog();

		expect(getFocusedButton()).toBe('Delete');
	});

	it('has a button for "don\'t ask again" on a phone', async () => {
		vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
		const plugin = await openDialog();
		expect(getTexts('button')).toEqual(['Delete and don\'t ask again', 'Delete', 'Cancel']);
		expect(getDialog()!.findAll('input')).toEqual([]);

		clickButton('Delete and don\'t ask again');
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual([]));

		expect(getDialog()).toBeNull();
		expect((await getSaved(plugin))?.showDeleteConfirmation).toBe(false);
	});
});

describe('the dialog that confirms replacing a folder note', () => {
	async function openDialog(): Promise<FolderNotesPlugin> {
		const plugin = createPlugin({ 'Garden/Garden.md': 'old', 'Garden/Plants.md': 'new' });
		await turnIntoFolderNote(
			plugin, getFile(plugin, 'Garden/Plants.md'), getFolder(plugin, 'Garden'), getFile(plugin, 'Garden/Garden.md'),
		);
		return plugin;
	}

	async function expectReplaced(plugin: FolderNotesPlugin): Promise<void> {
		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual([
			expect.stringMatching(/^Garden\/Garden \(\d+\)\.md$/), 'Garden/Garden.md',
		]));
		expect(await plugin.app.vault.read(getFile(plugin, 'Garden/Garden.md'))).toBe('new');
		expect(getDialog()).toBeNull();
	}

	it('says what will happen', async () => {
		await openDialog();

		expect(getTexts('h2, p')).toEqual([
			'A folder note for this folder already exists',
			'Are you sure you want to turn the note into a folder note and rename the existing folder note?',
		]);
	});

	it('renames the old folder note', async () => {
		const plugin = await openDialog();

		clickButton('Rename');

		await expectReplaced(plugin);
		expect(plugin.settings.showRenameConfirmation).toBe(true);
	});

	it('changes nothing when it is canceled', async () => {
		const plugin = await openDialog();

		clickButton('Cancel');
		await settle();

		expect(getDialog()).toBeNull();
		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants.md']);
	});

	it('saves "Don\'t ask again" when the note is renamed', async () => {
		const plugin = await openDialog();

		getDialog()!.find('input[type=checkbox]').click();
		clickButton('Rename');

		await expectReplaced(plugin);
		expect((await getSaved(plugin))?.showRenameConfirmation).toBe(false);
	});

	it('turns "Don\'t ask again" on and off with a click on its text', async () => {
		await openDialog();
		const text = getDialog()!.findAll('span').find((el) => el.textContent === 'Don\'t ask again')!;
		const checkbox = getDialog()!.find('input[type=checkbox]') as HTMLInputElement;

		text.click();
		expect(checkbox.checked).toBe(true);
		text.click();
		expect(checkbox.checked).toBe(false);
	});

	it('forgets "Don\'t ask again" when it is canceled', async () => {
		const plugin = await openDialog();

		getDialog()!.find('input[type=checkbox]').click();
		clickButton('Cancel');

		expect(plugin.settings.showRenameConfirmation).toBe(true);
	});

	it('renames with Enter', async () => {
		await openDialog();

		expect(getFocusedButton()).toBe('Rename');
	});

	it('has a button for "don\'t ask again" in the mobile app', async () => {
		vi.spyOn(Platform, 'isMobileApp', 'get').mockReturnValue(true);
		const plugin = await openDialog();
		expect(getTexts('button')).toEqual(['Rename and don\'t ask again', 'Rename', 'Cancel']);
		expect(getDialog()!.findAll('input')).toEqual([]);

		clickButton('Rename and don\'t ask again');

		await expectReplaced(plugin);
		expect((await getSaved(plugin))?.showRenameConfirmation).toBe(false);
	});
});

describe('the dialog that renames a folder from the folder overview', () => {
	function openDialog(path: string): { plugin: FolderNotesPlugin, textarea: HTMLTextAreaElement } {
		const plugin = createPlugin({ 'Projects/Garden/': '', 'Projects/Yard/': '', 'Attic/': '', 'Attic.mdx/': '' });
		new NewFolderNameModal(plugin.app, plugin, getFolder(plugin, path)).open();
		return { plugin, textarea: getDialog()!.find('textarea') as HTMLTextAreaElement };
	}

	it('starts with the name of the folder, selected', () => {
		const { textarea } = openDialog('Projects/Garden');

		expect(getTexts('.modal-title')).toEqual(['Folder title']);
		expect(textarea.value).toBe('Garden');
		expect(document.activeElement).toBe(textarea);
		expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([0, 'Garden'.length]);
	});

	it('starts with the whole name if a file type is in it', () => {
		expect(openDialog('Attic.mdx').textarea.value).toBe('Attic.mdx');
	});

	it.each([
		['the Save button', 'Projects/Garden', 'Projects/Shed', (): void => clickButton('Save')],
		['Enter', 'Attic', 'Shed', (): void => pressKey('textarea', 'Enter')],
	])('renames the folder with %s', async (_, path, newPath, confirm) => {
		const { plugin, textarea } = openDialog(path);
		const others = getFolderPaths(plugin).filter((folderPath) => folderPath !== path);

		textarea.value = ' Shed ';
		confirm();
		await settle();

		expect(getDialog()).toBeNull();
		expect(getFolderPaths(plugin)).toEqual([...others, newPath].sort());
	});

	it.each(['', '  ', 'Yard', 'Garden'])('keeps the name if "%s" is typed', async (name) => {
		const { plugin, textarea } = openDialog('Projects/Garden');
		const renameFile = vi.spyOn(plugin.app.fileManager, 'renameFile');

		textarea.value = name;
		clickButton('Save');
		await settle();

		expect(getDialog()).toBeNull();
		expect(renameFile).not.toHaveBeenCalled();
	});

	it('stays open for any other key, and changes nothing when it is canceled', async () => {
		const { plugin, textarea } = openDialog('Projects/Garden');
		const folderPaths = getFolderPaths(plugin);

		textarea.value = 'Shed';
		pressKey('textarea', 'd');
		expect(getDialog()).not.toBeNull();
		clickButton('Cancel');
		await settle();

		expect(getDialog()).toBeNull();
		expect(getFolderPaths(plugin)).toEqual(folderPaths);
	});
});

describe.each([
	['BackupWarningModal', BackupWarningModal],
	['RenameFolderNotesModal', RenameFolderNotesModal],
])('%s', (_, WarningModal) => {
	function openDialog(): (oldMethod: string) => void {
		const callback = vi.fn();
		const plugin = createPlugin();
		plugin.settingsTab = new SettingsTab(plugin.app, plugin);
		vi.spyOn(plugin.settingsTab, 'refresh').mockReturnValue();
		new WarningModal(plugin, 'Switch', 'All notes will move.', callback, ['parentFolder']).open();
		return callback;
	}

	it('says what will happen and to make a backup', () => {
		openDialog();

		expect(getTexts('h2, p')).toEqual([
			'Switch', 'All notes will move.', 'Make sure to backup your vault before using this feature.',
		]);
	});

	it('goes on when it is confirmed', () => {
		const callback = openDialog();

		clickButton('Confirm');

		expect(callback).toHaveBeenCalledExactlyOnceWith('parentFolder');
		expect(getDialog()).toBeNull();
	});

	it('does nothing when it is canceled', () => {
		const callback = openDialog();

		clickButton('Cancel');

		expect(callback).not.toHaveBeenCalled();
		expect(getDialog()).toBeNull();
	});
});

describe('the fields of the dialog that renames all folder notes', () => {
	const OLD_NAME = 'Old folder note name';
	const NEW_NAME = 'New folder note name';

	const getField = (name: string): HTMLInputElement =>
		getDialog()!.findAll('.setting-item')[getTexts('.setting-item-name').indexOf(name)].find('input') as HTMLInputElement;

	function openDialog(settings: Partial<FolderNotesSettings> = {}): {
		plugin: FolderNotesPlugin;
		refresh: ReturnType<typeof vi.fn>;
	} {
		const plugin = createPlugin({ 'Garden/index.md': '', 'Yard/Yard.md': '' }, {
			oldFolderNoteName: '{{folder_name}}', folderNoteName: '_{{folder_name}}', ...settings,
		});
		plugin.settingsTab = new SettingsTab(plugin.app, plugin);
		plugin.settingsTab.plugin = plugin;
		const refresh = vi.fn();
		vi.spyOn(plugin.settingsTab, 'refresh').mockImplementation(refresh);
		new RenameFolderNotesModal(
			plugin, 'Rename', 'All notes will be renamed.', () => plugin.settingsTab.renameFolderNotes(), [''],
		).open();
		return { plugin, refresh };
	}

	it('start with the names from the settings', () => {
		openDialog();

		expect(getTexts('.setting-item-name')).toEqual([OLD_NAME, NEW_NAME]);
		expect([OLD_NAME, NEW_NAME].map((name) => getField(name).value))
			.toEqual(['{{folder_name}}', '_{{folder_name}}']);
	});

	it('have an empty old name if none is saved', () => {
		openDialog({ oldFolderNoteName: undefined });

		expect(getField(OLD_NAME).value).toBe('');
	});

	it('decide which notes are renamed, and to what', async () => {
		const { plugin, refresh } = openDialog();

		type(getField(OLD_NAME), 'index');
		type(getField(NEW_NAME), 'note');
		clickButton('Confirm');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/note.md', 'Yard/Yard.md']);
		expect(await getSaved(plugin)).toMatchObject({ oldFolderNoteName: 'note', folderNoteName: 'note' });
		expect(refresh).toHaveBeenCalledOnce();
	});

	it('keep the names from the settings if they are emptied', async () => {
		const { plugin } = openDialog();

		type(getField(OLD_NAME), '');
		type(getField(NEW_NAME), ' ');
		clickButton('Confirm');
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/index.md', 'Yard/_Yard.md']);
		expect(plugin.settings.folderNoteName).toBe('_{{folder_name}}');
	});

	it('change nothing when the dialog is canceled', () => {
		const { plugin } = openDialog();

		type(getField(OLD_NAME), 'index');
		type(getField(NEW_NAME), 'note');
		clickButton('Cancel');

		expect(plugin.settings).toMatchObject({
			oldFolderNoteName: '{{folder_name}}', folderNoteName: '_{{folder_name}}',
		});
	});
});

describe('the dialog that creates a folder note for every folder', () => {
	const FILES = {
		'Garden/Plants.md': '', 'Yard/Yard.md': '', 'Yard/Shed/': '', 'Templates/Note.md': 'My template',
	};

	function openDialog(
		settings: Partial<FolderNotesSettings> = {}, templates: InstalledPlugins = {},
	): FolderNotesPlugin {
		const plugin = createPlugin(FILES, settings);
		installTemplatePlugins(plugin, templates);
		new ConfirmationModal(plugin.app, plugin).open();
		return plugin;
	}

	const getCreated = (plugin: FolderNotesPlugin): string[] =>
		getFilePaths(plugin).filter((path) => !(path in FILES));

	it('says what will happen and to make a backup', () => {
		openDialog();

		expect(getTexts('h2, p')).toEqual([
			'Create folder note for every folder',
			'Make sure to backup your vault before using this feature.',
			'This feature will create a folder note for every folder in your vault.',
			'Every folder that already has a folder note will be ignored.',
			'Every excluded folder will be ignored.',
		]);
	});

	it('creates them where there is none', async () => {
		const plugin = openDialog();

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Garden/Garden.md', 'Templates/Templates.md', 'Yard/Shed/Shed.md']);
		expect(getDialog()).toBeNull();
		expect(plugin.app.workspace.getActiveFile()).toBeNull();
	});

	it('creates them with Enter', () => {
		openDialog();

		expect(getFocusedButton()).toBe('Create');
	});

	it('creates nothing when it is canceled', async () => {
		const plugin = openDialog();

		clickButton('Cancel');
		await settle();

		expect(getDialog()).toBeNull();
		expect(getCreated(plugin)).toEqual([]);
	});

	it('leaves excluded folders out', async () => {
		const plugin = openDialog();
		plugin.settings.excludeFolders = [new ExcludedFolder('Garden', 0, undefined, plugin)];

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Templates/Templates.md', 'Yard/Shed/Shed.md']);
	});

	it.each([
		['the Templates plugin', { templates: { enabled: true, folder: 'Templates' } }],
		['Templater', { templater: { folder: 'Templates' } }],
		['Templater, if both are on', {
			templates: { enabled: true, folder: 'Garden' }, templater: { folder: 'Templates' },
		}],
	])('leaves the templates folder of %s out', async (_, templates) => {
		const plugin = openDialog({}, templates);

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Garden/Garden.md', 'Yard/Shed/Shed.md']);
	});

	it('leaves the subfolders of the templates folder out, but not a folder with a similar name', async () => {
		const plugin = openDialog({}, { templates: { enabled: true, folder: 'Templates/' } });
		await plugin.app.vault.createFolder('Templates/Work');
		await plugin.app.vault.createFolder('Templates 2');

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Garden/Garden.md', 'Templates 2/Templates 2.md', 'Yard/Shed/Shed.md']);
	});

	function failFor(plugin: FolderNotesPlugin, fails: (path: string) => boolean): void {
		const create = plugin.app.vault.create.bind(plugin.app.vault);
		vi.spyOn(plugin.app.vault, 'create').mockImplementation(async (path, data) => {
			if (fails(path)) throw new Error('File already exists.');
			return create(path, data);
		});
	}

	it('goes on after a folder that fails, and names it at the end', async () => {
		const plugin = openDialog();
		const logError = vi.spyOn(console, 'error').mockReturnValue();
		failFor(plugin, (path) => path === 'Garden/Garden.md');

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Templates/Templates.md', 'Yard/Shed/Shed.md']);
		expect(notices).toEqual(['Could not create a folder note for:\nGarden']);
		expect(logError).toHaveBeenCalledOnce();
	});

	it('names only the first ten folders that fail', async () => {
		const plugin = openDialog();
		vi.spyOn(console, 'error').mockReturnValue();
		const FOLDER_COUNT = 9;
		for (let i = 1; i <= FOLDER_COUNT; i++) await plugin.app.vault.createFolder(`Folder ${i}`);
		failFor(plugin, () => true);

		clickButton('Create');
		await settle();

		const LINES = 12;
		expect(notices).toHaveLength(1);
		expect(notices[0].split('\n')).toHaveLength(LINES);
		expect(notices[0]).toMatch(/\nand 2 more \(see the developer console\)$/);
	});

	it('uses the chosen file type', async () => {
		const plugin = openDialog({ folderNoteType: '.canvas', supportedFileTypes: ['md', 'canvas', 'base'] });
		const selectEl = getDialog()!.find('select') as HTMLSelectElement;
		expect([...selectEl.options].map(({ value, text }) => [value, text]))
			.toEqual([['.md', 'md'], ['.canvas', 'canvas'], ['.base', 'base']]);
		expect(selectEl.value).toBe('.canvas');

		selectEl.value = '.base';
		selectEl.dispatchEvent(new Event('change'));
		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual([
			'Garden/Garden.base', 'Templates/Templates.base', 'Yard/Shed/Shed.base',
		]);
	});

	it('waits for a file type if the plugin asks for it each time', async () => {
		const plugin = openDialog({ folderNoteType: '.ask' });

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual([]);
		expect(notices).toEqual(['Please choose a file extension']);
		expect(getDialog()).not.toBeNull();
	});

	it('uses the template and its file type', async () => {
		const plugin = openDialog({ folderNoteType: '.canvas', templatePath: 'Templates/Note.md' });
		expect(getDialog()!.findAll('select')).toEqual([]);

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Garden/Garden.md', 'Templates/Templates.md', 'Yard/Shed/Shed.md']);
		await vi.waitFor(async () =>
			expect(await plugin.app.vault.read(getFile(plugin, 'Garden/Garden.md'))).toBe('My template'));
	});

	it('takes a template path of spaces for none', async () => {
		const plugin = openDialog({ templatePath: ' ' });
		expect(getDialog()!.findAll('select')).toHaveLength(1);

		clickButton('Create');
		await settle();

		expect(getCreated(plugin)).toEqual(['Garden/Garden.md', 'Templates/Templates.md', 'Yard/Shed/Shed.md']);
	});
});
