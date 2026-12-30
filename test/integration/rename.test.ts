import { describe, expect, it } from 'vitest';
import {
	changeSettings, clickFolder, createFiles, getActiveFile, getPaths, renameFile,
	resetObsidianForEachTest,
} from './obsidian';

resetObsidianForEachTest();

describe('renaming', () => {
	it('renames the folder note with its folder', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await renameFile('Garden', 'Yard');

		await expect.poll(getPaths).toEqual(['Yard/', 'Yard/Plants.md', 'Yard/Yard.md']);
	});

	it('renames the folder with its folder note', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await renameFile('Garden/Garden.md', 'Garden/Yard.md');

		await expect.poll(getPaths).toEqual(['Yard/', 'Yard/Plants.md', 'Yard/Yard.md']);
	});

	it('keeps a folder note with a fixed name, which still belongs to the folder', async () => {
		await changeSettings({ folderNoteName: 'index' });
		await createFiles({ 'Garden/index.md': '', 'Garden/Plants.md': '' });

		await renameFile('Garden', 'Yard');
		await clickFolder('Yard');

		await expect.poll(getActiveFile).toBe('Yard/index.md');
		expect(await getPaths()).toEqual(['Yard/', 'Yard/Plants.md', 'Yard/index.md']);
	});
});

describe('a folder note beside its folder', () => {
	it('is renamed with the folder', async () => {
		await changeSettings({ storageLocation: 'parentFolder' });
		await createFiles({ 'Garden/Plants.md': '', 'Garden.md': '' });

		await renameFile('Garden', 'Yard');

		await expect.poll(getPaths).toEqual(['Yard.md', 'Yard/', 'Yard/Plants.md']);
	});

	it('gives the folder its new name', async () => {
		await changeSettings({ storageLocation: 'parentFolder' });
		await createFiles({ 'Garden/Plants.md': '', 'Garden.md': '' });

		await renameFile('Garden.md', 'Yard.md');

		await expect.poll(getPaths).toEqual(['Yard.md', 'Yard/', 'Yard/Plants.md']);
	});

	it('moves with the folder', async () => {
		await changeSettings({ storageLocation: 'parentFolder' });
		await createFiles({ 'Garden/Plants.md': '', 'Garden.md': '', 'Yard/Tools.md': '' });

		await renameFile('Garden', 'Yard/Garden');

		await expect.poll(getPaths).toEqual([
			'Yard/', 'Yard/Garden.md', 'Yard/Garden/', 'Yard/Garden/Plants.md', 'Yard/Tools.md',
		]);
	});
});
