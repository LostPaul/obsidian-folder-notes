import { describe, expect, it } from 'vitest';
import {
	click, clickCollapseIcon, closeSettings, createFiles, getExplorerItem, openSettings, resetObsidianForEachTest,
	setPluginEnabled,
} from './obsidian';

resetObsidianForEachTest();

describe('the file explorer', () => {
	it('underlines a folder with a folder note and hides the note', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '', 'Yard/Tools.md': '' });

		await clickCollapseIcon('Garden');

		await expect.poll(() => getExplorerItem('Garden/Plants.md')).not.toBeNull();
		expect(await getExplorerItem('Garden')).toEqual({ isCollapsed: false, isUnderlined: true });
		expect(await getExplorerItem('Garden/Garden.md')).toBeNull();
		expect(await getExplorerItem('Yard')).toEqual({ isCollapsed: true, isUnderlined: false });
	});

	it('shows the folder note after the setting is changed', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await clickCollapseIcon('Garden');
		await expect.poll(() => getExplorerItem('Garden/Plants.md')).not.toBeNull();

		await openSettings('File explorer');
		await click({ selector: '.checkbox-container', setting: 'Hide folder note' });
		await closeSettings();

		await expect.poll(() => getExplorerItem('Garden/Garden.md')).not.toBeNull();
	});

	it('shows every note while the plugin is off, and marks the folder again when it is back on', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await clickCollapseIcon('Garden');
		await expect.poll(() => getExplorerItem('Garden/Plants.md')).not.toBeNull();

		await setPluginEnabled(false);
		await expect.poll(() => getExplorerItem('Garden/Garden.md')).not.toBeNull();
		expect(await getExplorerItem('Garden')).toEqual({ isCollapsed: false, isUnderlined: false });

		await setPluginEnabled(true);
		await expect.poll(() => getExplorerItem('Garden/Garden.md')).toBeNull();
		expect(await getExplorerItem('Garden')).toEqual({ isCollapsed: false, isUnderlined: true });
	});
});
