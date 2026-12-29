import { describe, expect, it } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ExcludePattern } from '../../src/ExcludeFolders/ExcludePattern';
import { WhitelistedFolder } from '../../src/ExcludeFolders/WhitelistFolder';
import { WhitelistedPattern } from '../../src/ExcludeFolders/WhitelistPattern';
import { getDetachedFolder, getExcludedFolder } from '../../src/ExcludeFolders/functions/folderFunctions';
import { getExcludedFoldersByPattern } from '../../src/ExcludeFolders/functions/patternFunctions';
import {
	getWhitelistedFoldersByPattern,
} from '../../src/ExcludeFolders/functions/whitelistPatternFunctions';
import { refreshAllFolderStyles } from '../../src/functions/styleFunctions';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';

function excludeFolder(
	plugin: FolderNotesPlugin, path: string, options: Partial<ExcludedFolder> = {},
): void {
	const folder = new ExcludedFolder(path, plugin.settings.excludeFolders.length, undefined, plugin);
	plugin.settings.excludeFolders.push(Object.assign(folder, options));
}

function excludePattern(
	plugin: FolderNotesPlugin, pattern: string, options: Partial<ExcludePattern> = {},
): void {
	const item = new ExcludePattern(pattern, plugin.settings.excludeFolders.length, undefined, plugin);
	plugin.settings.excludeFolders.push(Object.assign(item, options));
}

function whitelistFolder(
	plugin: FolderNotesPlugin, path: string, options: Partial<WhitelistedFolder> = {},
): void {
	const folder = new WhitelistedFolder(path, plugin.settings.whitelistFolders.length, undefined, plugin);
	plugin.settings.whitelistFolders.push(Object.assign(folder, options));
}

function whitelistPattern(
	plugin: FolderNotesPlugin, pattern: string, options: Partial<WhitelistedPattern> = {},
): void {
	const item = new WhitelistedPattern(pattern, plugin.settings.whitelistFolders.length, undefined, plugin);
	plugin.settings.whitelistFolders.push(Object.assign(item, options));
}

describe('patterns', () => {
	it.each([
		['Arch*', 'Archive', true],
		['Arch*', 'My Archive', false],
		['*ive', 'Archive', true],
		['*ive', 'Archives', false],
		['*chi*', 'Archive', true],
		['*chi*', 'Garden', false],
		['{regex}^\\d{4}$', '2024', true],
		['{regex}^\\d{4}$', '2024-01', false],
		['{regex} ^A', 'Archive', true],
		['{regex}(', 'Archive', false],
		['{regex} ', 'Archive', false],
		[' Arch* ', 'Archive', true],
		['Archive', 'Archive', false],
		['', 'Archive', false],
	])('"%s" on the folder %s: %s', (pattern, folderName, isMatch) => {
		const plugin = createPlugin();
		// Rules for a folder are in the same lists, and are not patterns.
		excludeFolder(plugin, 'Yard', { string: '*' });
		whitelistFolder(plugin, 'Yard', { string: '*' });
		excludePattern(plugin, pattern);
		whitelistPattern(plugin, pattern);

		expect(getExcludedFoldersByPattern(plugin, folderName)).toHaveLength(isMatch ? 1 : 0);
		expect(getWhitelistedFoldersByPattern(plugin, folderName)).toHaveLength(isMatch ? 1 : 0);
	});

	it('covers the subfolders of a matching folder only when asked to (#362)', () => {
		const plugin = createPlugin();
		excludePattern(plugin, 'Arch*', { disableFolderNote: true });
		expect(getExcludedFolder(plugin, 'Archive', true)?.disableFolderNote).toBe(true);
		expect(getExcludedFolder(plugin, 'Archive/2024/May', true)).toBeUndefined();

		plugin.settings.excludeFolders = [];
		excludePattern(plugin, 'Arch*', { disableFolderNote: true, includeSubfolders: true });
		expect(getExcludedFolder(plugin, 'Archive/2024/May', true)?.disableFolderNote).toBe(true);
	});

	it.each(['md', 'canvas'])('treats the path of a %s note as that of its folder', (extension) => {
		const plugin = createPlugin();
		excludePattern(plugin, 'Arch*', { includeSubfolders: true });
		excludePattern(plugin, 'Plan*');

		expect(getExcludedFolder(plugin, `Archive/2024/Rest.${extension}`, true)).toBeDefined();
		expect(getExcludedFolder(plugin, `Plans/Rest.${extension}`, true)).toBeDefined();
		expect(getExcludedFolder(plugin, `Garden/Plans.${extension}`, true)).toBeUndefined();
	});
});

describe('excluded folders', () => {
	it('covers the folder itself, and its subfolders if they are included', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', { subFolders: true });
		excludeFolder(plugin, 'Templates', { subFolders: false });

		expect(getExcludedFolder(plugin, 'Archive', true)).toBeDefined();
		expect(getExcludedFolder(plugin, 'Archive/2024/May', true)).toBeDefined();
		expect(getExcludedFolder(plugin, 'Archive 2', true)).toBeUndefined();
		expect(getExcludedFolder(plugin, 'Templates', true)).toBeDefined();
		expect(getExcludedFolder(plugin, 'Templates/Daily', true)).toBeUndefined();
	});

	it('leaves out detached folders when asked to', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Garden', { detached: true });

		expect(getExcludedFolder(plugin, 'Garden', true)?.detached).toBe(true);
		expect(getExcludedFolder(plugin, 'Garden', false)).toBeUndefined();
	});

	it('finds the detached folder with a path', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive');
		excludeFolder(plugin, 'Garden', { detached: true });

		expect(getDetachedFolder(plugin, 'Garden')?.path).toBe('Garden');
		expect(getDetachedFolder(plugin, 'Archive')).toBeUndefined();
		expect(getDetachedFolder(plugin, 'Yard')).toBeUndefined();
	});

	it('covers no folder while the path of the excluded folder is empty', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, '', { subFolders: true });

		expect(getExcludedFolder(plugin, 'Garden', true)).toBeUndefined();
		expect(getExcludedFolder(plugin, '', true)).toBeUndefined();
	});

	it('leaves out the patterns when asked for the path only', () => {
		const plugin = createPlugin();
		excludePattern(plugin, 'Arch*');

		expect(getExcludedFolder(plugin, 'Archive', true)).toBeDefined();
		expect(getExcludedFolder(plugin, 'Archive', true, true)).toBeUndefined();
	});

	it('lets the settings of a folder win over those of a pattern', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', { disableFolderNote: false, disableSync: true });
		excludePattern(plugin, 'Arch*', { disableFolderNote: true, disableSync: false });

		expect(getExcludedFolder(plugin, 'Archive', true)).toMatchObject({
			disableFolderNote: false, disableSync: true,
		});
	});
});

describe('whitelisted folders', () => {
	const EVERYTHING_OFF = {
		disableAutoCreate: true,
		disableFolderNote: true,
		disableSync: true,
		excludeFromFolderOverview: true,
		subFolders: true,
	};

	it.each([
		['enableAutoCreate', 'disableAutoCreate'],
		['enableFolderNote', 'disableFolderNote'],
		['enableSync', 'disableSync'],
		['showInFolderOverview', 'excludeFromFolderOverview'],
	] as const)('%s turns %s off, and nothing else', (whitelistOption, excludeOption) => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', EVERYTHING_OFF);
		whitelistFolder(plugin, 'Archive/Best', { [whitelistOption]: true });

		expect(getExcludedFolder(plugin, 'Archive/Rest', true)).toMatchObject({
			disableAutoCreate: true,
			disableFolderNote: true,
			disableSync: true,
			excludeFromFolderOverview: true,
		});
		expect(getExcludedFolder(plugin, 'Archive/Best', true)).toMatchObject({
			disableAutoCreate: true,
			disableFolderNote: true,
			disableSync: true,
			excludeFromFolderOverview: true,
			[excludeOption]: false,
		});
	});

	it('show the folder note and let the folder collapse, unless told otherwise', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive');
		expect(getExcludedFolder(plugin, 'Archive', true)).toMatchObject({
			enableCollapsing: false, showFolderNote: false,
		});

		whitelistFolder(plugin, 'Archive');

		expect(getExcludedFolder(plugin, 'Archive', true)).toMatchObject({
			enableCollapsing: true, showFolderNote: true,
		});
	});

	it('cover their subfolders only when these are included', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', EVERYTHING_OFF);
		whitelistFolder(plugin, 'Archive/Best', { enableFolderNote: true, subFolders: true });
		whitelistFolder(plugin, 'Archive/New', { enableFolderNote: true, subFolders: false });

		expect(getExcludedFolder(plugin, 'Archive/Best/May', true)?.disableFolderNote).toBe(false);
		expect(getExcludedFolder(plugin, 'Archive/Best/May/Week 1', true)?.disableFolderNote).toBe(false);
		expect(getExcludedFolder(plugin, 'Archive/New', true)?.disableFolderNote).toBe(false);
		expect(getExcludedFolder(plugin, 'Archive/New/May', true)?.disableFolderNote).toBe(true);
	});

	it('can be a pattern', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', EVERYTHING_OFF);
		whitelistPattern(plugin, 'Best*', { enableFolderNote: true, subFolders: false });

		expect(getExcludedFolder(plugin, 'Archive/Best of May', true)?.disableFolderNote).toBe(false);
		expect(getExcludedFolder(plugin, 'Archive/Rest', true)?.disableFolderNote).toBe(true);
	});

	it('do not exclude a folder that no rule excludes', () => {
		const plugin = createPlugin();
		whitelistFolder(plugin, 'Garden');

		expect(getExcludedFolder(plugin, 'Garden', true)).toBeUndefined();
	});

	it('have no effect on a detached folder, or when they are ignored', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Garden', { ...EVERYTHING_OFF, detached: true });
		excludeFolder(plugin, 'Archive', EVERYTHING_OFF);
		whitelistFolder(plugin, 'Garden', { enableFolderNote: true });
		whitelistFolder(plugin, 'Archive', { enableFolderNote: true });

		expect(getExcludedFolder(plugin, 'Garden', true)?.disableFolderNote).toBe(true);
		expect(getExcludedFolder(plugin, 'Archive', true, false, true)?.disableFolderNote).toBe(true);
		expect(getExcludedFolder(plugin, 'Archive', true)?.disableFolderNote).toBe(false);
	});
});

describe('a new rule', () => {
	const DEFAULTS = {
		disableAutoCreate: false,
		disableFolderNote: true,
		disableSync: false,
		enableCollapsing: true,
		excludeFromFolderOverview: true,
		showFolderNote: true,
		subFolders: false,
	};

	it('for an excluded folder starts with the default settings', () => {
		const plugin = createPlugin();
		Object.assign(plugin.settings.excludeFolderDefaultSettings, DEFAULTS);

		expect(new ExcludedFolder('Garden', 2, 'my-id', plugin)).toEqual({
			...DEFAULTS,
			detached: false,
			hideInSettings: false,
			id: 'my-id',
			path: 'Garden',
			position: 2,
			string: '',
			type: 'folder',
		});
	});

	it('for an excluded pattern starts with the default settings of patterns', () => {
		const plugin = createPlugin();
		Object.assign(plugin.settings.excludePatternDefaultSettings, DEFAULTS, { includeSubfolders: true });

		expect(new ExcludePattern('Arch*', 2, 'my-id', plugin)).toEqual({
			...DEFAULTS,
			detached: false,
			hideInSettings: false,
			id: 'my-id',
			includeSubfolders: true,
			path: '',
			position: 2,
			string: 'Arch*',
			type: 'pattern',
		});

		// Settings saved by an older version don't have this one.
		delete plugin.settings.excludePatternDefaultSettings.includeSubfolders;
		expect(new ExcludePattern('Arch*', 2, 'my-id', plugin).includeSubfolders).toBe(false);
	});

	it('for the whitelist enables nothing yet', () => {
		const plugin = createPlugin();
		plugin.settings.excludeFolderDefaultSettings.subFolders = false;
		const common = {
			disableCollapsing: false,
			enableAutoCreate: false,
			enableFolderNote: false,
			enableSync: false,
			hideInFileExplorer: false,
			hideInSettings: false,
			id: 'my-id',
			position: 2,
			showInFolderOverview: false,
		};

		expect(new WhitelistedFolder('Garden', 2, 'my-id', plugin)).toEqual({
			...common, path: 'Garden', string: '', subFolders: false, type: 'folder',
		});
		expect(new WhitelistedPattern('Arch*', 2, 'my-id', plugin)).toEqual({
			...common, path: '', string: 'Arch*', subFolders: true, type: 'pattern',
		});
	});

	it.each([ExcludedFolder, ExcludePattern, WhitelistedFolder, WhitelistedPattern])(
		'gets an id of its own (%o)', (Rule) => {
			const plugin = createPlugin();
			const first = new Rule('x', 0, undefined, plugin);
			const second = new Rule('x', 1, undefined, plugin);

			expect(first.id).toBeTruthy();
			expect(first.id).not.toBe(second.id);
		},
	);
});

describe('the marks in the file explorer', () => {
	it.each([true, false])('are there unless folder notes are turned off: %s', (disableFolderNote) => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		const explorer = createFileExplorer(plugin);
		excludeFolder(plugin, 'Garden', { disableFolderNote });

		refreshAllFolderStyles(true, plugin);

		expect(explorer.getClasses('Garden').includes('has-folder-note')).toBe(!disableFolderNote);
		expect(explorer.getClasses('Garden/Garden.md').includes('is-folder-note')).toBe(!disableFolderNote);
	});
});
