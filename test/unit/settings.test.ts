import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/settings/SettingsTab';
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
