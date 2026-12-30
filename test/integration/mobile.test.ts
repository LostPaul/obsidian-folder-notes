import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { disableMobileLayout, enableMobileLayout } from 'obsidian-integration-testing';
import {
	changeSettings, chooseInMenu, clickButton, clickFolder, createFiles, getActiveFile, getExplorerItem, getPaths,
	getSavedSettings, resetObsidianForEachTest, vaultPath,
} from './obsidian';

// The layout that Obsidian has on a phone, in the desktop app. It is no test of the Android or iOS app.
beforeAll(() => enableMobileLayout({ vaultPath }));
afterAll(() => disableMobileLayout({ vaultPath }));

resetObsidianForEachTest();

describe('on a phone', () => {
	it('opens the folder note of a folder', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await clickFolder('Garden');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
		// The note is in front of the file explorer then. The next test can only open it again once it is gone.
		await expect.poll(() => getExplorerItem('Garden')).toBeNull();
	});

	it('expands the folder instead if the settings say so', async () => {
		await changeSettings({ disableOpenFolderNoteOnClick: true });
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await clickFolder('Garden');

		await expect.poll(async () => (await getExplorerItem('Garden'))?.isCollapsed).toBe(false);
		expect(await getActiveFile()).toBeNull();
	});

	it('deletes a folder note and doesn\'t ask again', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		// There are no submenus on a phone.
		await chooseInMenu('Garden', 'Delete folder note');
		await clickButton('Delete and don\'t ask again');

		await expect.poll(getPaths).toEqual(['Garden/', 'Garden/Plants.md']);
		expect((await getSavedSettings()).showDeleteConfirmation).toBe(false);
	});
});
