import { TFolder, TFile, type TAbstractFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import {
	createFolderNote,
	getFolder,
	getFolderNote,
	hasFolderNoteOnDisk,
	turnIntoFolderNote,
} from '../functions/folderNoteFunctions';
import {
	isFolderNoteAutoCreateSuppressed,
	withFolderNoteAutoCreateSuppressed,
} from '../functions/folderNoteAutoCreate';
import { getExcludedFolder } from '../ExcludeFolders/functions/folderFunctions';
import {
	removeCSSClassFromFileExplorerEL,
	addCSSClassToFileExplorerEl,
} from '../functions/styleFunctions';
import { isFileInAttachmentFolder } from '../functions/utils';

export async function handleCreate(file: TAbstractFile, plugin: FolderNotesPlugin): Promise<void> {
	if (!plugin.app.workspace.layoutReady) return;

	const folder = file.parent;
	if (folder instanceof TFolder) {
		if (plugin.isEmptyFolderNoteFolder(folder) && getFolderNote(plugin, folder.path)) {
			void addCSSClassToFileExplorerEl(folder.path, 'only-has-folder-note', true, plugin);
		} else {
			removeCSSClassFromFileExplorerEL(folder.path, 'only-has-folder-note', true, plugin);
		}
	}

	if (file instanceof TFile) {
		await handleFileCreation(file, plugin);
	} else if (file instanceof TFolder && plugin.settings.autoCreate) {
		await handleFolderCreation(file, plugin);
	}
}

async function handleFileCreation(file: TFile, plugin: FolderNotesPlugin): Promise<void> {
	const folder = getFolder(plugin, file);

	if (!(folder instanceof TFolder)) {
		await createFolderForFile(file, plugin);
	} else {
		if (folder.children.length >= 1) {
			removeCSSClassFromFileExplorerEL(folder.path, 'fn-empty-folder', false, plugin);
		}

		const detachedFolder = getExcludedFolder(plugin, folder.path, true);
		if (detachedFolder) { return; }
		const folderNote = getFolderNote(plugin, folder.path);

		if (folderNote && folderNote.path === file.path) {
			void addCSSClassToFileExplorerEl(folder.path, 'has-folder-note', false, plugin);
			void addCSSClassToFileExplorerEl(file.path, 'is-folder-note', false, plugin);
		} else {
			await createFolderForFile(file, plugin);
		}
	}
}

async function createFolderForFile(file: TFile, plugin: FolderNotesPlugin): Promise<void> {
	if (!plugin.settings.autoCreateForFiles) { return; }
	if (!plugin.settings.supportedFileTypes.includes(file.extension)) { return; }
	if (isFileInAttachmentFolder(plugin, file)) { return; }

	const { parent } = file;
	if (!parent) { return; }

	const folderPath = parent.isRoot() ? file.basename : `${parent.path}/${file.basename}`;
	if (plugin.app.vault.getAbstractFileByPath(folderPath)) { return; }
	// Another new file with the same name is getting this folder.
	if (isFolderNoteAutoCreateSuppressed(plugin, folderPath)) { return; }

	await withFolderNoteAutoCreateSuppressed(plugin, folderPath, async () => {
		// A folder from another program, which Obsidian has not reported yet.
		if (await plugin.app.vault.adapter.exists(folderPath)) return;
		const newFolder = await plugin.app.vault.createFolder(folderPath);
		await turnIntoFolderNote(plugin, file, newFolder);
	});
}

async function handleFolderCreation(folder: TFolder, plugin: FolderNotesPlugin): Promise<void> {
	if (isFolderNoteAutoCreateSuppressed(plugin, folder.path)) return;

	let openFile = plugin.settings.autoCreateFocusFiles;

	const attachmentFolderPath = plugin.app.vault.getConfig('attachmentFolderPath') as string;
	const cleanAttachmentFolderPath = attachmentFolderPath?.replace('./', '') || '';
	const attachmentsAreInRootFolder = attachmentFolderPath === './' || attachmentFolderPath === '';
	void addCSSClassToFileExplorerEl(folder.path, 'fn-empty-folder', false, plugin);

	if (!plugin.settings.autoCreateForAttachmentFolder) {
		if (!attachmentsAreInRootFolder && cleanAttachmentFolderPath === folder.name) return;
	} else if (!attachmentsAreInRootFolder && cleanAttachmentFolderPath === folder.name) {
		openFile = false;
	}

	const excludedFolder = getExcludedFolder(plugin, folder.path, true);
	if (excludedFolder?.disableAutoCreate) return;

	const folderNote = getFolderNote(plugin, folder.path);
	if (folderNote) return;

	await createFolderNoteUnlessOnDisk(folder, openFile, plugin);
}

async function createFolderNoteUnlessOnDisk(
	folder: TFolder, openFile: boolean, plugin: FolderNotesPlugin,
): Promise<void> {
	// Another program can create the folder together with its folder note.
	if (await hasFolderNoteOnDisk(plugin, folder.path)) return;

	try {
		await createFolderNote(plugin, folder.path, openFile, undefined, true);
	} catch (error) {
		// Another program can also create the note, or remove the folder, at the same moment.
		const isFolderNoteMissing = await plugin.app.vault.adapter.exists(folder.path)
			&& !await hasFolderNoteOnDisk(plugin, folder.path);
		if (isFolderNoteMissing) throw error;
		console.error(error);
	}
}
