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

/** Collects the errors in the console, which would otherwise be printed between the test results. */
function watchErrors(): string[] {
	const messages: string[] = [];
	vi.spyOn(console, 'error').mockImplementation((message) => {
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

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(after);
		expect(notices).toEqual(['Starting to update folder notes...', 'Finished updating folder notes']);
		// The next time starts from the name that the notes have now.
		expect(await plugin.loadData()).toMatchObject({ oldFolderNoteName: folderNoteName });
	});

	it('keeps $& in a folder name', async () => {
		const plugin = createPlugin({ 'A $& B/A $& B.md': '' }, { folderNoteName: '_{{folder_name}}' });

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['A $& B/_A $& B.md']);
	});

	it('takes the name from the folder when the old name does not contain it', async () => {
		const files = { 'index.md': '', 'Garden/index.md': '', 'Garden/Plants/index.canvas': '' };
		const plugin = createPlugin(files, { oldFolderNoteName: 'index' });

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md', 'Garden/Plants/Plants.canvas', 'index.md']);
	});

	it('takes a prefix away again', async () => {
		const plugin = createPlugin({ 'Garden/_Garden.md': '' }, { oldFolderNoteName: '_{{folder_name}}' });

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['Garden/Garden.md']);
	});

	it('goes on after a note that could not be renamed, and names it', async () => {
		const files = ['Garden/index.md', 'Garden/Garden.md', 'Shed/index.md', 'Shed/Shed.md', 'Yard/index.md'];
		const plugin = createPlugin(createFiles(files), { oldFolderNoteName: 'index' });
		const notices = watchNotices();
		const errors = watchErrors();

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual([
			'Garden/Garden.md', 'Garden/index.md', 'Shed/Shed.md', 'Shed/index.md', 'Yard/Yard.md',
		]);
		expect(notices).toEqual([
			'Starting to update folder notes...', 'Could not rename:\nGarden/index.md\nShed/index.md',
		]);
		expect(errors).toEqual([
			'Could not rename Garden/index.md to Garden/Garden.md:', 'Could not rename Shed/index.md to Shed/Shed.md:',
		]);
	});

	it('says that it is finished only after the last note', async () => {
		const plugin = createPlugin({ 'Garden/Garden.md': '' }, { folderNoteName: 'index' });
		let finishRename = (): void => undefined;
		vi.spyOn(plugin.app.fileManager, 'renameFile').mockReturnValue(new Promise((resolve) => {
			finishRename = resolve;
		}));
		const notices = watchNotices();

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();
		expect(notices).toEqual(['Starting to update folder notes...']);

		finishRename();
		await settle();
		expect(notices).toEqual(['Starting to update folder notes...', 'Finished updating folder notes']);
	});

	it('does not take a renamed note for the old note of another folder', async () => {
		const files = { 'Garden/': '', '_Garden/': '', 'Garden.md': '' };
		const plugin = createPlugin(files, { storageLocation: 'parentFolder', folderNoteName: '_{{folder_name}}' });

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(getFilePaths(plugin)).toEqual(['_Garden.md']);
	});

	it('leaves a note alone that has the new name already', async () => {
		const plugin = createPlugin({ 'index/index.md': '', 'Garden/Garden.md': '' }, { folderNoteName: 'index' });
		const renameFile = vi.spyOn(plugin.app.fileManager, 'renameFile');

		void createSettingsTab(plugin).renameFolderNotes();
		await settle();

		expect(renameFile.mock.calls.map(([, path]) => path)).toEqual(['Garden/index.md']);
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

		void createSettingsTab(plugin).switchStorageLocation(oldMethod);
		await settle();

		expect(getFilePaths(plugin)).toEqual(after);
		expect(renameFile.mock.calls.map(([, path]) => path).sort()).toEqual(
			after.filter((path) => !before.includes(path)));
		expect(notices).toEqual(['Starting to switch storage location...', 'Finished switching storage location']);
	});

	it('leaves the note of the vault itself where it is', async () => {
		const plugin = createPlugin({ 'index.md': '' }, { folderNoteName: 'index' });
		const renameFile = vi.spyOn(plugin.app.fileManager, 'renameFile');

		void createSettingsTab(plugin).switchStorageLocation('parentFolder');
		await settle();

		expect(renameFile).not.toHaveBeenCalled();
	});

	it.each<[FolderNotesSettings['storageLocation'], string, Files, Files]>([
		['parentFolder', 'insideFolder',
			['Garden/Garden.md', 'Garden.md', 'Yard/Yard.md'], ['Garden.md', 'Garden/Garden.md', 'Yard.md']],
		['insideFolder', 'parentFolder',
			['Garden.md', 'Garden/Garden.md', 'Yard.md'], ['Garden.md', 'Garden/Garden.md', 'Yard/Yard.md']],
	])('names a note that could not be moved to %s', async (storageLocation, oldMethod, before, after) => {
		const plugin = createPlugin({ 'Garden/': '', 'Yard/': '', ...createFiles(before) }, { storageLocation });
		const notices = watchNotices();
		const errors = watchErrors();

		void createSettingsTab(plugin).switchStorageLocation(oldMethod);
		await settle();

		expect(getFilePaths(plugin)).toEqual(after);
		expect(notices).toEqual(['Starting to switch storage location...', `Could not move:\n${before[0]}`]);
		expect(errors).toEqual([`Could not move ${before[0]} to ${before[1]}:`]);
	});
});
