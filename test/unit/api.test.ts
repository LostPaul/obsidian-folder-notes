import { describe, expect, it } from 'vitest';
import {
	FolderNotesApiAlreadyFolderNoteError, FolderNotesApiPathError, getApi,
} from '../../src/api';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { detachFolderNote } from '../../src/functions/folderNoteFunctions';
import { createPlugin, getFilePaths } from './createPlugin';

describe('convertNoteToFolderNote', () => {
	it.each([
		['Projects/Garden.md', 'Projects/Garden/Garden.md'],
		['Garden.md', 'Garden/Garden.md'],
	])('moves %s into a new folder of the same name', async (path, newPath) => {
		const plugin = createPlugin({ [path]: '' });

		await getApi(plugin).convertNoteToFolderNote(path);

		expect(getFilePaths(plugin)).toEqual([newPath]);
		expect(plugin.app.workspace.getActiveFile()).toBeNull();
	});

	it('rejects a missing note, a folder note, and a taken folder name', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Yard.md': '', 'Yard/Tools.md': '' });
		const api = getApi(plugin);

		await expect(api.convertNoteToFolderNote('Missing.md')).rejects.toThrow(FolderNotesApiPathError);
		await expect(api.convertNoteToFolderNote('Garden/Garden.md'))
			.rejects.toThrow(FolderNotesApiAlreadyFolderNoteError);
		await expect(api.convertNoteToFolderNote('Yard.md')).rejects.toThrow(FolderNotesApiPathError);
	});

	it.each(['Projects/..md', 'Projects/...md'])('rejects %s, whose name no folder can have', async (path) => {
		const plugin = createPlugin({ [path]: '' });

		await expect(getApi(plugin).convertNoteToFolderNote(path)).rejects.toThrow('Invalid folder name');
		expect(getFilePaths(plugin)).toEqual([path]);
	});

	it('rejects a note that is being converted already', async () => {
		const plugin = createPlugin({ 'Projects/Garden.md': '' });
		const api = getApi(plugin);

		const results = await Promise.allSettled([
			api.convertNoteToFolderNote('Projects/Garden.md'),
			api.convertNoteToFolderNote('Projects/Garden.md'),
		]);

		expect(results).toEqual([
			{ status: 'fulfilled', value: undefined },
			{ status: 'rejected', reason: expect.any(FolderNotesApiPathError) as unknown },
		]);
		expect(getFilePaths(plugin)).toEqual(['Projects/Garden/Garden.md']);
	});
});

describe('getEnabledFolderNote', () => {
	it('skips a folder without a folder note, and one whose folder note is detached', () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Yard/Tools.md': '' });
		const api = getApi(plugin);
		expect(api.getEnabledFolderNote('Yard')).toBeNull();
		expect(api.getEnabledFolderNote('Missing')).toBeNull();
		expect(api.getEnabledFolderNote('Garden')).not.toBeNull();

		detachFolderNote(plugin, plugin.app.vault.getFileByPath('Garden/Garden.md')!);

		expect(api.getEnabledFolderNote('Garden')).toBeNull();
	});

	it('skips a folder whose folder note is disabled', () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Yard/Yard.md': '' });
		const excluded = new ExcludedFolder('Yard', 0, undefined, plugin);
		excluded.disableFolderNote = true;
		plugin.settings.excludeFolders.push(excluded);
		const api = getApi(plugin);

		expect(api.getEnabledFolderNote('Garden')?.path).toBe('Garden/Garden.md');
		expect(api.getEnabledFolderNote('Yard')).toBeNull();
	});
});
