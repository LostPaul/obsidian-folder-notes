import { describe, expect, it } from 'vitest';
import {
	FolderNotesApiAlreadyFolderNoteError, FolderNotesApiPathError, getApi,
} from '../../src/api';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { createPlugin, getFilePaths } from './createPlugin';

describe('convertNoteToFolderNote', () => {
	it('moves the note into a new folder of the same name', async () => {
		const plugin = createPlugin({ 'Projects/Garden.md': '' });

		await getApi(plugin).convertNoteToFolderNote('Projects/Garden.md');

		expect(getFilePaths(plugin)).toEqual(['Projects/Garden/Garden.md']);
	});

	it('rejects a missing note, a folder note, and a taken folder name', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '', 'Yard.md': '', 'Yard/Tools.md': '' });
		const api = getApi(plugin);

		await expect(api.convertNoteToFolderNote('Missing.md')).rejects.toThrow(FolderNotesApiPathError);
		await expect(api.convertNoteToFolderNote('Garden/Garden.md'))
			.rejects.toThrow(FolderNotesApiAlreadyFolderNoteError);
		await expect(api.convertNoteToFolderNote('Yard.md')).rejects.toThrow(FolderNotesApiPathError);
	});
});

describe('getEnabledFolderNote', () => {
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
