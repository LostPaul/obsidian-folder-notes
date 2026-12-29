import { Notice } from 'obsidian-test-mocks/obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FolderNotesSettings } from '../../src/settings/SettingsTab';
import { createPlugin, getFilePaths } from './createPlugin';
import { createSettingsTab, settle } from './openSettings';

type Files = string[];

const createFiles = (paths: Files): Record<string, string> => Object.fromEntries(paths.map((path) => [path, '']));

afterEach(() => {
	vi.restoreAllMocks();
});

function watchNotices(): string[] {
	const messages: string[] = [];
	vi.spyOn(Notice.prototype, 'constructor__').mockImplementation((message) => {
		messages.push(message as string);
	});
	return messages;
}

describe('renaming all folder notes', () => {
	const inside = ['Garden/Garden.md', 'Garden/Plants/Plants.canvas', 'Garden/Plants/Rose.md', 'Yard/Tools.md'];
	const beside = ['Garden.md', 'Garden/Plants.canvas', 'Garden/Plants/Rose.md', 'Yard/Tools.md'];

	it.each<[string, FolderNotesSettings['storageLocation'], string, string, Files, Files]>([
		['adds a prefix', 'insideFolder', '{{folder_name}}', '_{{folder_name}}', inside,
			['Garden/Plants/Rose.md', 'Garden/Plants/_Plants.canvas', 'Garden/_Garden.md', 'Yard/Tools.md']],
		['uses a fixed name', 'insideFolder', '{{folder_name}}', 'index', inside,
			['Garden/Plants/Rose.md', 'Garden/Plants/index.canvas', 'Garden/index.md', 'Yard/Tools.md']],
		['adds a prefix in the parent folder', 'parentFolder', '{{folder_name}}', '_{{folder_name}}', beside,
			['Garden/Plants/Rose.md', 'Garden/_Plants.canvas', 'Yard/Tools.md', '_Garden.md']],
	])('%s', async (_, storageLocation, oldFolderNoteName, folderNoteName, before, after) => {
		const files = { 'Garden/': '', 'Garden/Plants/': '', ...createFiles(before) };
		const plugin = createPlugin(files, { storageLocation, oldFolderNoteName, folderNoteName });
		const notices = watchNotices();

		createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(after);
		expect(notices).toEqual(['Starting to update folder notes...', 'Finished updating folder notes']);
		// The next time starts from the name that the notes have now.
		expect(await plugin.loadData()).toMatchObject({ oldFolderNoteName: folderNoteName });
	});

	it('keeps $& in a folder name', async () => {
		const plugin = createPlugin({ 'A $& B/A $& B.md': '' }, { folderNoteName: '_{{folder_name}}' });

		createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['A $& B/_A $& B.md']);
	});

	it('takes the name from the folder when the old name does not contain it', async () => {
		const files = { 'index.md': '', 'Garden/index.md': '', 'Garden/Plants/index.canvas': '' };
		const plugin = createPlugin(files, { oldFolderNoteName: 'index' });

		createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants/Plants.canvas', 'index.md']);
	});

	it('takes a prefix away again', async () => {
		const plugin = createPlugin({ 'Garden/_Garden.md': '' }, { oldFolderNoteName: '_{{folder_name}}' });

		createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
	});
});

describe('moving all folder notes to the other storage location', () => {
	const inside = ['Garden/Garden.md', 'Garden/Plants/Plants.canvas', 'Garden/Plants/Rose.md', 'Yard/Tools.md'];
	const beside = ['Garden.md', 'Garden/Plants.canvas', 'Garden/Plants/Rose.md', 'Yard/Tools.md'];

	it.each<[FolderNotesSettings['storageLocation'], string, Files, Files]>([
		['parentFolder', 'insideFolder', inside, beside],
		['insideFolder', 'parentFolder', beside, inside],
	])('moves them to %s', async (storageLocation, oldMethod, before, after) => {
		const plugin = createPlugin({ 'Garden/Plants/': '', ...createFiles(before) }, { storageLocation });
		const renameFile = vi.spyOn(plugin.app.fileManager, 'renameFile');
		const notices = watchNotices();

		createSettingsTab(plugin).switchStorageLocation(oldMethod);
		await settle();

		expect(getFilePaths(plugin)).toEqual(after);
		expect(renameFile.mock.calls.map(([, path]) => path).sort()).toEqual(
			after.filter((path) => !before.includes(path)));
		expect(notices).toEqual(['Starting to switch storage location...', 'Finished switching storage location']);
	});

	it('leaves the note of the vault itself where it is', async () => {
		const plugin = createPlugin({ 'index.md': '' }, { folderNoteName: 'index' });
		const renameFile = vi.spyOn(plugin.app.fileManager, 'renameFile');

		createSettingsTab(plugin).switchStorageLocation('parentFolder');
		await settle();

		expect(renameFile).not.toHaveBeenCalled();
	});
});
