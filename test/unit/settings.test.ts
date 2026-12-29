import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/settings/SettingsTab';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';

describe('loadSettings', () => {
	it('uses the defaults when nothing was saved', async () => {
		const plugin = createPlugin();

		await plugin.loadSettings();

		expect(plugin.settings).toEqual({
			...DEFAULT_SETTINGS,
			oldFolderNoteName: DEFAULT_SETTINGS.folderNoteName,
		});
	});

	it.each([
		[true, false],
		[false, true],
	])('turns the old allowWhitespaceCollapsing: %s into stopWhitespaceCollapsing: %s', async (
		allowWhitespaceCollapsing, stopWhitespaceCollapsing,
	) => {
		const plugin = createPlugin();
		await plugin.saveData({ allowWhitespaceCollapsing });

		await plugin.loadSettings();

		expect(plugin.settings.stopWhitespaceCollapsing).toBe(stopWhitespaceCollapsing);
		expect(plugin.settings).not.toHaveProperty('allowWhitespaceCollapsing');
	});

	it('fills in the overview settings that a saved overview lacks', async () => {
		const plugin = createPlugin();
		await plugin.saveData({ defaultOverview: { depth: 7 } });

		await plugin.loadSettings();

		expect(plugin.settings.defaultOverview).toEqual({ ...DEFAULT_SETTINGS.defaultOverview, depth: 7 });
	});
});

describe('saveSettings', () => {
	it.each([
		// The settings tab is open, the styles are asked for, and whether the marks are set.
		[false, undefined, true],
		[true, undefined, false],
		[true, true, true],
		[false, false, false],
	])('with the settings open: %s, and the styles asked for: %s, sets the marks: %s', async (
		settingsOpened, reloadStyles, isMarked,
	) => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' });
		const explorer = createFileExplorer(plugin);
		const saveData = vi.spyOn(plugin, 'saveData');
		plugin.settingsOpened = settingsOpened;

		await plugin.saveSettings(reloadStyles);

		expect(saveData).toHaveBeenCalledExactlyOnceWith(plugin.settings);
		expect(explorer.getClasses('Garden').includes('has-folder-note')).toBe(isMarked);
	});
});
