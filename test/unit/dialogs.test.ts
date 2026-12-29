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
import { clickButton, getDialog, getTexts, pressKey, showDialogs, type } from './dialogs';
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
		new AddSupportedFileModal(plugin.app, plugin, settingsTab, list).open();
		return { plugin, inputEl: getDialog()!.find('input') as HTMLInputElement, refresh };
	}

	it.each([
		['pdf', 'pdf'],
		[' PDF ', 'pdf'],
		['Markdown', 'md'],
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

	it('stays open for any other key', () => {
		const { inputEl } = openDialog(['md']);

		type(inputEl, 'pdf');
		pressKey('input', 'f');

		expect(getDialog()).not.toBeNull();
	});

	it.each(['CANVAS', 'markdown'])('says that %s is supported already', async (text) => {
		const { plugin, inputEl } = openDialog(['md', 'canvas']);

		type(inputEl, text);
		pressKey('input', 'Enter');
		await settle();

		expect(notices).toEqual(['This extension is already supported']);
		expect(plugin.settings.supportedFileTypes).toEqual(['md', 'canvas']);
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

	it('saves "Don\'t ask again", and takes it back', async () => {
		const plugin = await openDialog();
		const checkbox = getDialog()!.find('input[type=checkbox]');

		checkbox.click();
		await settle();
		expect((await getSaved(plugin))?.showDeleteConfirmation).toBe(false);

		checkbox.click();
		await settle();
		expect((await getSaved(plugin))?.showDeleteConfirmation).toBe(true);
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
		const plugin = await openDialog();
		const text = getDialog()!.findAll('span').find((el) => el.textContent === 'Don\'t ask again')!;

		text.click();
		expect(plugin.settings.showRenameConfirmation).toBe(false);
		text.click();
		expect(plugin.settings.showRenameConfirmation).toBe(true);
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
		const plugin = createPlugin({ 'Projects/Garden/': '', 'Projects/Yard/': '', 'Attic/': '' });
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
		new WarningModal(createPlugin(), 'Switch', 'All notes will move.', callback, ['parentFolder']).open();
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
