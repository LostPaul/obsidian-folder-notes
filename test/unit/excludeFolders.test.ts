import { describe, expect, it } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { ExcludePattern } from '../../src/ExcludeFolders/ExcludePattern';
import { WhitelistedFolder } from '../../src/ExcludeFolders/WhitelistFolder';
import { getExcludedFolder } from '../../src/ExcludeFolders/functions/folderFunctions';
import { getExcludedFolderByPattern } from '../../src/ExcludeFolders/functions/patternFunctions';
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

describe('exclude patterns', () => {
	it.each([
		['Arch*', 'Archive', true],
		['Arch*', 'My Archive', false],
		['*ive', 'Archive', true],
		['*ive', 'Archives', false],
		['*chi*', 'Archive', true],
		['*chi*', 'Garden', false],
		['{regex}^\\d{4}$', '2024', true],
		['{regex}^\\d{4}$', '2024-01', false],
		['{regex}(', 'Archive', false],
		['Archive', 'Archive', false],
	])('%s on the folder %s: %s', (pattern, folderName, isMatch) => {
		const plugin = createPlugin();
		excludePattern(plugin, pattern);

		expect(getExcludedFolderByPattern(plugin, folderName) !== undefined).toBe(isMatch);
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

	it('lets a whitelisted folder override the exclusion', () => {
		const plugin = createPlugin();
		excludeFolder(plugin, 'Archive', { subFolders: true, disableFolderNote: true });
		const whitelisted = new WhitelistedFolder('Archive/Best', 0, undefined, plugin);
		whitelisted.enableFolderNote = true;
		plugin.settings.whitelistFolders.push(whitelisted);

		expect(getExcludedFolder(plugin, 'Archive/Rest', true)?.disableFolderNote).toBe(true);
		expect(getExcludedFolder(plugin, 'Archive/Best', true)?.disableFolderNote).toBe(false);
	});
});
