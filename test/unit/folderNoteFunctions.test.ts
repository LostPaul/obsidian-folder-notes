import { describe, expect, it } from 'vitest';
import {
	createFolderNote, extractFolderName, getFolder, getFolderNote,
} from '../../src/functions/folderNoteFunctions';
import { createPlugin, getFilePaths } from './createPlugin';

describe('getFolderNote', () => {
	it.each([
		['insideFolder', 'Projects/Garden/Garden.md'],
		['parentFolder', 'Projects/Garden.md'],
	] as const)('finds the note stored in %s', (storageLocation, notePath) => {
		const plugin = createPlugin({
			[notePath]: '',
			'Projects/Garden/Plants.md': '',
		}, { storageLocation });

		expect(getFolderNote(plugin, 'Projects/Garden')?.path).toBe(notePath);
	});

	it('finds the note of a folder at the vault root in parentFolder storage', () => {
		const plugin = createPlugin(
			{ 'Garden.md': '', 'Garden/Plants.md': '' },
			{ storageLocation: 'parentFolder' },
		);

		expect(getFolderNote(plugin, 'Garden')?.path).toBe('Garden.md');
	});

	it.each([
		['{{folder_name}}', 'Garden/Garden.md'],
		['_{{folder_name}}', 'Garden/_Garden.md'],
		['{{folder_name}} note', 'Garden/Garden note.md'],
		['index', 'Garden/index.md'],
	])('uses the name template %s', (folderNoteName, notePath) => {
		const plugin = createPlugin({ [notePath]: '' }, { folderNoteName });

		expect(getFolderNote(plugin, 'Garden')?.path).toBe(notePath);
	});

	it('returns null for a folder without a note', () => {
		const plugin = createPlugin({ 'Garden/Plants.md': '' });

		expect(getFolderNote(plugin, 'Garden')).toBeNull();
	});

	it('prefers the default file type over the other supported ones', () => {
		const files = { 'Garden/Garden.md': '', 'Garden/Garden.canvas': '{}' };

		expect(getFolderNote(createPlugin(files), 'Garden')?.path).toBe('Garden/Garden.md');
		expect(getFolderNote(createPlugin(files, { folderNoteType: '.canvas' }), 'Garden')?.path)
			.toBe('Garden/Garden.canvas');
	});

	it('ignores a file type that is not supported', () => {
		const plugin = createPlugin({ 'Garden/Garden.canvas': '{}' }, { supportedFileTypes: ['md'] });

		expect(getFolderNote(plugin, 'Garden')).toBeNull();
	});

	it('finds a note stored as a raw .excalidraw file (#345)', () => {
		const plugin = createPlugin(
			{ 'Garden/Garden.excalidraw': '' },
			{ supportedFileTypes: ['md', 'excalidraw'] },
		);

		expect(getFolderNote(plugin, 'Garden')?.path).toBe('Garden/Garden.excalidraw');
	});
});

describe('getFolder', () => {
	it.each([
		['insideFolder', '{{folder_name}}', 'Projects/Garden/Garden.md'],
		['insideFolder', 'index', 'Projects/Garden/index.md'],
		['parentFolder', '{{folder_name}}', 'Projects/Garden.md'],
		['parentFolder', '_{{folder_name}}', 'Projects/_Garden.md'],
	] as const)('finds the folder in %s storage with the name %s', (
		storageLocation, folderNoteName, notePath,
	) => {
		const plugin = createPlugin(
			{ [notePath]: '', 'Projects/Garden/Plants.md': '' },
			{ storageLocation, folderNoteName },
		);
		const note = plugin.app.vault.getFileByPath(notePath);

		expect(getFolder(plugin, note!)?.path).toBe('Projects/Garden');
	});
});

describe('extractFolderName', () => {
	it.each([
		['{{folder_name}}', 'Garden', 'Garden'],
		['_{{folder_name}}', '_Garden', 'Garden'],
		['_{{folder_name}}', 'Garden', null],
		['{{folder_name}} note', 'Garden note', 'Garden'],
		['{{folder_name}} note', 'Garden', null],
		['({{folder_name}})', '(Garden)', 'Garden'],
	])('with the template %s, %s gives %s', (template, fileName, folderName) => {
		expect(extractFolderName(template, fileName)).toBe(folderName);
	});
});

describe('createFolderNote', () => {
	it.each([
		['insideFolder', 'Projects/Garden/Garden.md'],
		['parentFolder', 'Projects/Garden.md'],
	] as const)('creates the note in %s', async (storageLocation, notePath) => {
		const plugin = createPlugin({ 'Projects/Garden/': '' }, { storageLocation });

		await createFolderNote(plugin, 'Projects/Garden', false);

		expect(getFilePaths(plugin)).toEqual([notePath]);
	});

	it('creates a canvas with valid content', async () => {
		const plugin = createPlugin({ 'Garden/': '' }, { folderNoteType: '.canvas' });

		await createFolderNote(plugin, 'Garden', false);

		const note = plugin.app.vault.getFileByPath('Garden/Garden.canvas');
		expect(await plugin.app.vault.read(note!)).toBe('{}');
	});
});
