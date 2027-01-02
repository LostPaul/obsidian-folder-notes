import { TFolder, TFile, type TAbstractFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import { getFolderNote, getFolder, deleteFolderNote } from '../functions/folderNoteFunctions';
import {
	removeCSSClassFromFileExplorerEL,
	hideFolderNoteInFileExplorer,
	updateOnlyFolderNoteClass,
} from '../functions/styleFunctions';
import { getFolderPathFromString } from '../functions/utils';
import { getExcludedFolder } from '../ExcludeFolders/functions/folderFunctions';

export function handleDelete(file: TAbstractFile, plugin: FolderNotesPlugin): void {
	updateOnlyFolderNoteClass(
		plugin.app.vault.getAbstractFileByPath(getFolderPathFromString(file.path)), plugin,
	);

	if (file instanceof TFile) {
		const folderNoteFolder = getFolder(plugin, file);
		if (!folderNoteFolder) { return; }
		const folderNote = getFolderNote(plugin, folderNoteFolder.path);
		if (folderNote) { return; }
		removeCSSClassFromFileExplorerEL(folderNoteFolder.path, 'has-folder-note', false, plugin);
		removeCSSClassFromFileExplorerEL(
			folderNoteFolder.path, 'only-has-folder-note', true, plugin,
		);
		hideFolderNoteInFileExplorer(folderNoteFolder.path, plugin);
	}

	if (!(file instanceof TFolder)) { return; }
	const folderNote = getFolderNote(plugin, file.path);
	if (!folderNote) { return; }
	removeCSSClassFromFileExplorerEL(folderNote.path, 'is-folder-note', false, plugin);
	if (!plugin.settings.syncDelete) { return; }
	// A detached note, or one in an excluded folder, is a normal note.
	if (getExcludedFolder(plugin, file.path, true)?.disableFolderNote) { return; }
	void deleteNoteOfDeletedFolder(folderNote, file.path, plugin);
}

async function deleteNoteOfDeletedFolder(
	folderNote: TFile, folderPath: string, plugin: FolderNotesPlugin,
): Promise<void> {
	// If a parent folder was deleted, the note is gone too, but the vault may still list it.
	if (!(await plugin.app.vault.adapter.exists(folderNote.path))) { return; }
	await deleteFolderNote(plugin, folderNote, false, folderPath);
}
