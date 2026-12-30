import { describe, expect, it } from 'vitest';
import {
	changeSettings, chooseInMenu, click, clickFolder, closeSettings, createFiles, getActiveFile,
	getExplorerItem, getPaths, openSettingDialog, openSettings, pressKey, resetObsidianForEachTest,
	typeInField, waitForNothing,
} from './obsidian';

resetObsidianForEachTest();

const EXCLUDE = ['Folder note commands', 'Exclude folder from folder notes'];

describe('an excluded folder', () => {
	it('gets no folder note for its new folders', async () => {
		await changeSettings({ autoCreate: true });
		await createFiles({ 'Garden/Garden.md': '', 'Yard/Yard.md': '' });
		await chooseInMenu('Garden', ...EXCLUDE);

		await createFiles({ 'Garden/Beds/': '', 'Yard/Tools/': '' });

		await expect.poll(getPaths).toContain('Yard/Tools/Tools.md');
		await waitForNothing();
		expect(await getPaths()).not.toContain('Garden/Beds/Beds.md');
	});

	it('expands on a click if folder notes are turned off in it', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await chooseInMenu('Garden', ...EXCLUDE);
		await openSettings('Excluded folders', 'Exclude folders');
		// The second name is the one below Obsidian 1.13.
		await click({ selector: '[aria-label="Edit excluded folder"], [aria-label="Edit folder note"]' });
		await click({ selector: '.checkbox-container', setting: 'Disable open folder note' });
		await pressKey('Escape');
		await closeSettings();

		await clickFolder('Garden');

		await expect.poll(() => getExplorerItem('Garden')).toEqual({ isCollapsed: false, isUnderlined: false });
		expect(await getActiveFile()).toBeNull();
	});

	it('has folder notes again in a whitelisted subfolder', async () => {
		await changeSettings({ autoCreate: true, autoCreateFocusFiles: false });
		await createFiles({ 'Garden/Garden.md': '' });
		await chooseInMenu('Garden', ...EXCLUDE);
		await createFiles({ 'Garden/Beds/': '' });

		await openSettings('Excluded folders', 'Exclude folders');
		await openSettingDialog('Whitelisted folders');
		await click({ selector: '[aria-label="Add whitelisted folder"]' });
		await click({ selector: '.modal input[placeholder="Folder path"]' });
		await typeInField('Garden/Beds');
		await click({ selector: '.suggestion-item', text: 'Garden/Beds' });
		await click({ selector: '[aria-label="Edit folder note"]' });
		await click({
			selector: '.checkbox-container', setting: 'Allow auto creation of folder notes in this folder',
		});
		await createFiles({ 'Garden/Paths/': '', 'Garden/Beds/Roses/': '' });

		await expect.poll(getPaths).toContain('Garden/Beds/Roses/Roses.md');
		await waitForNothing();
		expect(await getPaths()).not.toContain('Garden/Paths/Paths.md');
	});
});
