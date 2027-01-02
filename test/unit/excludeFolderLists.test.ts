import { Modal, Platform } from 'obsidian';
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
import { SettingsTab } from '../../src/settings/SettingsTab';
import { refreshAllFolderStyles } from '../../src/functions/styleFunctions';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';

interface RuleList {
	plugin: FolderNotesPlugin;
	/** The text in the field of each row. */
	getShown(): (string | undefined)[];
	/** The path or the pattern of each stored rule, by position. */
	getStored(): string[];
	getPositions(): number[];
	/** The same as `getStored()`, from the saved settings. */
	getSaved(): Promise<string[]>;
	click(row: number, tooltip: string): Promise<void>;
	type(row: number, text: string): Promise<void>;
	getTooltips(row: number): (string | null)[];
}

type RuleListKey = 'excludeFolders' | 'whitelistFolders';

const getName = ({ type, string, path }: { type: string; string: string; path: string }): string =>
	type === 'pattern' ? string : path;

const isPattern = (rule: string): boolean => rule.includes('*');

// Changing a rule saves the settings, and the rest runs after that.
const settle = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

/** What changes, the rules after it, and the change itself. The rules before it are `Garden` and `x*`. */
const CHANGES: [string, string[], (list: RuleList) => Promise<void>][] = [
	['a new path', ['Attic', 'x*'], (list) => list.type(0, 'Attic')],
	['a folder that became a pattern', ['x*', 'Gar*'], (list) => list.type(0, 'Gar*')],
	['a new pattern', ['Garden', 'y*'], (list) => list.type(1, 'y*')],
	['a moved folder', ['x*', 'Garden'], (list) => list.click(0, 'Move down')],
	['a moved pattern', ['x*', 'Garden'], (list) => list.click(1, 'Move up')],
	['a deleted folder', ['x*'], (list) => list.click(0, 'Delete excluded folder')],
	['a deleted pattern', ['Garden'], (list) => list.click(1, 'Delete pattern')],
];

function createRuleList(key: RuleListKey, rules: string[], positions = [...rules.keys()]): RuleList {
	const plugin = createPlugin({ 'Attic/': '', 'Garden/': '', 'Yard/': '' });
	const { settings } = plugin;
	const Folder = key === 'excludeFolders' ? ExcludedFolder : WhitelistedFolder;
	const Pattern = key === 'excludeFolders' ? ExcludePattern : WhitelistedPattern;
	settings[key] = rules.map((rule, index) =>
		new (isPattern(rule) ? Pattern : Folder)(rule, positions[index], undefined, plugin)) as never;

	const settingsTab = new SettingsTab(plugin.app, plugin);
	settingsTab.plugin = plugin;
	plugin.settingsTab = settingsTab;
	let containerEl: HTMLElement;
	if (key === 'excludeFolders') {
		// The settings of Obsidian below 1.13, where a refresh draws the page again.
		settings.settingsTab = settingsTab.TABS.EXCLUDE_FOLDERS.id;
		settings.persistentSettingsTab.afterChangingTab = true;
		vi.spyOn(settingsTab, 'refresh').mockImplementation(() => settingsTab.display());
		settingsTab.display();
		({ containerEl } = settingsTab);
	} else {
		const dialog = new WhitelistedFoldersSettings(settingsTab);
		dialog.onOpen();
		containerEl = dialog.contentEl;
	}

	const getRow = (row: number): HTMLElement => containerEl.findAll('.fn-exclude-folder-list')[row];
	const getSorted = (): (typeof settings)[typeof key][number][] =>
		[...settings[key]].sort((a, b) => a.position - b.position);
	return {
		plugin,
		getShown: () => containerEl.findAll('.fn-exclude-folder-list').map((rowEl) => rowEl.querySelector('input')?.value),
		getStored: () => getSorted().map(getName),
		getPositions: () => getSorted().map((rule) => rule.position),
		getSaved: async () => {
			const saved = await plugin.loadData() as typeof settings;
			return [...saved[key]].sort((a, b) => a.position - b.position).map(getName);
		},
		click: (row, tooltip) => {
			getRow(row).find(`button[aria-label="${tooltip}"]`).click();
			return settle();
		},
		type: (row, text) => {
			const inputEl = getRow(row).find('input') as HTMLInputElement;
			inputEl.value = text;
			inputEl.dispatchEvent(new Event('input'));
			return settle();
		},
		getTooltips: (row) => getRow(row).findAll('button').map((buttonEl) => buttonEl.getAttribute('aria-label')),
	};
}

beforeEach(() => {
	vi.spyOn(Modal.prototype, 'open').mockImplementation(() => undefined);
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

describe.each<RuleListKey>(['excludeFolders', 'whitelistFolders'])('the list of %s', (key) => {
	it('shows the folders and the patterns by position', () => {
		const list = createRuleList(key, ['Garden', 'x*', 'Yard']);

		expect(list.getShown()).toEqual(['Garden', 'x*', 'Yard']);
	});

	it.each([
		['Move down', 0, ['Yard', 'Garden', 'x*', 'y*']],
		['Move down', 1, ['Garden', 'x*', 'Yard', 'y*']],
		['Move down', 2, ['Garden', 'Yard', 'y*', 'x*']],
		['Move down', 3, ['Garden', 'Yard', 'x*', 'y*']],
		['Move up', 0, ['Garden', 'Yard', 'x*', 'y*']],
		['Move up', 1, ['Yard', 'Garden', 'x*', 'y*']],
		['Move up', 2, ['Garden', 'x*', 'Yard', 'y*']],
		['Move up', 3, ['Garden', 'Yard', 'y*', 'x*']],
	])('"%s" on row %i', async (tooltip, row, expected) => {
		const list = createRuleList(key, ['Garden', 'Yard', 'x*', 'y*']);

		await list.click(row, tooltip);

		expect(list.getStored()).toEqual(expected);
		expect(list.getPositions()).toEqual([0, 1, 2, 3]);
	});

	it.each([
		['Move down', 0, ['Garden', 'x*', 'Yard']],
		['Move down', 2, ['x*', 'Garden', 'Yard']],
		['Move up', 0, ['x*', 'Garden', 'Yard']],
		['Move up', 1, ['Garden', 'x*', 'Yard']],
	])('"%s" on row %i with a pattern first', async (tooltip, row, expected) => {
		const list = createRuleList(key, ['x*', 'Garden', 'Yard']);

		await list.click(row, tooltip);

		expect(list.getStored()).toEqual(expected);
		expect(list.getPositions()).toEqual([0, 1, 2]);
	});

	describe.each([
		['a folder', ['Garden', 'x*', 'Yard']],
		['a pattern', ['x*', 'Garden', 'Yard']],
	])('moves %s with one click', (_, rules) => {
		const [first, second, last] = rules;

		it.each([
			['there is a gap in the positions', [0, 3, 5]],
			['two rules have the same position', [2, 2, 2]],
		])('if %s', async (_case, positions) => {
			const list = createRuleList(key, rules, positions);

			await list.click(0, 'Move down');
			expect(list.getShown()).toEqual([second, first, last]);
			expect(list.getPositions()).toEqual([0, 1, 2]);
			await list.click(1, 'Move up');

			expect(list.getShown()).toEqual(rules);
			expect(await list.getSaved()).toEqual(rules);
		});
	});

	it('takes over the path of an existing folder, and no other path', async () => {
		const list = createRuleList(key, ['Garden', 'x*']);

		await list.type(0, 'Att');
		expect(list.getStored()).toEqual(['Garden', 'x*']);

		await list.type(0, 'Attic');
		expect(list.getStored()).toEqual(['Attic', 'x*']);
	});

	it.each(['Att*', '{regex}^A'])('turns a folder into a pattern when its field says %s', async (text) => {
		const list = createRuleList(key, ['Garden', 'Yard']);

		await list.type(1, text);

		expect(list.getShown()).toEqual(['Garden', text]);
		expect(list.getStored()).toEqual(['Garden', text]);
		expect(list.getPositions()).toEqual([0, 1]);
		expect(list.plugin.settings[key].map((rule) => rule.type)).toEqual(['folder', 'pattern']);
	});

	it('changes a pattern', async () => {
		const list = createRuleList(key, ['Garden', 'x*']);

		await list.type(1, 'y*');

		expect(list.getStored()).toEqual(['Garden', 'y*']);
	});

	it('keeps a pattern whose field is empty as a pattern', async () => {
		const list = createRuleList(key, ['Garden', 'x*', 'Yard']);
		await list.type(1, '');
		expect(list.getStored()).toEqual(['Garden', '', 'Yard']);

		await list.click(1, 'Move up');
		expect(list.getShown()).toEqual(['', 'Garden', 'Yard']);
		await list.click(0, 'Delete pattern');

		expect(list.getStored()).toEqual(['Garden', 'Yard']);
	});

	it('shows the new order after a move', async () => {
		const list = createRuleList(key, ['Garden', 'x*', 'Yard', 'y*']);

		await list.click(0, 'Move down');
		expect(list.getShown()).toEqual(['x*', 'Garden', 'Yard', 'y*']);
		await list.click(0, 'Move down');
		expect(list.getShown()).toEqual(['Garden', 'x*', 'Yard', 'y*']);
		await list.click(2, 'Move up');
		expect(list.getShown()).toEqual(['Garden', 'Yard', 'x*', 'y*']);
		await list.click(3, 'Move up');
		expect(list.getShown()).toEqual(['Garden', 'Yard', 'y*', 'x*']);
	});

	it('numbers the rules again after a pattern is deleted', async () => {
		const list = createRuleList(key, ['x*', 'Garden', 'y*']);

		await list.click(0, 'Delete pattern');

		expect(list.getStored()).toEqual(['Garden', 'y*']);
		expect(list.getPositions()).toEqual([0, 1]);
	});

	it('deletes a folder', async () => {
		const list = createRuleList(key, ['Garden', 'x*', 'Yard']);

		await list.click(0, 'Delete excluded folder');

		expect(list.getShown()).toEqual(['x*', 'Yard']);
		expect(list.getStored()).toEqual(['x*', 'Yard']);
		expect(list.getPositions()).toEqual([0, 1]);
	});

	it('deletes a pattern', async () => {
		const list = createRuleList(key, ['Garden', 'x*', 'y*']);

		await list.click(2, 'Delete pattern');

		expect(list.getShown()).toEqual(['Garden', 'x*']);
		expect(list.getStored()).toEqual(['Garden', 'x*']);
	});

	it.each(CHANGES)('saves %s', async (_, expected, change) => {
		const list = createRuleList(key, ['Garden', 'x*']);

		await change(list);

		expect(await list.getSaved()).toEqual(expected);
	});

	it.each([
		['folder', 'Garden', 'Delete excluded folder'],
		['pattern', 'Gard*', 'Delete pattern'],
	])('shows or hides the folder note again after a %s is deleted', async (_, rule, tooltip) => {
		const list = createRuleList(key, [rule]);
		const { plugin } = list;
		await plugin.app.vault.create('Garden/Garden.md', '');
		if (key === 'excludeFolders') {
			Object.assign(plugin.settings.excludeFolders[0], { showFolderNote: true });
		} else {
			plugin.settings.excludeFolders = [new ExcludedFolder('Garden', 0, undefined, plugin)];
			Object.assign(plugin.settings.whitelistFolders[0], { enableFolderNote: true });
		}
		plugin.settingsOpened = true;
		const fileExplorer = createFileExplorer(plugin);
		refreshAllFolderStyles(true, plugin);
		expect(fileExplorer.getClasses('Garden/Garden.md')).not.toContain('is-folder-note');

		await list.click(0, tooltip);

		expect(fileExplorer.getClasses('Garden/Garden.md')).toContain('is-folder-note');
	});

	it('opens the settings of a folder and of a pattern', async () => {
		const list = createRuleList(key, ['Garden', 'x*']);
		const [folder, pattern] = list.plugin.settings[key];

		await list.click(0, 'Edit folder note');
		await list.click(1, 'Edit pattern');

		const [folderDialog, patternDialog] = vi.mocked(Modal.prototype.open).mock.contexts;
		if (key === 'excludeFolders') {
			expect(folderDialog).toBeInstanceOf(ExcludedFolderSettings);
			expect(folderDialog).toHaveProperty('excludedFolder', folder);
			expect(patternDialog).toBeInstanceOf(PatternSettings);
		} else {
			expect(folderDialog).toBeInstanceOf(WhitelistFolderSettings);
			expect(folderDialog).toHaveProperty('whitelistedFolder', folder);
			expect(patternDialog).toBeInstanceOf(WhitelistPatternSettings);
		}
		expect(patternDialog).toHaveProperty('pattern', pattern);
	});
});

describe('the list of excludeFolders', () => {
	it('moves a rule past one that it does not show', async () => {
		const list = createRuleList('excludeFolders', ['Garden', 'Attic', 'x*']);
		list.plugin.settings.excludeFolders[1].hideInSettings = true;
		list.plugin.settingsTab.display();

		await list.click(0, 'Move down');
		expect(list.getShown()).toEqual(['x*', 'Garden']);
		expect(list.getStored()).toEqual(['x*', 'Attic', 'Garden']);
		await list.click(1, 'Move up');

		expect(list.getShown()).toEqual(['Garden', 'x*']);
		expect(list.getStored()).toEqual(['Garden', 'Attic', 'x*']);
	});

	it('has no buttons to move a rule on a phone', () => {
		vi.spyOn(Platform, 'isDesktop', 'get').mockReturnValue(false);

		const list = createRuleList('excludeFolders', ['Garden', 'x*']);

		expect(list.getTooltips(0)).toEqual(['Edit folder note', 'Delete excluded folder']);
		expect(list.getTooltips(1)).toEqual(['Edit pattern', 'Delete pattern']);
	});
});

describe('the list of whitelistFolders', () => {
	it('does not take the same pattern twice', async () => {
		const list = createRuleList('whitelistFolders', ['x*', 'y*']);

		await list.type(1, 'x*');

		expect(list.getStored()).toEqual(['x*', 'y*']);
	});

	it('takes an empty pattern more than once', async () => {
		const list = createRuleList('whitelistFolders', ['x*', 'y*']);

		await list.type(0, '');
		await list.type(1, '');

		expect(list.getStored()).toEqual(['', '']);
	});
});
