import { describe, expect, it } from 'vitest';
import {
	changeSettings, chooseInMenu, click, clickButton, clickFolder, createFiles, createFilesOnDisk,
	getActiveFile, getEditorText, getNotices, getPaths, hasCorePlugin, openFile,
	openSettingDialog, openSettings, pressKey, resetObsidianForEachTest, runCommand, selectAllInEditor,
	typeInField, waitForNothing,
} from './obsidian';

resetObsidianForEachTest();

const MENU = 'Folder note commands';

describe('creating a folder note', () => {
	it('creates one for a new folder and gives it the name that is typed', async () => {
		await changeSettings({ autoCreate: true, autoCreateFocusFiles: false });

		await click({ selector: '.nav-files-container' });
		await click({ selector: '.nav-action-button[aria-label="New folder"]' });
		await expect.poll(getPaths).toEqual(['Untitled/', 'Untitled/Untitled.md']);
		await typeInField('Garden');
		await pressKey('Enter');

		await expect.poll(getPaths).toEqual(['Garden/', 'Garden/Garden.md']);
	});

	it('leaves the folder notes of folders that another program creates', async () => {
		await changeSettings({ autoCreate: true });

		await createFilesOnDisk({ 'Garden/Garden.md': 'Roses', 'Yard/Yard.canvas': '{}' });

		await expect.poll(getPaths).toEqual(['Garden/', 'Garden/Garden.md', 'Yard/', 'Yard/Yard.canvas']);
		await waitForNothing();
		expect(await getPaths()).toEqual(['Garden/', 'Garden/Garden.md', 'Yard/', 'Yard/Yard.canvas']);
		expect(await getNotices()).toEqual([]);
	});

	it('creates one for the folder of the open note', async () => {
		await createFiles({ 'Garden/Plants.md': '' });
		await openFile('Garden/Plants.md');

		await runCommand('Create Markdown folder note for this folder');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('creates one from the menu of the folder', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		await chooseInMenu('Garden', MENU, 'Create Markdown folder note');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('makes a folder for a note from the menu of the note', async () => {
		await createFiles({ 'Plants.md': 'Roses' });

		await chooseInMenu('Plants.md', MENU, 'Create folder note');

		await expect.poll(getPaths).toEqual(['Plants/', 'Plants/Plants.md']);
	});

	it('turns another note into the folder note and keeps the old one', async () => {
		await createFiles({ 'Garden/Garden.md': 'old', 'Garden/Plants.md': 'new' });
		await openFile('Garden/Plants.md');

		await runCommand('Use this file as the folder note for its parent folder');
		await clickButton('Rename');

		await expect.poll(getPaths).toEqual([
			'Garden/', expect.stringMatching(/^Garden\/Garden \(\d+\)\.md$/), 'Garden/Garden.md',
		]);
	});

	it('creates one for every folder that has none', async () => {
		await createFiles({ 'Garden/Plants/Roses.md': '', 'Yard/Yard.md': 'old' });

		await openSettings('Automation', 'General');
		await openSettingDialog('Create folder notes for all folders');
		await clickButton('Create');

		await expect.poll(getPaths).toEqual([
			'Garden/', 'Garden/Garden.md', 'Garden/Plants/', 'Garden/Plants/Plants.md', 'Garden/Plants/Roses.md',
			'Yard/', 'Yard/Yard.md',
		]);
	});

	it('makes a folder for a new note', async () => {
		await changeSettings({ autoCreateForFiles: true });

		await pressKey('n', ['Mod']);

		await expect.poll(getPaths).toEqual(['Untitled/', 'Untitled/Untitled.md']);
	});

	it('creates one from the selected text and links it', async () => {
		await createFiles({ 'Plants.md': 'Roses' });
		await openFile('Plants.md');
		await selectAllInEditor();

		await runCommand('Create folder note from selection');

		await expect.poll(getPaths).toEqual(['Plants.md', 'Roses/', 'Roses/Roses.md']);
		await expect.poll(getEditorText).toBe('[[Roses|Roses]]');
	});
});

describe('the file type of a new folder note', () => {
	it('can be a canvas', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		await chooseInMenu('Garden', MENU, 'Create canvas folder note');

		await expect.poll(getActiveFile).toBe('Garden/Garden.canvas');
	});

	it('can be a base', async ({ skip }) => {
		if (!await hasCorePlugin('bases')) skip('this version of Obsidian has no Bases');
		await createFiles({ 'Garden/Plants.md': '' });

		await chooseInMenu('Garden', MENU, 'Create base folder note');

		await expect.poll(getActiveFile).toBe('Garden/Garden.base');
	});

	it('is asked for if the settings say so', async () => {
		await changeSettings({ folderNoteType: '.ask' });
		await createFiles({ 'Garden/Plants.md': '' });

		await clickFolder('Garden', ['Mod']);
		await click({ selector: '.suggestion-item', text: 'canvas' });

		await expect.poll(getActiveFile).toBe('Garden/Garden.canvas');
	});
});
