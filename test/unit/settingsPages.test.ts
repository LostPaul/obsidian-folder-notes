import { Platform, type SettingDefinitionGroup } from 'obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ExcludePattern } from '../../src/ExcludeFolders/ExcludePattern';
import { RULE_ORDER_HELP } from '../../src/ExcludeFolders/functions/ruleFunctions';
import { FrontMatterTitlePluginHandler } from '../../src/events/FrontMatterTitle';
import { refreshAllFolderStyles } from '../../src/functions/styleFunctions';
import type { FolderNotesSettings } from '../../src/settings/SettingsTab';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';
import { clickButton, getDialog, getTexts, pressKey, type } from './dialogs';
import { enableFrontMatterTitle } from './enableFrontMatterTitle';
import { installTemplatePlugins } from './installTemplatePlugins';
import { openSettings, settle, type SettingsPage, type SettingsVersion } from './openSettings';

const { requireApiVersion } = vi.hoisted(() => ({ requireApiVersion: vi.fn() }));
vi.mock('obsidian', async (importOriginal) => ({
	...await importOriginal<object>(), requireApiVersion,
}));

const VERSIONS: SettingsVersion[] = ['1.13', 'below 1.13'];

function open(plugin: FolderNotesPlugin, version: SettingsVersion, tab?: string): SettingsPage {
	requireApiVersion.mockReturnValue(version === '1.13');
	return openSettings(plugin, version, tab);
}

async function getSaved(plugin: FolderNotesPlugin): Promise<FolderNotesSettings> {
	return await plugin.loadData() as FolderNotesSettings;
}

const getListItems = (page: SettingsPage, name: string): HTMLElement[] => page.getRow(name).findAll('[extension]');
const getListValues = (page: SettingsPage, name: string): (string | null)[] =>
	getListItems(page, name).map((el) => el.getAttribute('extension'));

function removeListValue(page: SettingsPage, name: string, value: string): Promise<void> {
	getListItems(page, name).find((el) => el.getAttribute('extension') === value)!.find('.ofn-list-item-remove').click();
	return settle();
}

beforeEach(() => {
	document.body.replaceChildren();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.body.className = '';
});

describe.each(VERSIONS)('the settings in Obsidian %s', (version) => {
	const below = version === 'below 1.13';

	it('show the names of the files in the tabs again when the folder names are turned off', async () => {
		const plugin = createPlugin({ 'Garden/index.md': '' }, { folderNoteName: 'index' });
		const leaf = plugin.app.workspace.getLeaf('tab');
		await leaf.openFile(plugin.app.vault.getFileByPath('Garden/index.md')!);
		plugin.tabManager.updateTabs();
		const page = open(plugin, version);
		expect(leaf.tabHeaderInnerTitleEl.textContent).toBe('Garden');

		await page.click('Display folder name in tab title');
		expect(leaf.tabHeaderInnerTitleEl.textContent).toBe('index');

		await page.click('Display folder name in tab title');
		expect(leaf.tabHeaderInnerTitleEl.textContent).toBe('Garden');
	});

	it.each<[string, string, string[]]>([
		['Open folder note in a new tab by default', 'general', ['Focus existing tab instead of creating a new one']],
		['Auto-create on folder creation', 'general', ['Auto-open after creation', 'Auto-create for attachment folders']],
		['Hide collapse icon', 'file_explorer', [
			'Hide collapse icon also when only the attachment folder is in the same folder',
		]],
		['Open folder note through path', 'path', [
			'Open sidebar when opening a folder note through path (mobile only)',
			'Open sidebar when opening a folder note through path (desktop only)',
		]],
	])('show what belongs to "%s" only while it is on', async (name, tab, others) => {
		const page = open(createPlugin(), version, tab);
		const getShown = (): string[] => page.getNames().filter((other) => others.includes(other));
		if (page.isOn(name)) await page.click(name);
		expect(getShown()).toEqual([]);

		await page.click(name);
		expect(getShown()).toEqual(others);

		await page.click(name);
		expect(getShown()).toEqual([]);
	});

	it('save the storage location, and show what belongs to the parent folder', async () => {
		const plugin = createPlugin();
		const page = open(plugin, version);
		const others = ['Delete folder notes when deleting the folder', 'Move folder notes when moving the folder'];
		const getShown = (): string[] => page.getNames().filter((name) => others.includes(name));
		expect(page.getOptions('Storage location')).toEqual({
			insideFolder: 'Inside the folder', parentFolder: 'In the parent folder',
		});
		expect(page.getDropdown('Storage location').value).toBe('insideFolder');
		expect(getShown()).toEqual([]);

		await page.choose('Storage location', 'parentFolder');

		expect(page.getDropdown('Storage location').value).toBe('parentFolder');
		expect(getShown()).toEqual(others);
		expect((await getSaved(plugin)).storageLocation).toBe('parentFolder');
	});

	it('draw the marks in the file explorer again for another storage location', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Shed/Tools.md': '', 'Shed.md': '' });
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(true, plugin);
		const getMarked = (): string[] => ['Garden', 'Garden/Garden.md', 'Shed', 'Shed.md'].filter((path) =>
			explorer.getClasses(path).some((cls) => ['has-folder-note', 'is-folder-note'].includes(cls)));
		const page = open(plugin, version);
		expect(getMarked()).toEqual(['Garden', 'Garden/Garden.md']);

		await page.choose('Storage location', 'parentFolder');
		expect(getMarked()).toEqual(['Shed', 'Shed.md']);

		await page.choose('Storage location', 'insideFolder');
		expect(getMarked()).toEqual(['Garden', 'Garden/Garden.md']);
	});

	it('draw the marks in the file explorer again once they are closed, and after each later change', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Shed/index.md': '' });
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(true, plugin);
		const getMarked = (): string[] => ['Garden/Garden.md', 'Shed/index.md'].filter((path) =>
			explorer.getClasses(path).includes('is-folder-note'));
		const page = open(plugin, version);

		await page.type('Folder note name template', 'index');
		expect(getMarked()).toEqual(['Garden/Garden.md']);

		page.settingsTab.hide();
		expect(getMarked()).toEqual(['Shed/index.md']);

		plugin.settings.folderNoteName = '{{folder_name}}';
		await plugin.saveSettings();
		expect(getMarked()).toEqual(['Garden/Garden.md']);
	});

	it('draw the marks in the file explorer again only once when they are closed', () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		const explorer = createFileExplorer(plugin);
		const page = open(plugin, version);
		plugin.settingsOpened = true;
		page.settingsTab.hide();
		expect(explorer.getClasses('Garden')).toContain('has-folder-note');

		explorer.getTitleEl('Garden').parentElement!.classList.remove('has-folder-note');
		page.settingsTab.hide();

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
	});

	it('offer Bases as long as they are not supported', () => {
		const page = open(createPlugin({}, { supportedFileTypes: ['md', 'canvas', 'excalidraw'] }), version);

		expect(Object.keys(page.getOptions('Supported file types'))).toEqual(['base', 'custom', '+']);
	});

	it.each<['parentFolder' | 'insideFolder', string, string]>([
		['parentFolder', 'Garden/Garden.md', 'Garden.md'],
		['insideFolder', 'Garden.md', 'Garden/Garden.md'],
	])('move the folder notes to the storage location %s once that is confirmed', async (storageLocation, from, to) => {
		const plugin = createPlugin({ 'Garden/': '', [from]: '' }, { storageLocation });
		const page = open(plugin, version);

		await page.click('Storage location', 'Switch');
		expect(getTexts('h2')).toEqual(['Switch storage location']);
		expect(getFilePaths(plugin)).toEqual([from]);
		clickButton('Confirm');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual([to]));
	});

	it('save the name of the folder notes, but not an empty one', async () => {
		const plugin = createPlugin();
		const page = open(plugin, version);
		expect(page.getInput('Folder note name template').value).toBe('{{folder_name}}');

		await page.type('Folder note name template', 'index');
		expect((await getSaved(plugin)).folderNoteName).toBe('index');

		await page.type('Folder note name template', '  ');
		expect(plugin.settings.folderNoteName).toBe('index');
	});

	it.each([
		['the default name', undefined, 'Garden/Garden.md'],
		['the name used before', 'index', 'Garden/index.md'],
	])('rename the folder notes with %s once that is confirmed', async (_, oldFolderNoteName, path) => {
		const plugin = createPlugin({ [path]: '' }, { oldFolderNoteName, folderNoteName: '_note' });
		const page = open(plugin, version);

		await page.click('Folder note name template', 'Rename existing folder notes');
		expect(getTexts('h2')).toEqual(['Rename all existing folder notes']);
		expect(getFilePaths(plugin)).toEqual([path]);
		clickButton('Confirm');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toEqual(['Garden/_note.md']));
	});

	it('save the type of new folder notes', async () => {
		const plugin = createPlugin({}, { supportedFileTypes: ['md', 'canvas', 'pdf'] });
		const page = open(plugin, version);
		const name = 'Default file type for new folder notes';
		expect(page.getOptions(name)).toEqual({
			'.ask': 'Ask for file type', '.md': 'Markdown', '.canvas': 'canvas', '.pdf': 'pdf',
		});
		expect(page.getDropdown(name).value).toBe('.md');

		await page.choose(name, '.canvas');

		expect(page.getDropdown(name).value).toBe('.canvas');
		expect((await getSaved(plugin)).folderNoteType).toBe('.canvas');
	});

	it.each([
		['canvas', ['md', 'canvas'], '.canvas'],
		['.canvas', ['md', 'base'], '.md'],
		['.canvas', ['base'], '.ask'],
		['.ask', ['base'], '.ask'],
	])('make %s out of the supported types %s the type %s', (folderNoteType, supportedFileTypes, expected) => {
		const plugin = createPlugin({}, { folderNoteType, supportedFileTypes });

		const page = open(plugin, version);

		expect(page.getDropdown('Default file type for new folder notes').value).toBe(expected);
	});

	it('add and remove supported file types', async () => {
		const plugin = createPlugin({}, { supportedFileTypes: ['md'] });
		const page = open(plugin, version);
		const name = 'Supported file types';
		expect(page.getOptions(name)).toEqual({
			'canvas': 'Canvas', 'base': 'Bases', 'excalidraw': 'Excalidraw', 'custom': 'Custom extension', '+': '+',
		});
		expect(page.getDropdown(name).value).toBe('+');

		await page.choose(name, 'canvas');
		expect(getListValues(page, name)).toEqual(['md', 'canvas']);
		expect(Object.keys(page.getOptions(name))).toEqual(['base', 'excalidraw', 'custom', '+']);
		expect((await getSaved(plugin)).supportedFileTypes).toEqual(['md', 'canvas']);

		await removeListValue(page, name, 'md');
		expect(getListValues(page, name)).toEqual(['canvas']);
		expect((await getSaved(plugin)).supportedFileTypes).toEqual(['canvas']);
		// Markdown was the type of new folder notes.
		expect(page.getDropdown('Default file type for new folder notes').value).toBe('.ask');
	});

	it('go back to Markdown and canvas', async () => {
		const plugin = createPlugin({}, { supportedFileTypes: ['base'] });
		const page = open(plugin, version);

		page.getRow('Supported file types').find('.setting-restore-hotkey-button').click();
		await settle();

		expect((await getSaved(plugin)).supportedFileTypes).toEqual(['md', 'canvas']);
	});

	it.each([
		['the list', ['md'], (page: SettingsPage): Promise<void> => page.choose('Supported file types', 'custom')],
		['a button if the list has nothing else to offer', ['md', 'canvas', 'base', 'excalidraw'],
			(page: SettingsPage): Promise<void> => page.click('Supported file types', 'Add custom file type')],
	])('add a custom file type with %s', async (_, supportedFileTypes, openDialog) => {
		const plugin = createPlugin({}, { supportedFileTypes: [...supportedFileTypes] });
		const page = open(plugin, version);

		await openDialog(page);
		type(getDialog()!.find('input') as HTMLInputElement, 'pdf');
		pressKey('input', 'Enter');
		await settle();

		expect(getListValues(page, 'Supported file types')).toEqual([...supportedFileTypes, 'pdf']);
		expect((await getSaved(plugin)).supportedFileTypes).toEqual([...supportedFileTypes, 'pdf']);
	});

	it('show the name of the template, and forget it when the field is emptied', async () => {
		const templatePath = 'Templates/Folder.md';
		const plugin = createPlugin({ [templatePath]: '' }, { templatePath });
		const page = open(plugin, version);
		expect(page.getInput('Template path').value).toBe('Folder');

		// Only a chosen suggestion counts.
		await page.type('Template path', 'Fold');
		expect(plugin.settings.templatePath).toBe(templatePath);

		await page.type('Template path', ' ');
		expect((await getSaved(plugin)).templatePath).toBe('');
	});

	it('leave the template empty if there is none', () => {
		expect(open(createPlugin(), version).getInput('Template path').value).toBe('');
	});

	it.each<[string, string, Partial<FolderNotesSettings>]>([
		['Key for creating folder note', 'ctrl', { ctrlKey: true, altKey: false }],
		['Key for creating folder note', 'alt', { ctrlKey: false, altKey: true }],
		['Key for opening folder note', 'click', { openByClick: true, openWithCtrl: false, openWithAlt: false }],
		['Key for opening folder note', 'ctrl', { openByClick: false, openWithCtrl: true, openWithAlt: false }],
		['Key for opening folder note', 'alt', { openByClick: false, openWithCtrl: false, openWithAlt: true }],
	])('save the "%s": %s', async (name, value, expected) => {
		// Each key starts with another value.
		const plugin = createPlugin({}, value === 'alt'
			? {}
			: { ctrlKey: false, altKey: true, openByClick: false, openWithAlt: true });
		const page = open(plugin, version);
		expect(page.getDropdown(name).value).not.toBe(value);

		await page.choose(name, value);

		expect(await getSaved(plugin)).toMatchObject(expected);
		// The value is still there when the settings are opened again.
		expect(open(plugin, version).getDropdown(name).value).toBe(value);
	});

	it.each([
		[false, 'Ctrl + Click', 'Alt + Click'],
		[true, 'Cmd + Click', 'Option + Click'],
	])('name the keys of the system, on a Mac: %s', (isMacOS, ctrl, alt) => {
		vi.spyOn(Platform, 'isMacOS', 'get').mockReturnValue(isMacOS);

		const page = open(createPlugin(), version);

		expect(page.getOptions('Key for creating folder note')).toEqual({ ctrl, alt });
		expect(page.getOptions('Key for opening folder note')).toEqual({ click: 'Mouse click', ctrl, alt });
	});

	it('have no keys and no new tab in the mobile app', () => {
		const names = [
			'Key for creating folder note', 'Key for opening folder note', 'Open folder note in a new tab by default',
		];
		expect(open(createPlugin(), version).getNames()).toEqual(expect.arrayContaining(names));
		vi.spyOn(Platform, 'isDesktop', 'get').mockReturnValue(false);
		vi.spyOn(Platform, 'isDesktopApp', 'get').mockReturnValue(false);

		const page = open(createPlugin(), version);

		expect(page.getNames().filter((name) => names.includes(name))).toEqual([]);
	});

	it.each([
		['Create folder notes for all folders', 'general', 'Create folder notes', 'Create folder note for every folder'],
		['Whitelisted folders', 'exclude_folders', 'Manage', 'Manage whitelisted folders'],
		['Exclude folder default settings', 'exclude_folders', 'Manage', 'Excluded folder settings'],
		['Exclude pattern default settings', 'exclude_folders', 'Manage', 'Pattern settings'],
	])('open the dialog of "%s"', async (name, tab, button, title) => {
		const plugin = createPlugin();
		installTemplatePlugins(plugin);
		const page = open(plugin, version, tab);

		if (below) await page.click(name, button);
		else page.getRow(name).click();

		expect(getDialog()!.querySelector('h2')!.textContent).toBe(title);
	});

	it.each([
		['Exclude folder default settings', 'excludeFolderDefaultSettings'],
		['Exclude pattern default settings', 'excludePatternDefaultSettings'],
	] as const)('change the defaults with "%s"', async (name, key) => {
		const plugin = createPlugin();
		const page = open(plugin, version, 'exclude_folders');
		const before = plugin.settings[key].disableAutoCreate;
		if (below) await page.click(name, 'Manage');
		else page.getRow(name).click();

		getDialog()!.findAll('.setting-item').find((el) => el.textContent.includes('auto creation'))!
			.find('.checkbox-container').click();
		await settle();

		expect((await getSaved(plugin))[key].disableAutoCreate).toBe(!before);
	});

	it('save the margin around a revealed folder', async () => {
		const plugin = createPlugin();
		const page = open(plugin, version, 'file_explorer');
		const sliderEl = page.getInput('File explorer reveal margin');
		expect([sliderEl.min, sliderEl.max, sliderEl.step, sliderEl.value]).toEqual(['0', '10', '1', '4']);

		await page.slide('File explorer reveal margin', 7);

		expect((await getSaved(plugin)).fileExplorerRevealMargin).toBe(7);
	});

	it('keep the links of all overviews up to date, or not', async () => {
		const plugin = createPlugin();
		const init = vi.fn();
		Object.assign(plugin, { fvIndexDB: { active: true, init } });
		const page = open(plugin, version, 'folder_overview');
		const name = 'Auto-update links without opening the overview';

		await page.click(name);
		expect(init).toHaveBeenCalledExactlyOnceWith(true);
		expect((await getSaved(plugin)).fvGlobalSettings.autoUpdateLinks).toBe(true);
		expect(plugin.fvIndexDB.active).toBe(true);

		await page.click(name);
		expect(plugin.fvIndexDB.active).toBe(false);
		expect((await getSaved(plugin)).fvGlobalSettings.autoUpdateLinks).toBe(false);
	});

	it('add an excluded folder', async () => {
		const plugin = createPlugin();
		plugin.settings.excludeFolders = [new ExcludedFolder('Garden', 0, undefined, plugin)];
		const page = open(plugin, version, 'exclude_folders');
		const getShown = (): string[][] => page.settingsTab.containerEl.findAll('.fn-exclude-folder-path input')
			.map((el) => [(el as HTMLInputElement).placeholder, (el as HTMLInputElement).value]);
		expect(getShown()).toEqual([['Folder path', 'Garden']]);

		if (below) {
			await page.click('Add excluded folder', 'Add excluded folder');
		} else {
			getRuleList(page).addItem!.action(createDiv());
			await settle();
		}

		expect(getShown()).toEqual([['Folder path', 'Garden'], ['Folder path', '']]);
		const saved = (await getSaved(plugin)).excludeFolders;
		expect(saved.map(({ path, position, type: ruleType }) => [path, position, ruleType]))
			.toEqual([['Garden', 0, 'folder'], ['', 1, 'folder']]);
	});

	it('show an excluded pattern as a pattern also while it is empty', () => {
		const plugin = createPlugin();
		plugin.settings.excludeFolders = [new ExcludePattern('', 0, undefined, plugin)];

		const page = open(plugin, version, 'exclude_folders');

		expect((page.settingsTab.containerEl.find('.fn-exclude-folder-path input') as HTMLInputElement).placeholder)
			.toBe('Pattern');
	});

	it('say which excluded or whitelisted folder counts if several cover the same folder', async () => {
		const plugin = createPlugin();
		const page = open(plugin, version, 'exclude_folders');
		expect(page.settingsTab.containerEl.textContent).toContain(RULE_ORDER_HELP);

		if (below) await page.click('Whitelisted folders', 'Manage');
		else page.getRow('Whitelisted folders').click();

		expect(getDialog()!.textContent).toContain(RULE_ORDER_HELP);
	});

	it('do not show the excluded folders that the plugin manages itself', () => {
		const plugin = createPlugin();
		const hidden = new ExcludedFolder('Yard', 0, undefined, plugin);
		hidden.hideInSettings = true;
		plugin.settings.excludeFolders = [hidden, new ExcludedFolder('Garden', 1, undefined, plugin)];

		const page = open(plugin, version, 'exclude_folders');

		expect(page.settingsTab.containerEl.findAll('.fn-exclude-folder-path input')
			.map((el) => (el as HTMLInputElement).value)).toEqual(['Garden']);
	});
});

describe.each(VERSIONS)('the Front Matter Title integration in Obsidian %s', (version) => {
	const INTEGRATION = 'Enable front matter title plugin integration';
	const EXPLORER = 'Auto update folder name in the file explorer (front matter title plugin only)';
	const PATH = 'Auto update folder name in the path (front matter title plugin only)';

	function openWithTitle(tab: string, enabled: boolean): {
		plugin: FolderNotesPlugin;
		page: SettingsPage;
		hasListeners(): boolean;
		/** What the file explorer and the path above the note call the folder. */
		getTitles(): (string | null)[];
	} {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		const { hasListeners } = enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' });
		plugin.settings.frontMatterTitle.enabled = enabled;
		const explorer = createFileExplorer(plugin);
		const breadcrumbEl = createSpan({ cls: 'view-header-breadcrumb', text: 'Garden', attr: { 'data-path': 'Garden' } });
		const page = open(plugin, version, tab);
		document.body.append(explorer.containerEl, breadcrumbEl);
		if (enabled) plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		return {
			plugin, page, hasListeners,
			getTitles: () => [explorer.getTitleEl('Garden').textContent, breadcrumbEl.textContent],
		};
	}

	it('can be turned on and off', async () => {
		const { plugin, page, hasListeners, getTitles } = openWithTitle('general', false);
		expect(page.isOn(INTEGRATION)).toBe(false);

		await page.click(INTEGRATION);
		await vi.waitFor(() => expect(getTitles()).toEqual(['My garden', 'My garden']));
		expect(hasListeners()).toBe(true);
		expect((await getSaved(plugin)).frontMatterTitle.enabled).toBe(true);
		expect(page.isOn(INTEGRATION)).toBe(true);

		await page.click(INTEGRATION);
		await vi.waitFor(() => expect(getTitles()).toEqual(['Garden', 'Garden']));
		expect(hasListeners()).toBe(false);
		expect((await getSaved(plugin)).frontMatterTitle.enabled).toBe(false);
	});

	it('can be off without ever having been on', async () => {
		const { plugin, page, getTitles } = openWithTitle('general', true);
		plugin.fmtpHandler!.deleteEvent();
		plugin.fmtpHandler = null;

		await page.click(INTEGRATION);

		expect(getTitles()).toEqual(['Garden', 'Garden']);
		expect((await getSaved(plugin)).frontMatterTitle.enabled).toBe(false);
	});

	it.each([
		[EXPLORER, 'file_explorer', 'explorer', ['Garden', 'My garden']],
		[PATH, 'path', 'path', ['My garden', 'Garden']],
	] as const)('can be turned off for one place: %s', async (name, tab, key, titles) => {
		const { plugin, page, getTitles } = openWithTitle(tab, true);
		await vi.waitFor(() => expect(getTitles()).toEqual(['My garden', 'My garden']));

		await page.click(name);
		await vi.waitFor(() => expect(getTitles()).toEqual(titles));
		expect((await getSaved(plugin)).frontMatterTitle[key]).toBe(false);

		await page.click(name);
		await vi.waitFor(() => expect(getTitles()).toEqual(['My garden', 'My garden']));
		expect((await getSaved(plugin)).frontMatterTitle[key]).toBe(true);
	});

	it.each([
		[EXPLORER, 'file_explorer'],
		[PATH, 'path'],
	])('has no setting for one place while it is off: %s', (name, tab) => {
		expect(openWithTitle(tab, false).page.getNames()).not.toContain(name);
	});
});

type RuleList = Extract<ReturnType<SettingsPage['settingsTab']['getSettingDefinitions']>[number], { type: 'list' }>;

function getRuleList(page: SettingsPage): RuleList {
	return page.settingsTab.settingItems.find((item): item is RuleList => 'type' in item && item.type === 'list')!;
}

describe('the settings in Obsidian 1.13', () => {
	it('have a page for each topic', () => {
		const plugin = createPlugin();
		const { settingsTab } = open(plugin, '1.13');

		const groups = settingsTab.getSettingDefinitions().map((item) => {
			const { heading, items } = item as SettingDefinitionGroup;
			return [heading, ...items!.map((child) => (child as { name: string }).name)];
		});

		expect(groups).toEqual([
			['Configuration', 'General', 'Behavior', 'Automation', 'Folder overview'],
			['Styling', 'File explorer', 'Path'],
			['Exclusions', 'Excluded folders'],
			['Integrations', 'Enable front matter title plugin integration'],
		]);
	});

	it('show the setting for the tab title only for a fixed name', async () => {
		const page = open(createPlugin(), '1.13');
		const name = 'Display folder name in tab title';
		expect(page.getNames()).not.toContain(name);

		await page.type('Folder note name template', 'index');
		expect(page.getNames()).toContain(name);

		await page.type('Folder note name template', '{{folder_name}} index');
		expect(page.getNames()).not.toContain(name);
	});

	it.each([
		['canvas', ['canvas'], '.canvas'],
		['.canvas', ['md'], '.md'],
		['.canvas', ['base'], '.ask'],
	])('save the corrected type of folder notes: %s', async (folderNoteType, supportedFileTypes, expected) => {
		const plugin = createPlugin({}, { folderNoteType, supportedFileTypes });

		open(plugin, '1.13');

		expect((await getSaved(plugin)).folderNoteType).toBe(expected);
	});

	it('update the open folder overview after a change to its default settings, and only then', async () => {
		const plugin = createPlugin();
		const updateOverviewView = vi.fn();
		Object.assign(plugin, { updateOverviewView });
		const page = open(plugin, '1.13');

		await page.click('Use submenus');
		expect(updateOverviewView).not.toHaveBeenCalled();

		await page.click('Auto sync');
		expect(updateOverviewView).toHaveBeenCalledExactlyOnceWith(plugin);
		await page.choose('Sort order', 'desc');
		expect(updateOverviewView).toHaveBeenCalledTimes(2);
	});
});

describe('the excluded folders in Obsidian 1.13', () => {
	function openRules(...rules: string[]): {
		plugin: FolderNotesPlugin;
		page: SettingsPage;
		/** The placeholder and the text in the field of each row. */
		getShown(): string[][];
		getSavedRules(): Promise<[string, number][]>;
	} {
		const plugin = createPlugin({ 'Attic/': '', 'Garden/': '', 'Yard/': '' });
		plugin.settings.excludeFolders = rules.map((rule, position) => rule.includes('*')
			? new ExcludePattern(rule, position, undefined, plugin)
			: new ExcludedFolder(rule, position, undefined, plugin));
		const page = open(plugin, '1.13');
		return {
			plugin, page,
			getShown: () => page.settingsTab.containerEl.findAll('.fn-exclude-folder-list input')
				.map((el) => [(el as HTMLInputElement).placeholder, (el as HTMLInputElement).value]),
			getSavedRules: async () => (await getSaved(plugin)).excludeFolders
				.map((rule): [string, number] => [rule.type === 'pattern' ? rule.string : rule.path, rule.position])
				.sort((a, b) => a[1] - b[1]),
		};
	}

	it('are listed by position', () => {
		const { plugin, page, getShown } = openRules('Garden', 'x*', 'Yard');
		plugin.settings.excludeFolders.reverse();

		page.settingsTab.refresh();

		expect(getShown()).toEqual([['Folder path', 'Garden'], ['Pattern', 'x*'], ['Folder path', 'Yard']]);
		expect(getRuleList(page).items!.map(({ name }) => name)).toEqual(['Garden', 'x*', 'Yard']);
	});

	it('take over the path of an existing folder, and no other path', async () => {
		const { page, getSavedRules } = openRules('Garden');

		await page.type('Garden', 'Attic');
		expect(await getSavedRules()).toEqual([['Attic', 0]]);

		await page.type('Garden', 'Shed');
		expect(await getSavedRules()).toEqual([['Attic', 0]]);
	});

	it.each(['Gar*', '{regex}^Gar'])('become a pattern when the field says %s', async (text) => {
		const { page, getShown, getSavedRules } = openRules('Garden', 'Yard');

		await page.type('Garden', text);

		expect(getShown()).toEqual(expect.arrayContaining([['Pattern', text], ['Folder path', 'Yard']]));
		expect((await getSavedRules()).map(([rule]) => rule).sort()).toEqual([text, 'Yard'].sort());
	});

	it('take over a new pattern', async () => {
		const { page, getSavedRules } = openRules('Garden', 'x*');

		await page.type('x*', 'y*');

		expect(await getSavedRules()).toEqual([['Garden', 0], ['y*', 1]]);
	});

	it.each([
		['Garden', 'Edit excluded folder', 'Excluded folder settings'],
		['x*', 'Edit pattern', 'Pattern settings'],
	])('open the settings of %s', async (name, tooltip, title) => {
		const { page } = openRules('Garden', 'x*');

		await page.click(name, tooltip);

		expect(getDialog()!.querySelector('h2')!.textContent).toBe(title);
	});

	it.each([
		[0, [['x*', 0], ['Yard', 1]]],
		[1, [['Garden', 0], ['Yard', 1]]],
	])('can be deleted: row %s', async (index, expected) => {
		const { page, getShown, getSavedRules } = openRules('Garden', 'x*', 'Yard');

		getRuleList(page).onDelete!(index);
		await settle();

		expect(await getSavedRules()).toEqual(expected);
		expect(getShown().map(([, text]) => text)).toEqual(expected.map(([rule]) => rule));
	});

	it('stay when a row is deleted that is gone already', async () => {
		const { page, plugin } = openRules('Garden');

		getRuleList(page).onDelete!(1);
		await settle();

		expect(plugin.settings.excludeFolders).toHaveLength(1);
	});

	it.each([
		[0, 2, ['x*', 'Yard', 'Garden']],
		[2, 0, ['Yard', 'Garden', 'x*']],
	])('can be dragged from row %s to row %s', async (from, to, expected) => {
		const { page, getShown, getSavedRules } = openRules('Garden', 'x*', 'Yard');

		getRuleList(page).onReorder!(from, to);
		await settle();

		expect(getShown().map(([, text]) => text)).toEqual(expected);
		expect(await getSavedRules()).toEqual(expected.map((rule, position) => [rule, position]));
	});

	it('keep the position of a hidden one when they are dragged', async () => {
		const { plugin, page, getSavedRules } = openRules('Garden', 'Attic', 'Yard');
		plugin.settings.excludeFolders[1].hideInSettings = true;
		page.settingsTab.refresh();

		getRuleList(page).onReorder!(1, 0);
		await settle();

		expect(await getSavedRules()).toEqual([['Yard', 0], ['Attic', 1], ['Garden', 2]]);
		expect(plugin.settings.excludeFolders.map(({ path }) => path)).toEqual(['Yard', 'Attic', 'Garden']);
	});
});

describe('the default settings of an overview in Obsidian 1.13', () => {
	type Overview = FolderNotesSettings['defaultOverview'];

	function openOverview(settings: Partial<Overview> = {}): {
		page: SettingsPage;
		getOverview(): Promise<Overview>;
	} {
		const plugin = createPlugin();
		Object.assign(plugin.settings.defaultOverview, settings);
		return {
			page: open(plugin, '1.13'),
			getOverview: async () => (await getSaved(plugin)).defaultOverview,
		};
	}

	it('save the texts, the numbers and the choices', async () => {
		const { page, getOverview } = openOverview({ showTitle: true });

		await page.type('Title', 'About {{folderName}}');
		await page.type('Folder path for the overview', 'Garden');
		await page.slide('Title size', 3);
		await page.slide('File depth', 9);
		await page.choose('Sort files by', 'modified');
		await page.choose('Sort order', 'desc');
		await page.choose('Overview style', 'explorer');

		expect(await getOverview()).toMatchObject({
			title: 'About {{folderName}}', folderPath: 'Garden', titleSize: 3, depth: 9,
			sortBy: 'modified', sortByAsc: false, style: 'explorer',
		});
		await page.choose('Sort order', 'asc');
		expect((await getOverview()).sortByAsc).toBe(true);
	});

	it.each([[true, 'asc'], [false, 'desc']])('show the sort order, ascending: %s', (sortByAsc, value) => {
		expect(openOverview({ sortByAsc }).page.getDropdown('Sort order').value).toBe(value);
	});

	const EXPLORER_STYLE = [
		'Allow drag and drop', 'Disable collapse icon for folder notes', 'Store collapsed condition',
		'Collapse all in the tree by default',
	];
	const LINKS = { useActualLinks: true, hideLinkList: false, hideFolderOverview: false };

	it.each<[string, Partial<Overview>, Partial<Overview>]>([
		['Title', { showTitle: true }, { showTitle: false }],
		['Title size', { showTitle: true }, { showTitle: false }],
		['Disable file tag', { includeTypes: ['pdf'] }, { includeTypes: ['folder', 'markdown'] }],
		['Show folder names of folders that appear empty in the folder overview',
			{ style: 'list' }, { style: 'explorer' }],
		['Only show empty folders which are on the first level of the folder overview',
			{ style: 'list', showEmptyFolders: true }, { style: 'list', showEmptyFolders: false }],
		['Only show empty folders which are on the first level of the folder overview',
			{ style: 'list', showEmptyFolders: true }, { style: 'explorer', showEmptyFolders: true }],
		...EXPLORER_STYLE.map((name): [string, Partial<Overview>, Partial<Overview>] =>
			[name, { style: 'explorer' }, { style: 'list' }]),
		['Use wikilinks', LINKS, { ...LINKS, useActualLinks: false }],
		['Hide folder overview', LINKS, { ...LINKS, useActualLinks: false }],
		['Hide folder overview', LINKS, { ...LINKS, hideLinkList: true }],
		['Hide link list', LINKS, { ...LINKS, useActualLinks: false }],
		['Hide link list', LINKS, { ...LINKS, hideFolderOverview: true }],
	])('show "%s" with %o, but not with %o', (name, shown, hidden) => {
		expect(openOverview(shown).page.getNames()).toContain(name);
		expect(openOverview(hidden).page.getNames()).not.toContain(name);
	});

	it('have the Front Matter Title integration only if that plugin is there', () => {
		const plugin = createPlugin();
		const getPlugin = vi.fn().mockReturnValue(null);
		Object.assign(plugin.app, { plugins: { getPlugin } });
		const page = open(plugin, '1.13');
		expect(page.getNames()).not.toContain('Front Matter Title Plugin integration');

		getPlugin.mockImplementation((id) => id === 'obsidian-front-matter-title-plugin' ? {} : null);
		page.settingsTab.refreshDomState();

		expect(page.getNames()).toContain('Front Matter Title Plugin integration');
	});

	it('forget the setting for the first level when empty folders are hidden', async () => {
		const { page, getOverview } = openOverview({ showEmptyFolders: true, onlyIncludeSubfolders: true });

		await page.click('Show folder names of folders that appear empty in the folder overview');

		expect(await getOverview()).toMatchObject({ showEmptyFolders: false, onlyIncludeSubfolders: false });
	});

	it('add and remove file types', async () => {
		const { page, getOverview } = openOverview();
		const name = 'Include types';
		expect(page.getOptions(name)).toEqual({
			'canvas': 'Canvas', 'pdf': 'PDF', 'image': 'Image', 'audio': 'Audio', 'video': 'Video',
			'other': 'All other file types', 'all': 'All file types', '+': '+',
		});
		expect(page.getDropdown(name).value).toBe('+');

		await page.choose(name, 'pdf');
		expect(getListValues(page, name)).toEqual(['folder', 'markdown', 'pdf']);
		expect((await getOverview()).includeTypes).toEqual(['folder', 'markdown', 'pdf']);
		expect(page.getOptions(name)).not.toHaveProperty('pdf');

		await removeListValue(page, name, 'markdown');
		expect((await getOverview()).includeTypes).toEqual(['folder', 'pdf']);
	});

	it.each([
		[['folder', 'markdown', 'pdf'], ['folder', 'all']],
		[['markdown', 'pdf'], ['all']],
	] as [Overview['includeTypes'], string[]][])('replace %s with all file types', async (includeTypes, expected) => {
		const { page, getOverview } = openOverview({ includeTypes: [...includeTypes] });

		await page.choose('Include types', 'all');

		expect((await getOverview()).includeTypes).toEqual(expected);
		expect(getListValues(page, 'Include types')).toEqual(expected);
		expect(page.getRow('Include types').querySelector('select')).toBeNull();
	});

	it('offer no more file types once all of them are listed', () => {
		const { page } = openOverview({
			includeTypes: ['folder', 'markdown', 'canvas', 'pdf', 'image', 'audio', 'video', 'other'],
		});

		expect(page.getRow('Include types').querySelector('select')).toBeNull();
	});
});

describe('the settings below 1.13', () => {
	const getActiveTabs = (page: SettingsPage): string[] =>
		page.settingsTab.containerEl.findAll('.fn-settings-tab-active').map((el) => el.textContent);

	it('have a tab for each topic', async () => {
		const plugin = createPlugin();
		const page = open(plugin, 'below 1.13');
		const tabs: [string, string, string][] = [
			['General', 'general', 'Folder note name template'],
			['Folder overview', 'folder_overview', 'Auto-update links without opening the overview'],
			['Exclude folders', 'exclude_folders', 'Whitelisted folders'],
			['File explorer', 'file_explorer', 'Hide folder note'],
			['Path', 'path', 'Open folder note through path'],
		];
		const tabEls = page.settingsTab.containerEl.findAll('.fn-settings-tab');
		expect(tabEls.map((el) => el.textContent)).toEqual(tabs.map(([name]) => name));
		expect(getActiveTabs(page)).toEqual(['General']);

		for (const [index, [name, id, setting]] of [...tabs.entries()].reverse()) {
			tabEls[index].click();
			await settle();

			expect(getActiveTabs(page)).toEqual([name]);
			expect((await getSaved(plugin)).settingsTab).toBe(id);
			const isShown = tabs.map(([, , other]) => page.getNames().includes(other));
			expect(isShown).toEqual(tabs.map(([, , other]) => other === setting));
		}
	});

	it.each([[true, 'Path'], [false, 'General']])('open the last tab again only if the setting is on: %s', (
		afterChangingTab, expected,
	) => {
		const plugin = createPlugin({}, { persistentSettingsTab: { afterRestart: true, afterChangingTab } });

		expect(getActiveTabs(open(plugin, 'below 1.13', 'path'))).toEqual([expected]);
	});

	it('show the setting for the tab title two seconds after a fixed name was typed', async () => {
		vi.useFakeTimers();
		const page = open(createPlugin(), 'below 1.13');
		const name = 'Display folder name in tab title';
		const display = vi.spyOn(page.settingsTab, 'refresh');
		const typeName = async (text: string, wait: number): Promise<void> => {
			void page.type('Folder note name template', text);
			await vi.advanceTimersByTimeAsync(wait);
		};

		await typeName('ind', 1000);
		await typeName('index', 1999);
		expect(page.getNames()).not.toContain(name);
		await vi.advanceTimersByTimeAsync(1);
		expect(page.getNames()).toContain(name);
		expect(display).toHaveBeenCalledTimes(1);

		await typeName('index2', 2000);
		expect(display).toHaveBeenCalledTimes(1);

		await typeName('{{folder_name}}', 2000);
		expect(page.getNames()).not.toContain(name);
		await typeName('{{folder_name}}2', 2000);
		expect(display).toHaveBeenCalledTimes(2);
	});

	it('hide the setting for the tab title again if the name was fixed when they were opened', async () => {
		vi.useFakeTimers();
		const page = open(createPlugin({}, { folderNoteName: 'index' }), 'below 1.13');
		const name = 'Display folder name in tab title';
		expect(page.getNames()).toContain(name);

		void page.type('Folder note name template', '{{folder_name}}');
		await vi.advanceTimersByTimeAsync(2000);

		expect(page.getNames()).not.toContain(name);
	});

	it('stay closed when they are closed right after a name was typed', async () => {
		vi.useFakeTimers();
		const plugin = createPlugin();
		const page = open(plugin, 'below 1.13');
		void page.type('Folder note name template', 'index');
		await vi.advanceTimersByTimeAsync(1000);

		page.settingsTab.hide();
		await vi.advanceTimersByTimeAsync(2000);

		expect(page.getNames()).toEqual([]);
		expect(plugin.settingsOpened).toBe(false);
	});

	it('show the margin next to its slider while it is dragged', () => {
		const page = open(createPlugin(), 'below 1.13', 'file_explorer');
		const sliderEl = page.getInput('File explorer reveal margin');
		const valueEl = page.getRow('File explorer reveal margin').find('.fn-slider-value');
		expect(valueEl.textContent).toBe('4');

		sliderEl.value = '8';
		sliderEl.dispatchEvent(new Event('input'));

		expect(valueEl.textContent).toBe('8');
	});

	it.each([
		[undefined, 'rgb(125, 91, 237)'],
		['#ff0000', 'rgb(255, 0, 0)'],
	])('mark a setting that needs a restart with the accent color %s', (accentColor, expected) => {
		const plugin = createPlugin();
		vi.spyOn(plugin.app.vault, 'getConfig').mockImplementation((key) =>
			key === 'accentColor' ? accentColor : undefined);

		const marked = ['general', 'file_explorer'].flatMap((tab) => {
			const page = open(plugin, 'below 1.13', tab);
			return page.getNames().filter((name) => {
				const infoEl = page.getRow(name).find('.setting-item-info');
				return infoEl.textContent.endsWith('Requires a restart to take effect') && infoEl.style.color === expected;
			});
		});

		expect(marked).toEqual([
			'Folder note name template', 'Template path', 'Storage location', 'Open folder note in a new tab by default',
			'Enable front matter title plugin integration', 'Disable click-to-open folder note on mobile',
			'Disable folder collapsing',
		]);
	});

	it('draw the default settings of an overview again after a change', async () => {
		const plugin = createPlugin();
		const page = open(plugin, 'below 1.13', 'folder_overview');
		expect(page.getOptions('Include types')).toHaveProperty('pdf');

		await page.choose('Include types', 'pdf');

		expect(page.getOptions('Include types')).not.toHaveProperty('pdf');
		expect((await getSaved(plugin)).defaultOverview.includeTypes).toContain('pdf');
	});
});
