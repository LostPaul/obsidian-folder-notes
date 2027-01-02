import type { Modal } from 'obsidian';
import { SearchComponent } from 'obsidian-test-mocks/obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ExcludePattern } from '../../src/ExcludeFolders/ExcludePattern';
import { WhitelistedFolder } from '../../src/ExcludeFolders/WhitelistFolder';
import { WhitelistedPattern } from '../../src/ExcludeFolders/WhitelistPattern';
import ExcludedFolderSettings from '../../src/ExcludeFolders/modals/ExcludeFolderSettings';
import PatternSettings from '../../src/ExcludeFolders/modals/PatternSettings';
import WhitelistedFoldersSettings from '../../src/ExcludeFolders/modals/WhitelistedFoldersSettings';
import WhitelistFolderSettings from '../../src/ExcludeFolders/modals/WhitelistFolderSettings';
import WhitelistPatternSettings from '../../src/ExcludeFolders/modals/WhitelistPatternSettings';
import { refreshAllFolderStyles } from '../../src/functions/styleFunctions';
import { SettingsTab } from '../../src/settings/SettingsTab';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';
import { getDialog, getTexts, showDialogs, type } from './dialogs';

type Rule = Record<string, unknown>;

interface RuleDialog {
	list: 'excludeFolders' | 'whitelistFolders';
	createRule: (plugin: FolderNotesPlugin) => object;
	createDialog: (plugin: FolderNotesPlugin, rule: never) => Modal;
	/** The name of each toggle, and the property of the rule that it changes. */
	toggles: [string, string][];
	/** Turns folder notes on. The last toggle, for collapsing, is there only then. */
	folderNotesOn: Rule;
}

const DIALOGS: Record<string, RuleDialog> = {
	'an excluded folder': {
		list: 'excludeFolders',
		createRule: (plugin) => new ExcludedFolder('Garden', 0, undefined, plugin),
		createDialog: (plugin, rule) => new ExcludedFolderSettings(plugin.app, plugin, rule),
		toggles: [
			['Include subfolders', 'subFolders'],
			['Disable folder name sync', 'disableSync'],
			['Don\'t show folder in folder overview', 'excludeFromFolderOverview'],
			['Show folder note in the file explorer', 'showFolderNote'],
			['Disable auto creation of folder notes in this folder', 'disableAutoCreate'],
			['Disable open folder note', 'disableFolderNote'],
			['Collapse folder when opening folder note', 'enableCollapsing'],
		],
		folderNotesOn: { disableFolderNote: false },
	},
	'an excluded pattern': {
		list: 'excludeFolders',
		createRule: (plugin) => new ExcludePattern('Gard*', 0, undefined, plugin),
		createDialog: (plugin, rule) => new PatternSettings(plugin.app, plugin, rule),
		toggles: [
			['Include subfolders', 'includeSubfolders'],
			['Disable folder name sync', 'disableSync'],
			['Disable auto creation of folder notes in this folder', 'disableAutoCreate'],
			['Don\'t show folder in folder overview', 'excludeFromFolderOverview'],
			['Show folder note in the file explorer', 'showFolderNote'],
			['Disable open folder note', 'disableFolderNote'],
			['Collapse folder when opening folder note', 'enableCollapsing'],
		],
		folderNotesOn: { disableFolderNote: false },
	},
	'a whitelisted folder': {
		list: 'whitelistFolders',
		createRule: (plugin) => new WhitelistedFolder('Garden', 0, undefined, plugin),
		createDialog: (plugin, rule) => new WhitelistFolderSettings(plugin.app, plugin, rule),
		toggles: [
			['Include subfolders', 'subFolders'],
			['Enable folder name sync', 'enableSync'],
			['Show folder in folder overview', 'showInFolderOverview'],
			['Hide folder note in file explorer', 'hideInFileExplorer'],
			['Allow auto creation of folder notes in this folder', 'enableAutoCreate'],
			['Open folder note when clicking on the folder', 'enableFolderNote'],
			['Don\'t collapse folder when opening folder note', 'disableCollapsing'],
		],
		folderNotesOn: { enableFolderNote: true },
	},
	'a whitelisted pattern': {
		list: 'whitelistFolders',
		createRule: (plugin) => new WhitelistedPattern('Gard*', 0, undefined, plugin),
		createDialog: (plugin, rule) => new WhitelistPatternSettings(plugin.app, plugin, rule),
		toggles: [
			['Enable folder name sync', 'enableSync'],
			['Allow auto creation of folder notes in this folder', 'enableAutoCreate'],
			['Show folder in folder overview', 'showInFolderOverview'],
			['Hide folder note in file explorer', 'hideInFileExplorer'],
			['Open folder note when clicking on the folder', 'enableFolderNote'],
			['Don\'t collapse folder when opening folder note', 'disableCollapsing'],
		],
		folderNotesOn: { enableFolderNote: true },
	},
};

const NOTE = 'Garden/Garden.md';
const SUBFOLDER_NOTE = 'Garden/Shed/Shed.md';

// Changing a rule saves the settings, and the rest runs after that.
const settle = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

function openRuleDialog(name: string, changes: Rule = {}): {
	dialog: Modal;
	plugin: FolderNotesPlugin;
	rule: Rule;
	getSaved(): Promise<Rule>;
	/** Whether the file explorer shows a file as a folder note. */
	isMarked(path: string): boolean;
} {
	const { list, createRule, createDialog, folderNotesOn } = DIALOGS[name];
	const plugin = createPlugin({ [NOTE]: '', [SUBFOLDER_NOTE]: '' });
	const rule = Object.assign(createRule(plugin), folderNotesOn, changes) as Rule;
	plugin.settings[list] = [rule] as never;
	// As while the settings are open: saving them doesn't draw the marks again by itself.
	plugin.settingsOpened = true;
	const fileExplorer = createFileExplorer(plugin);
	refreshAllFolderStyles(true, plugin);
	const dialog = createDialog(plugin, rule as never);
	dialog.open();
	return {
		dialog,
		plugin,
		rule,
		getSaved: async () => (await plugin.loadData() as Record<string, Rule[]>)[list][0],
		isMarked: (path) => fileExplorer.getClasses(path).includes('is-folder-note'),
	};
}

const getNames = (): (string | null)[] => getTexts('.setting-item-name');

function getToggle(name: string): HTMLElement {
	return getDialog()!.findAll('.setting-item')[getNames().indexOf(name)].find('.checkbox-container');
}

beforeEach(() => {
	showDialogs();
	// The search field of obsidian-test-mocks doesn't have this property of the real one.
	vi.spyOn(SearchComponent.prototype, 'constructor4__').mockImplementation(function (
		this: SearchComponent, containerEl,
	) {
		Object.assign(this, { containerEl });
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

it('the settings of a pattern from before "Include subfolders" show it as off', () => {
	openRuleDialog('an excluded pattern', { includeSubfolders: undefined });

	expect(getToggle('Include subfolders').hasClass('is-enabled')).toBe(false);
});

describe.each(Object.entries(DIALOGS))('the settings of %s', (dialogName, { toggles, folderNotesOn }) => {
	it('have a toggle for each property', () => {
		openRuleDialog(dialogName);

		expect(getNames()).toEqual(toggles.map(([name]) => name));
	});

	it.each(toggles.flatMap(([name, key]): [string, string, boolean][] => [
		[name, key, true], [name, key, false],
	]).filter(([, key, value]) => !(key in folderNotesOn) || folderNotesOn[key] === value))(
		'"%s" changes and saves %s, which was %s', async (name, key, value) => {
			const { rule, getSaved } = openRuleDialog(dialogName, { [key]: value });
			const expected = { ...rule, [key]: !value };
			expect(getToggle(name).hasClass('is-enabled')).toBe(value);

			getToggle(name).click();
			await settle();

			expect({ ...rule }).toEqual(expected);
			expect((await getSaved())[key]).toBe(!value);
		});

	it('are gone after the dialog is closed', () => {
		const { dialog } = openRuleDialog(dialogName);

		dialog.close();

		expect(dialog.contentEl.childElementCount).toBe(0);
	});

	it('have no toggle for collapsing while folder notes are off', async () => {
		const { rule, getSaved } = openRuleDialog(dialogName);
		const [folderNoteToggle, collapseToggle] = toggles.slice(-2).map(([name]) => name);

		getToggle(folderNoteToggle).click();
		await settle();
		expect(getNames()).not.toContain(collapseToggle);

		getToggle(folderNoteToggle).click();
		await settle();
		expect(getNames()).toEqual(toggles.map(([name]) => name));
		expect(rule).toMatchObject(folderNotesOn);
		expect(await getSaved()).toMatchObject(folderNotesOn);
	});
});

describe('the marks in the file explorer', () => {
	it.each(['an excluded folder', 'an excluded pattern'])(
		'follow "Show folder note in the file explorer" of %s', async (name) => {
			const { isMarked } = openRuleDialog(name);
			expect(isMarked(NOTE)).toBe(true);

			getToggle('Show folder note in the file explorer').click();
			await settle();
			expect(isMarked(NOTE)).toBe(false);

			getToggle('Show folder note in the file explorer').click();
			await settle();
			expect(isMarked(NOTE)).toBe(true);
		});

	it('follow "Show folder note in the file explorer" in the subfolders of an excluded folder too', async () => {
		const { isMarked } = openRuleDialog('an excluded folder', { subFolders: true });
		expect(isMarked(SUBFOLDER_NOTE)).toBe(true);

		getToggle('Show folder note in the file explorer').click();
		await settle();

		expect(isMarked(SUBFOLDER_NOTE)).toBe(false);
	});

	it.each(['a whitelisted folder', 'a whitelisted pattern'])('follow "Hide folder note in file explorer" of %s', async (name) => {
		const { isMarked, plugin } = openRuleDialog(name);
		plugin.settings.excludeFolders = [new ExcludedFolder('Garden', 0, undefined, plugin)];
		refreshAllFolderStyles(true, plugin);
		expect(isMarked(NOTE)).toBe(false);

		getToggle('Hide folder note in file explorer').click();
		await settle();
		expect(isMarked(NOTE)).toBe(true);

		getToggle('Hide folder note in file explorer').click();
		await settle();
		expect(isMarked(NOTE)).toBe(false);
	});

	it.each([
		['an excluded folder', { subFolders: false }],
		['an excluded pattern', { includeSubfolders: false }],
	])('follow "Include subfolders" of %s', async (name, changes) => {
		const { isMarked } = openRuleDialog(name, { ...changes, showFolderNote: true });
		expect(isMarked(SUBFOLDER_NOTE)).toBe(true);

		getToggle('Include subfolders').click();
		await settle();

		expect(isMarked(SUBFOLDER_NOTE)).toBe(false);
	});

});

describe('the dialog with the whitelisted folders', () => {
	it('adds a folder', async () => {
		const plugin = createPlugin({ 'Garden/': '', 'Yard/': '' });
		plugin.settings.whitelistFolders = [new WhitelistedFolder('Garden', 0, undefined, plugin)];
		const settingsTab = new SettingsTab(plugin.app, plugin);
		settingsTab.plugin = plugin;
		plugin.settingsTab = settingsTab;
		new WhitelistedFoldersSettings(settingsTab).open();
		const getInputs = (): HTMLInputElement[] =>
			getDialog()!.findAll('.fn-exclude-folder-list input') as HTMLInputElement[];
		expect(getInputs().map(({ value }) => value)).toEqual(['Garden']);

		getDialog()!.find('button[aria-label="Add whitelisted folder"]').click();
		expect(getInputs().map(({ value }) => value)).toEqual(['Garden', '']);
		expect(plugin.settings.whitelistFolders).toHaveLength(2);
		type(getInputs()[1], 'Yard');
		await settle();

		const { whitelistFolders } = await plugin.loadData() as typeof plugin.settings;
		expect(whitelistFolders.map(({ path, position }) => [path, position])).toEqual([['Garden', 0], ['Yard', 1]]);
	});

	it('is empty after it is closed', () => {
		const plugin = createPlugin();
		const settingsTab = new SettingsTab(plugin.app, plugin);
		settingsTab.plugin = plugin;
		const dialog = new WhitelistedFoldersSettings(settingsTab);
		dialog.open();

		dialog.close();

		expect(dialog.contentEl.childElementCount).toBe(0);
	});
});
