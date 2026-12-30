import { describe, expect, it } from 'vitest';
import {
	changeSettings, chooseInMenu, clickButton, createFiles, getExplorerItem, getPaths, resetObsidianForEachTest,
	waitForNothing,
} from './obsidian';

resetObsidianForEachTest();

describe('deleting a folder', () => {
	it('deletes the folder note beside it', async () => {
		await changeSettings({ storageLocation: 'parentFolder', syncDelete: true });
		await createFiles({ 'Garden/Plants.md': '', 'Garden.md': '', 'Yard.md': '' });

		await chooseInMenu('Garden', 'Delete');
		await clickButton('Delete');

		await expect.poll(getPaths).toEqual(['Yard.md']);
	});

	it('keeps the note beside it if the settings say so', async () => {
		await changeSettings({ storageLocation: 'parentFolder', syncDelete: false });
		await createFiles({ 'Garden/Plants.md': '', 'Garden.md': '' });

		await chooseInMenu('Garden', 'Delete');
		await clickButton('Delete');

		await expect.poll(getPaths).toEqual(['Garden.md']);
		await waitForNothing();
		expect(await getPaths()).toEqual(['Garden.md']);
	});
});

describe('deleting a folder note', () => {
	it('keeps the folder, which has no folder note then', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await chooseInMenu('Garden', 'Folder note commands', 'Delete folder note');
		await clickButton('Delete');

		await expect.poll(getPaths).toEqual(['Garden/', 'Garden/Plants.md']);
		await expect.poll(() => getExplorerItem('Garden')).toEqual({ isCollapsed: true, isUnderlined: false });
	});

	it('does nothing if the dialog is cancelled', async () => {
		await createFiles({ 'Garden/Garden.md': '' });

		await chooseInMenu('Garden', 'Folder note commands', 'Delete folder note');
		await clickButton('Cancel');
		await waitForNothing();

		expect(await getPaths()).toEqual(['Garden/', 'Garden/Garden.md']);
	});
});
