import { describe, expect, it } from 'vitest';
import {
	chooseOption, click, clickButton, createFiles, getPaths, getSavedSettings, openSettings,
	resetObsidianForEachTest, typeInField,
} from './obsidian';

resetObsidianForEachTest();

describe('the settings', () => {
	it('saves a change', async () => {
		await openSettings('Automation', 'General');

		await click({ selector: '.checkbox-container', setting: 'Auto-create on folder creation' });

		await expect.poll(async () => (await getSavedSettings()).autoCreate).toBe(true);
	});

	it('renames the folder notes to the new name', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await openSettings('General');
		await click({ selector: 'input', setting: 'Folder note name template' });
		await typeInField('index');
		await clickButton('Rename existing folder notes');
		await clickButton('Confirm');

		await expect.poll(getPaths).toEqual(['Garden/', 'Garden/Plants.md', 'Garden/index.md']);
	});

	it('moves the folder notes to the new storage location', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await openSettings('General');
		await chooseOption('Storage location', 'In the parent folder');
		await clickButton('Switch');
		await clickButton('Confirm');

		await expect.poll(getPaths).toEqual(['Garden.md', 'Garden/', 'Garden/Plants.md']);
	});
});
