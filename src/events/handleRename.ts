import { TFile, TFolder, Notice, type TAbstractFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import {
	buildFullPath, extractFolderName, getFolderNote, getFolderNoteFolder, getFolderNoteName,
	isFolderNoteBeingReplaced,
} from '../functions/folderNoteFunctions';
import { getExcludedFolder } from '../ExcludeFolders/functions/folderFunctions';
import {
	removeCSSClassFromFileExplorerEL, addCSSClassToFileExplorerEl,
	unmarkFileAsFolderNote, hideFolderNoteInFileExplorer,
	removeActiveFolder, setActiveFolder, updateCSSClassesForFolder,
} from '../functions/styleFunctions';
import { getFolderPathFromString, getFileNameFromPathString } from '../functions/utils';

export function handleRename(
	file: TAbstractFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): void {
	const folder = file.parent;
	const oldFolder = plugin.app.vault.getAbstractFileByPath(getFolderPathFromString(oldPath));

	if (folder instanceof TFolder) {
		if (plugin.isEmptyFolderNoteFolder(folder) && getFolderNote(plugin, folder.path)) {
			void addCSSClassToFileExplorerEl(folder.path, 'only-has-folder-note', true, plugin);
		} else {
			removeCSSClassFromFileExplorerEL(folder.path, 'only-has-folder-note', true, plugin);
		}
	}

	if (oldFolder instanceof TFolder) {
		if (plugin.isEmptyFolderNoteFolder(oldFolder) && getFolderNote(plugin, oldFolder.path)) {
			void addCSSClassToFileExplorerEl(oldFolder.path, 'only-has-folder-note', true, plugin);
		} else {
			removeCSSClassFromFileExplorerEL(oldFolder.path, 'only-has-folder-note', true, plugin);
		}
	}

	if (file instanceof TFolder) {
		plugin.tabManager.updateTab(file.path);
		updateExcludedFolderPath(file, oldPath, plugin);
		// Wait for the file explorer to process the rename.
		window.setTimeout(() => {
			void updateCSSClassesForFolder(file.path, plugin);
		});
		if (isFolderRename(file, oldPath)) {
			void handleFolderRename(file, oldPath, plugin);
			return;
		}
		return handleFolderMove(file, oldPath, plugin);

	} else if (file instanceof TFile) {
		if (isFileRename(file, oldPath)) {
			void handleFileRename(file, oldPath, plugin);
			return;
		}
		void handleFileMove(file, oldPath, plugin);
		return;

	}
}

function isFileRename(file: TFile, oldPath: string): boolean {
	const oldFolderPath = getFolderPathFromString(oldPath);
	const newFolderPath = file.parent?.path;
	const oldName = getFileNameFromPathString(oldPath);
	const newName = file.name;

	return oldFolderPath === newFolderPath && oldName !== newName;
}


function isFolderRename(folder: TFolder, oldPath: string): boolean {
	const oldName = getFileNameFromPathString(oldPath);
	const newName = folder.name;
	const oldParent = getFolderPathFromString(oldPath);
	const newParent = folder.parent?.path;

	return oldParent === newParent && oldName !== newName;
}

export function handleFolderMove(
	folder: TFolder, oldPath: string, plugin: FolderNotesPlugin,
): void {
	if (plugin.settings.storageLocation === 'insideFolder') { return; }
	if (!plugin.settings.syncMove) { return; }
	const folderNote = getFolderNote(plugin, oldPath);
	if (!folderNote) return;

	const newPath = buildFullPath({ path: getFolderPathFromString(folder.path) }, folderNote.name);
	void plugin.app.fileManager.renameFile(folderNote, newPath);
}

export async function handleFileMove(
	file: TFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const oldFolder = getFolderNoteFolder(plugin, oldPath);
	const newFolder = getFolderNoteFolder(plugin, file.path);
	const isActiveFile = plugin.app.workspace.getActiveFile()?.path === file.path;

	unmarkFileAsFolderNote(file, plugin);
	if (oldFolder) {
		hideFolderNoteInFileExplorer(oldFolder.path, plugin);
		if (!newFolder || isActiveFile) removeActiveFolder(plugin);
	}
	if (newFolder) {
		void updateCSSClassesForFolder(newFolder.path, plugin);
		if (isActiveFile && !getExcludedFolder(plugin, newFolder.path, true)?.disableFolderNote) {
			removeActiveFolder(plugin);
			setActiveFolder(newFolder.path, plugin);
		}
	}
}

export async function handleFolderRename(
	folder: TFolder, oldPath: string, plugin: FolderNotesPlugin,
): Promise<void> {
	const fileName = getFolderNoteName(plugin, folder.name);
	const oldFileName = getFolderNoteName(plugin, getFileNameFromPathString(oldPath));

	if (fileName === oldFileName) { return; }

	const folderNote = getFolderNote(plugin, oldPath);
	if (!folderNote) return;

	if (!isNameSyncEnabled(plugin, folder)) {
		unmarkFileAsFolderNote(folderNote, plugin);
		return;
	}

	let parentPath = folder.path;
	if (plugin.settings.storageLocation === 'parentFolder') {
		parentPath = getFolderPathFromString(folder.path);
	} else {
		// Obsidian has not updated the path of the note yet.
		folderNote.path = `${folder.path}/${folderNote.name}`;
	}
	const newPath = buildFullPath({ path: parentPath }, `${fileName}.${folderNote.extension}`);
	void plugin.app.fileManager.renameFile(folderNote, newPath);
}

export async function handleFileRename(
	file: TFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const oldFolder = getFolderNoteFolder(plugin, oldPath);
	const newFolder = getFolderNoteFolder(plugin, file.path);

	unmarkFileAsFolderNote(file, plugin);
	if (oldFolder) void updateCSSClassesForFolder(oldFolder.path, plugin);
	if (newFolder) {
		void updateCSSClassesForFolder(newFolder.path, plugin);
		return;
	}

	if (oldFolder && !isFolderNoteBeingReplaced(file) && isNameSyncEnabled(plugin, oldFolder)) {
		return renameFolderOnFileRename(file, oldPath, oldFolder, plugin);
	}
}

function isNameSyncEnabled(plugin: FolderNotesPlugin, folder: TFolder): boolean {
	return plugin.settings.syncFolderName
		&& !getExcludedFolder(plugin, folder.path, true)?.disableSync;
}

async function renameFolderOnFileRename(
	file: TFile,
	oldPath: string,
	oldFolder: TFolder,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const newFolderName = extractFolderName(plugin.settings.folderNoteName, file.basename);
	if (!newFolderName) return;

	const parentPath = getFolderPathFromString(oldFolder.path);
	const newFolderPath = buildFullPath({ path: parentPath }, newFolderName);

	if (plugin.app.vault.getAbstractFileByPath(newFolderPath)) {
		await plugin.app.fileManager.renameFile(file, oldPath);
		new Notice('A folder with the same name already exists');
		return;
	}
	// A nested FileManager.renameFile resolves as soon as it is queued.
	// Catch errors inside the queued link update step, where the rename happens.
	await plugin.app.fileManager.runAsyncLinkUpdate(async () => {
		try {
			await plugin.app.vault.rename(oldFolder, newFolderPath);
		} catch (error) {
			console.error(error);
			try {
				await plugin.app.vault.rename(file, oldPath);
			} catch (rollbackError) {
				console.error(rollbackError);
				new Notice('Could not rename the folder or rename the folder note back');
				return;
			}
			new Notice('Could not rename the folder, so the folder note was renamed back');
		}
	});
}

function updateExcludedFolderPath(
	folder: TFolder,
	oldPath: string,
	plugin: FolderNotesPlugin,
): void {
	const oldPathPrefix = `${oldPath}/`;
	let pathsChanged = false;

	plugin.settings.excludeFolders.forEach((excludedFolder) => {
		const { path } = excludedFolder;
		if (path === oldPath) {
			excludedFolder.path = folder.path;
		} else if (path?.startsWith(oldPathPrefix)) {
			excludedFolder.path = folder.path + path.slice(oldPath.length);
		} else {
			return;
		}
		pathsChanged = true;
	});

	if (pathsChanged) void plugin.saveSettings(false);
}
