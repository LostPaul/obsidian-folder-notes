import { TFile, TFolder, Notice, type TAbstractFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import {
	extractFolderName, getFolderNote, getFolderNoteFolder,
	getFolderNameFromNoteName, getFolderNoteNameTemplates, getMatchingFolderNoteNameTemplate,
	hasPreferredFolderNote,
} from '../functions/folderNoteFunctions';
import {
	getExcludedFolder, addExcludedFolder,
	updateExcludedFolder, deleteExcludedFolder, getDetachedFolder,
} from '../ExcludeFolders/functions/folderFunctions';
import { ExcludedFolder } from '../ExcludeFolders/ExcludeFolder';
import {
	removeCSSClassFromFileExplorerEL, addCSSClassToFileExplorerEl,
	markFileAsFolderNote, unmarkFileAsFolderNote,
	unmarkFolderAsFolderNote, markFolderWithFolderNoteClasses,
	hideFolderNoteInFileExplorer, removeActiveFolder, setActiveFolder,
	updateCSSClassesForFolder,
} from '../functions/styleFunctions';
import {
	getFolderPathFromString, removeExtension, getFileNameFromPathString,
} from '../functions/utils';

export function handleRename(
	file: TAbstractFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): void {
	let folder = file.parent;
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
		folder = file;
		plugin.tabManager.updateTab(folder.path);
		updateExcludedFolderPath(folder, oldPath, plugin);
		// Wait for the file explorer to process the rename.
		window.setTimeout(() => {
			void updateCSSClassesForFolder(file.path, plugin);
		});
		if (isFolderRename(folder, oldPath)) {
			void handleFolderRename(folder, oldPath, plugin);
			return;
		}
		return handleFolderMove(folder, oldPath, plugin);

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

export function handleFolderMove(file: TFolder, oldPath: string, plugin: FolderNotesPlugin): void {
	if (plugin.settings.storageLocation === 'insideFolder') { return; }
	if (!plugin.settings.syncMove) { return; }
	const folderNote = getFolderNote(plugin, oldPath, plugin.settings.storageLocation);
	if (!(file instanceof TFolder) || !folderNote) return;
	const newFolder = plugin.app.vault.getAbstractFileByPath(file.path);
	if (!(newFolder instanceof TFolder)) return;
	let newPath = folderNote.path;

	if (newFolder.path === '/') {
		newPath = folderNote.name;
	} else {
		newPath = `${newFolder.parent?.path}/${folderNote.name}`;
	}

	void plugin.app.fileManager.renameFile(folderNote, newPath);
}

// eslint-disable-next-line complexity -- one branch per kind of move
export async function handleFileMove(
	file: TFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const { folderName, oldFileName, newFolder, excludedFolder, oldFolder, folderNote } = getArgs(
		plugin, file, oldPath,
	);

	const isFolderNoteInNewFolder = folderName === newFolder?.name;
	const fileMovedFromOldFolderNote = oldFolder && oldFolder.name === oldFileName
		&& newFolder?.path !== oldFolder.path;

	// this is for turning files into folder notes for folders that already have a folder note
	// e.g. Turn into folder note for "Folder name"
	const isFileWithExistingNote = folderName === newFolder?.name && folderNote;

	if (isFileWithExistingNote) {
		renameExistingFolderNote(
			file, oldPath, plugin, excludedFolder, oldFolder,
		);
	} else if (isFolderNoteInNewFolder) {
		if (excludedFolder?.disableFolderNote) { return; }
		markFileAsFolderNote(file, plugin);
		if (newFolder instanceof TFolder) {
			markFolderWithFolderNoteClasses(newFolder, plugin);
			if (plugin.app.workspace.getActiveFile()?.path === file.path) {
				removeActiveFolder(plugin);
				setActiveFolder(newFolder.path, plugin);
			}
		}
		if (oldFolder instanceof TFolder) {
			hideFolderNoteInFileExplorer(oldFolder.path, plugin);
			unmarkFolderAsFolderNote(oldFolder, plugin);
		}
	} else if (fileMovedFromOldFolderNote) {
		unmarkFileAsFolderNote(file, plugin);
		if (oldFolder instanceof TFolder) {
			removeActiveFolder(plugin);
			hideFolderNoteInFileExplorer(oldFolder.path, plugin);
			unmarkFolderAsFolderNote(oldFolder, plugin);
		}
	}
}



function getArgs(plugin: FolderNotesPlugin, file: TFile, oldPath: string): {
	folderName: string;
	oldFileName: string;
	newFolder: TAbstractFile | null;
	excludedFolder: ExcludedFolder | undefined;
	oldFolder: TAbstractFile | null;
	folderNote: TFile | null | undefined;
} {
	const oldFileName = removeExtension(getFileNameFromPathString(oldPath));
	const newFolder = getFolderNoteFolder(plugin, file, file.basename);
	const folderName = getFolderNameFromNoteName(plugin, file.basename, newFolder);
	let excludedFolder = getExcludedFolder(plugin, newFolder?.path || '', true);
	const oldFolder = getFolderNoteFolder(plugin, oldPath, oldFileName);
	const folderNote = getFolderNote(plugin, oldPath, plugin.settings.storageLocation, file);

	return {
		folderName,
		oldFileName,
		newFolder,
		excludedFolder,
		oldFolder,
		folderNote,
	};
}

function renameExistingFolderNote(
	file: TFile, oldPath: string, plugin: FolderNotesPlugin,
	excludedFolder: ExcludedFolder | undefined,
	oldFolder: TAbstractFile | null,
): void {
	let excludedFolderExisted = true;
	let disabledSync = false;

	if (!excludedFolder) {
		excludedFolderExisted = false;
		excludedFolder = new ExcludedFolder(
			oldFolder?.path || '',
			plugin.settings.excludeFolders.length,
			undefined,
			plugin,
		);
		addExcludedFolder(plugin, excludedFolder);
	} else if (!excludedFolder.disableSync) {
		disabledSync = false;
		excludedFolder.disableSync = true;
		updateExcludedFolder(plugin, excludedFolder, excludedFolder);
	}
	void plugin.app.fileManager.renameFile(file, oldPath).then(() => {
		if (!excludedFolder) { return; }
		if (!excludedFolderExisted) {
			void deleteExcludedFolder(plugin, excludedFolder);
		} else if (!disabledSync) {
			excludedFolder.disableSync = false;
			updateExcludedFolder(plugin, excludedFolder, excludedFolder);
		}
	});
}



export async function handleFolderRename(
	file: TFolder, oldPath: string, plugin: FolderNotesPlugin,
): Promise<void> {
	const folderNote = getFolderNote(plugin, oldPath);
	if (!(folderNote instanceof TFile)) return;

	// Keep the name form the folder note already has, e.g. an alternative name stays alternative
	const oldFolderName = getFileNameFromPathString(oldPath);
	const template = getMatchingFolderNoteNameTemplate(plugin, oldFolderName, folderNote.basename)
		?? plugin.settings.folderNoteName;
	const fileName = template.replace('{{folder_name}}', file.name);
	const oldFileName = template.replace('{{folder_name}}', oldFolderName);

	if (fileName === oldFileName) { return; }


	const excludedFolder = getExcludedFolder(plugin, file.path, true);
	if (excludedFolder?.disableSync && !folderNote) {
		return removeCSSClassFromFileExplorerEL(file.path, 'has-folder-note', false, plugin);
	}

	if (!plugin.settings.syncFolderName) { return; }

	let newPath = '';
	if (plugin.settings.storageLocation === 'parentFolder') {
		const parentFolderPath = getFolderPathFromString(file.path);
		const oldParentFolderPath = getFolderPathFromString(oldPath);
		if (parentFolderPath !== oldParentFolderPath) {
			if (!plugin.settings.syncMove) { return; }
			newPath = `${parentFolderPath}/${fileName}.${folderNote.extension}`;
		} else if (parentFolderPath.trim() === '') {
			folderNote.path = `${folderNote.name}`;
			newPath = `${fileName}.${folderNote.extension}`;
		} else {
			folderNote.path = `${parentFolderPath}/${folderNote.name}`;
			newPath = `${parentFolderPath}/${fileName}.${folderNote.extension}`;
		}
	} else {
		folderNote.path = `${file.path}/${folderNote.name}`;
		newPath = `${file.path}/${fileName}.${folderNote.extension}`;
	}
	await plugin.app.fileManager.renameFile(folderNote, newPath);
	await renameOtherFolderNoteNames(file, oldPath, template, plugin);
}

// A folder can hold more than one file with a folder note name, e.g. Folder.md next to
// Folder.local.md. Only one of them is the folder note; rename the others along with it.
async function renameOtherFolderNoteNames(
	folder: TFolder,
	oldPath: string,
	renamedTemplate: string,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const oldFolderName = getFileNameFromPathString(oldPath);
	let noteFolderPath = folder.path;
	if (plugin.settings.storageLocation === 'parentFolder') {
		noteFolderPath = getFolderPathFromString(folder.path);
		if (noteFolderPath !== getFolderPathFromString(oldPath)) { return; }
	}
	const noteFolder = plugin.app.vault.getAbstractFileByPath(noteFolderPath || '/');
	if (!(noteFolder instanceof TFolder)) { return; }

	for (const template of getFolderNoteNameTemplates(plugin)) {
		if (template === renamedTemplate || !template.includes('{{folder_name}}')) { continue; }
		const oldName = template.replace('{{folder_name}}', oldFolderName);
		const sibling = noteFolder.children.find((child) => child instanceof TFile
			&& child.basename === oldName
			&& plugin.settings.supportedFileTypes.includes(child.extension));
		if (!(sibling instanceof TFile)) { continue; }
		const newName = `${template.replace('{{folder_name}}', folder.name)}.${sibling.extension}`;
		const newPath = noteFolder.path === '/' ? newName : `${noteFolder.path}/${newName}`;
		if (plugin.app.vault.getAbstractFileByPath(newPath)) { continue; }
		await plugin.app.fileManager.renameFile(sibling, newPath);
	}
}

// eslint-disable-next-line complexity -- one branch per kind of rename
export async function handleFileRename(
	file: TFile,
	oldPath: string,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const oldFileName = removeExtension(getFileNameFromPathString(oldPath));
	const newFileName = file.basename;
	if (oldFileName === newFileName) { return; }

	const oldFolder = getFolderNoteFolder(plugin, oldPath, oldFileName);
	const newFolder = getFolderNoteFolder(plugin, file, file.basename);
	const folderName = getFolderNameFromNoteName(plugin, file.basename, newFolder);
	const oldFolderName = getFolderNameFromNoteName(plugin, oldFileName, oldFolder);
	const excludedFolder = getExcludedFolder(plugin, newFolder?.path || '', true);
	const detachedExcludedFolder = getDetachedFolder(plugin, newFolder?.path || '');
	const folderNote = getFolderNote(plugin, oldPath, plugin.settings.storageLocation, file);

	// The name fits, but another file with a higher priority name is the folder note
	if (folderName === newFolder?.name && newFolder instanceof TFolder) {
		const actualFolderNote = getFolderNote(plugin, newFolder.path);
		if (actualFolderNote && actualFolderNote.path !== file.path) {
			removeCSSClassFromFileExplorerEL(file.path, 'is-folder-note', false, plugin);
			return;
		}
	}

	// Handle folder note creation
	if (shouldCreateFolderNote(excludedFolder, folderName, newFolder, detachedExcludedFolder)) {
		if (newFolder) {
			handleFolderNoteCreation(file, newFolder, plugin);
		}
		return;
	}

	// Handle folder note removal
	if (shouldRemoveFolderNoteClasses(excludedFolder, folderName, newFolder)) {
		handleFolderNoteRemoval(file, newFolder, excludedFolder, plugin);
	}

	// Early return if sync is disabled
	if (excludedFolder?.disableSync || !plugin.settings.syncFolderName) {
		return;
	}

	// Handle same folder rename
	if (folderName === newFolder?.name && newFolder) {
		handleSameFolderRename(file, newFolder, oldFolder, plugin);
		return;
	}

	// Handle folder rename on file rename
	if (
		shouldRenameFolderOnFileRename(oldFolderName, oldFolder, newFolder, folderNote)
		&& !hasPreferredFolderNote(plugin, oldFolder!.path, oldFileName)
	) {
		return renameFolderOnFileRename(file, oldPath, oldFolder!, plugin);
	}
}

async function renameFolderOnFileRename(
	file: TFile,
	oldPath: string,
	oldFolder: TAbstractFile,
	plugin: FolderNotesPlugin,
): Promise<void> {
	const newFolderName = getNewFolderName(plugin, file.basename, oldPath, oldFolder);
	if (!newFolderName) {
		removeCSSClassFromFileExplorerEL(oldFolder.path, 'has-folder-note', false, plugin);
		removeCSSClassFromFileExplorerEL(file.path, 'is-folder-note', false, plugin);
		return;
	} else if (newFolderName === oldFolder.name) {
		void addCSSClassToFileExplorerEl(oldFolder.path, 'has-folder-note', false, plugin);
		void addCSSClassToFileExplorerEl(file.path, 'is-folder-note', false, plugin);
		return;
	}

	let newFolderPath = '';
	if (plugin.settings.storageLocation === 'insideFolder') {
		if (oldFolder.parent?.path === '/') {
			newFolderPath = `${newFolderName}`;
		} else {
			newFolderPath = oldFolder.parent?.path + '/' + newFolderName;
		}
	} else {
		const parentFolderPath = getFolderPathFromString(file.path);
		if (parentFolderPath.trim() === '' || parentFolderPath.trim() === '/') {
			newFolderPath = `${newFolderName}`;
		} else {
			newFolderPath = `${parentFolderPath}/${newFolderName}`;
		}
	}

	if (plugin.app.vault.getAbstractFileByPath(newFolderPath)) {
		await plugin.app.fileManager.renameFile(file, oldPath);
		new Notice('A folder with the same name already exists');
		return;
	}
	void plugin.app.fileManager.renameFile(oldFolder, newFolderPath);
}

// A new name that still fits the folder (e.g. "Folder" renamed to "Folder.local") keeps it.
// Otherwise the template of the old name goes first, so "Old.local" renamed to "New.local"
// renames the folder to "New" and not to "New.local".
function getNewFolderName(
	plugin: FolderNotesPlugin,
	newFileName: string,
	oldPath: string,
	oldFolder: TAbstractFile,
): string | null {
	if (getMatchingFolderNoteNameTemplate(plugin, oldFolder.name, newFileName)) {
		return oldFolder.name;
	}
	const oldFileName = removeExtension(getFileNameFromPathString(oldPath));
	const oldTemplate = getMatchingFolderNoteNameTemplate(plugin, oldFolder.name, oldFileName);
	const templates = getFolderNoteNameTemplates(plugin);
	const orderedTemplates = oldTemplate
		? [oldTemplate, ...templates.filter((template) => template !== oldTemplate)]
		: templates;
	for (const template of orderedTemplates) {
		const folderName = extractFolderName(template, newFileName);
		if (folderName) { return folderName; }
	}
	return null;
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


function shouldCreateFolderNote(
	excludedFolder: ExcludedFolder | undefined,
	folderName: string,
	newFolder: TAbstractFile | null,
	detachedExcludedFolder: ExcludedFolder | undefined,
): boolean {
	return !excludedFolder?.disableFolderNote
		&& folderName === (newFolder)?.name
		&& !detachedExcludedFolder;
}

function shouldRemoveFolderNoteClasses(
	excludedFolder: ExcludedFolder | undefined,
	folderName: string,
	newFolder: TAbstractFile | null,
): boolean {
	return excludedFolder?.disableFolderNote || (folderName !== (newFolder)?.name);
}

function handleFolderNoteCreation(
	file: TFile,
	newFolder: TAbstractFile,
	plugin: FolderNotesPlugin,
): void {
	void addCSSClassToFileExplorerEl(file.path, 'is-folder-note', false, plugin);
	void addCSSClassToFileExplorerEl(newFolder.path, 'has-folder-note', false, plugin);
}

function handleFolderNoteRemoval(
	file: TFile,
	newFolder: TAbstractFile | null,
	excludedFolder: ExcludedFolder | undefined,
	plugin: FolderNotesPlugin,
): void {
	removeCSSClassFromFileExplorerEL(file.path, 'is-folder-note', false, plugin);
	if (!newFolder) return;
	if (excludedFolder?.disableFolderNote || !getFolderNote(plugin, newFolder.path)) {
		removeCSSClassFromFileExplorerEL(newFolder.path, 'has-folder-note', false, plugin);
	}
}

function handleSameFolderRename(
	file: TFile,
	newFolder: TAbstractFile,
	oldFolder: TAbstractFile | null,
	plugin: FolderNotesPlugin,
): void {
	void addCSSClassToFileExplorerEl(file.path, 'is-folder-note', false, plugin);
	removeCSSClassFromFileExplorerEL(oldFolder?.path, 'has-folder-note', false, plugin);
	void addCSSClassToFileExplorerEl(newFolder.path, 'has-folder-note', false, plugin);
}

function shouldRenameFolderOnFileRename(
	oldFolderName: string,
	oldFolder: TAbstractFile | null,
	newFolder: TAbstractFile | null,
	folderNote: TFile | null | undefined,
): boolean {
	if (!oldFolder) return false;

	const oldFolderAsFolder = oldFolder;
	const newFolderAsFolder = newFolder;

	return (oldFolderName === oldFolderAsFolder.name
		&& newFolderAsFolder?.path === oldFolderAsFolder.path)
		|| (folderNote !== null && oldFolderName === oldFolderAsFolder.name);
}
