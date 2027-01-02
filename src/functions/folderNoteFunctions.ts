import type FolderNotesPlugin from '../main';
import ExistingFolderNoteModal from '../modals/ExistingNote';
import { applyTemplate } from '../template';
import {
	TFolder,
	TFile,
	Keymap,
	type TAbstractFile,
	type WorkspaceLeaf,
} from 'obsidian';
import DeleteConfirmationModal from '../modals/DeleteConfirmation';
import {
	addExcludedFolder,
	deleteExcludedFolder,
	getDetachedFolder,
} from '../ExcludeFolders/functions/folderFunctions';
import { ExcludedFolder } from '../ExcludeFolders/ExcludeFolder';
import { getDefaultTemplate, openExcalidrawView } from './excalidraw';
import { AskForExtensionModal } from '../modals/AskForExtension';
import {
	addCSSClassToFileExplorerEl,
	removeCSSClassFromFileExplorerEL,
	removeActiveFolder,
	setActiveFolder,
	updateCSSClassesForFolderNote,
} from './styleFunctions';
import {
	getFileNameFromPathString,
	getFolderNameFromPathString,
	getFolderPathFromString,
	removeExtension,
} from './utils';

const replacedFolderNotes = new WeakSet<TFile>();

/** Whether the file is being renamed to make room for a new folder note, so its folder keeps its name. */
export function isFolderNoteBeingReplaced(file: TFile): boolean {
	return replacedFolderNotes.has(file);
}

// eslint-disable-next-line complexity -- covers every file type and storage location
export async function createFolderNote(
	plugin: FolderNotesPlugin,
	folderPath: string,
	openFile: boolean,
	extension?: string,
	displayModal?: boolean,
	preexistingNote?: TFile,
): Promise<void> {
	const leaf = plugin.app.workspace.getLeaf(false);
	const detachedFolder = getDetachedFolder(plugin, folderPath);
	let folderNote = preexistingNote ?? getFolderNote(plugin, folderPath);
	let folderNoteType = extension ?? plugin.settings.folderNoteType;

	if (folderNoteType === '.excalidraw') {
		folderNoteType = '.md';
		extension = '.excalidraw';
	} else if (folderNoteType === '.ask') {
		if (plugin.askModalCurrentlyOpen) return;
		return new AskForExtensionModal(
			plugin,
			folderPath,
			openFile,
			folderNoteType,
			displayModal,
			preexistingNote,
		).open();
	}

	if (!extension) {
		extension = folderNoteType;
	}

	if (detachedFolder) {
		await deleteExcludedFolder(plugin, detachedFolder);
		if (
			folderNote && !preexistingNote &&
			![folderNoteType, extension].includes(`.${folderNote.extension}`)
		) {
			await moveDetachedNoteAway(plugin, folderNote);
			folderNote = null;
		}
	}

	if (!folderNote) {
		const path = getFolderNotePath(plugin, folderPath, folderNoteType);
		folderNote = await handleCreateFolderNote(plugin, folderNoteType, path, extension);
	} else if (preexistingNote) {
		const path = getFolderNotePath(plugin, folderPath, folderNoteType);
		if (folderNote.path !== path) await plugin.app.fileManager.renameFile(folderNote, path);
	} else {
		// The folder has a folder note, which keeps its file type.
		extension = `.${folderNote.extension}`;
	}

	if (openFile) {
		if (plugin.app.workspace.getActiveFile()?.path === folderNote.path) {
			removeActiveFolder(plugin);
			setActiveFolder(folderPath, plugin);
		}
		await leaf.openFile(folderNote);
		if (plugin.settings.folderNoteType === '.excalidraw' || extension === '.excalidraw') {
			void openExcalidrawView(plugin.app, folderNote);
		}
	}

	const matchingExtension =
		extension.split('.').pop() ===
		plugin.settings.templatePath.split('.').pop();
	if (matchingExtension && plugin.settings.folderNoteType !== '.excalidraw') {
		void applyTemplate(plugin, folderNote, leaf, plugin.settings.templatePath);
	}

	void addCSSClassToFileExplorerEl(folderNote.path, 'is-folder-note', false, plugin, true);
	void addCSSClassToFileExplorerEl(folderPath, 'has-folder-note', false, plugin);
}

/** The path that a new folder note of the folder gets. */
function getFolderNotePath(plugin: FolderNotesPlugin, folderPath: string, type: string): string {
	const fileName = getFolderNoteName(plugin, getFolderNameFromPathString(folderPath));
	const path = plugin.settings.storageLocation === 'parentFolder'
		? getFolderPathFromString(folderPath)
		: folderPath;
	return buildFullPath({ path }, fileName + type);
}

async function handleCreateFolderNote(
	plugin: FolderNotesPlugin,
	folderNoteType: string,
	path: string,
	extension: string,
): Promise<TFile> {
	let content = '';
	if (extension !== '.md') {
		if (
			plugin.settings.templatePath &&
			folderNoteType.split('.').pop() ===
			plugin.settings.templatePath.split('.').pop()
		) {
			const templateFile = plugin.app.vault.getAbstractFileByPath(
				plugin.settings.templatePath,
			);
			if (templateFile instanceof TFile) {
				if (!['md', 'canvas', 'txt'].includes(templateFile.extension)) {
					const data = await plugin.app.vault.readBinary(templateFile);
					return plugin.app.vault.createBinary(path, data);
				}
				content = await plugin.app.vault.read(templateFile);
				if (
					extension === '.excalidraw' &&
					!content.includes(
						'==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this activeDocument. ⚠==',
					)
				) {
					content = await getDefaultTemplate(plugin.app);
				}
			}
		} else if (
			plugin.settings.folderNoteType === '.excalidraw' ||
			extension === '.excalidraw'
		) {
			content = await getDefaultTemplate(plugin.app);
		} else if (plugin.settings.folderNoteType === '.canvas') {
			content = '{}';
		}
	}

	return plugin.app.vault.create(path, content);
}

/** Frees the name of the folder note, which a detached note of another file type still has. */
async function moveDetachedNoteAway(
	plugin: FolderNotesPlugin,
	detachedNote: TFile,
): Promise<void> {
	const baseName = removeExtension(detachedNote.path);
	let count = 1;
	let newPath: string;
	do {
		newPath = `${baseName} (${count}).${detachedNote.extension}`;
		count++;
	} while (plugin.app.vault.getAbstractFileByPath(newPath));

	await renameOldFolderNote(plugin, detachedNote, newPath);
}

/** Renames a note that stops being the folder note, without renaming its folder too. */
async function renameOldFolderNote(
	plugin: FolderNotesPlugin,
	oldFolderNote: TFile,
	newPath: string,
): Promise<void> {
	replacedFolderNotes.add(oldFolderNote);
	removeCSSClassFromFileExplorerEL(oldFolderNote.path, 'is-folder-note', false, plugin);
	try {
		await plugin.app.fileManager.renameFile(oldFolderNote, newPath);
	} finally {
		replacedFolderNotes.delete(oldFolderNote);
	}
}

export async function turnIntoFolderNote(
	plugin: FolderNotesPlugin,
	file: TFile,
	folder: TFolder,
	folderNote?: TFile | null,
	skipConfirmation?: boolean,
): Promise<void> {
	const detachedExcludedFolder = getDetachedFolder(plugin, folder.path);

	// A detached note can be turned into the folder note again. Then there is nothing to replace.
	if (folderNote && folderNote !== file) {
		if (
			plugin.settings.showRenameConfirmation &&
			!skipConfirmation &&
			!detachedExcludedFolder
		) {
			return new ExistingFolderNoteModal(plugin.app, plugin, file, folder, folderNote).open();
		}

		const CTIME_SLICE_START = 10;
		const RANDOM_SUFFIX_MAX = 1000;
		const randomSuffix = Math.floor(Math.random() * RANDOM_SUFFIX_MAX);
		const ctimeSuffix = file.stat.ctime.toString().slice(CTIME_SLICE_START);
		const newPath = `${folder.path}/${folder.name} (${ctimeSuffix}${randomSuffix}).${folderNote.extension}`;
		await renameOldFolderNote(plugin, folderNote, newPath);
	}

	if (detachedExcludedFolder) {
		await deleteExcludedFolder(plugin, detachedExcludedFolder);
	}

	const path = getFolderNotePath(plugin, folder.path, `.${file.extension}`);
	if (file.path !== path) {
		await plugin.app.fileManager.renameFile(file, path);
	}
	void addCSSClassToFileExplorerEl(path, 'is-folder-note', false, plugin, true);
	void addCSSClassToFileExplorerEl(folder.path, 'has-folder-note', false, plugin);

	removeActiveFolder(plugin);
	setActiveFolder(folder.path, plugin);
}

export async function openFolderNote(
	plugin: FolderNotesPlugin,
	file: TAbstractFile,
	evt?: MouseEvent,
): Promise<void> {
	const { path } = file;
	const focusExistingTab = plugin.settings.focusExistingTab && plugin.settings.openInNewTab;
	const activeFilePath = plugin.app.workspace.getActiveFile()?.path;

	// If already active and not opening in new tab, do nothing
	if (activeFilePath === path && !(Keymap.isModEvent(evt) === 'tab')) {
		return;
	}

	// Try to find an existing tab with this file open
	const foundLeaf = focusExistingTab ? await findLeafWithFile(plugin, path) : null;

	if (foundLeaf) {
		plugin.app.workspace.setActiveLeaf(foundLeaf, { focus: true });
	} else {
		const shouldOpenInNewTab = Keymap.isModEvent(evt) || plugin.settings.openInNewTab;
		const leaf = plugin.app.workspace.getLeaf(shouldOpenInNewTab);
		if (file instanceof TFile) {
			await leaf.openFile(file);
		}
	}
}

async function findLeafWithFile(plugin: FolderNotesPlugin, path: string): Promise<WorkspaceLeaf | null> {
	const leaves: WorkspaceLeaf[] = [];
	plugin.app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.getViewState().state?.file === path) leaves.push(leaf);
	});

	for (const leaf of leaves) {
		// Since Obsidian 1.7.2 a tab restored at startup gets its view only once it is shown.
		await leaf.loadIfDeferred?.();
		// Panes about a file, such as its outline and backlinks, name the file too, but have no navigation.
		if (leaf.view.navigation) return leaf;
	}
	return null;
}

export async function deleteFolderNote(
	plugin: FolderNotesPlugin,
	file: TFile,
	displayModal: boolean,
	folderPath = getFolder(plugin, file)?.path,
): Promise<void> {
	if (plugin.settings.showDeleteConfirmation && displayModal) {
		return new DeleteConfirmationModal(plugin.app, plugin, file).open();
	}
	if (!folderPath) return;

	plugin.settings.excludeFolders = plugin.settings.excludeFolders.filter(
		(excludedFolder) => (excludedFolder.path !== folderPath) || !excludedFolder.showFolderNote);
	void plugin.saveSettings(false);

	removeCSSClassFromFileExplorerEL(folderPath, 'has-folder-note', false, plugin);
	// Documented since Obsidian 1.6.6, but 1.4.10, the oldest version the plugin supports, has it too.
	await plugin.app.fileManager.trashFile?.(file);
}

export function extractFolderName(template: string, changedFileName: string): string | null {
	const [prefix, suffix] = template.split('{{folder_name}}');
	// A fixed name, without the folder name in it.
	if (suffix === undefined) return null;
	if (prefix.trim() === '' && suffix.trim() === '') {
		return changedFileName;
	}
	if (!changedFileName.startsWith(prefix) || !changedFileName.endsWith(suffix)) {
		return null;
	}
	return changedFileName.slice(prefix.length, changedFileName.length - suffix.length);
}

/** The extensions that a folder note can have, in the order in which they are looked up. */
function getFolderNoteExtensions(plugin: FolderNotesPlugin): string[] {
	const { folderNoteType, supportedFileTypes } = plugin.settings;
	const primaryType = normalizeFolderNoteType(folderNoteType).replace('.', '');
	const otherTypes = supportedFileTypes.filter((type) => type !== primaryType);
	const types = supportedFileTypes.includes(primaryType) ? [primaryType, ...otherTypes] : otherTypes;
	return types.flatMap(getLookupExtensions);
}

// Excalidraw drawings are normally kept as markdown, but the Excalidraw plugin can also
// be set up to store them as raw .excalidraw files, so both have to be looked up.
function getLookupExtensions(type: string): string[] {
	const extension = type.startsWith('.') ? type : '.' + type;
	return extension === '.excalidraw' ? ['.md', '.excalidraw'] : [extension];
}

function isFolderNoteExtension(plugin: FolderNotesPlugin, extension: string): boolean {
	return plugin.settings.supportedFileTypes.some(
		(type) => getLookupExtensions(type).includes(extension),
	);
}

export function getFolderNote(
	plugin: FolderNotesPlugin,
	folderPath: string,
	storageLocation?: string,
	file?: TFile,
	oldFolderNoteName?: string,
): TFile | null | undefined {
	for (const path of getPossiblePaths(plugin, folderPath, storageLocation, file, oldFolderNoteName)) {
		const folderNote = plugin.app.vault.getAbstractFileByPath(path);
		if (folderNote instanceof TFile) return folderNote;
	}
	return null;
}

/**
 * Whether the folder has a folder note on disk. Obsidian reports files from another program one by one,
 * the folder first, so getFolderNote() does not find the note of a new folder yet.
 */
export async function hasFolderNoteOnDisk(plugin: FolderNotesPlugin, folderPath: string): Promise<boolean> {
	const { adapter } = plugin.app.vault;
	// All at once: the longer this takes, the more often another program writes the note in the meantime.
	const paths = getPossiblePaths(plugin, folderPath);
	const results = await Promise.all(paths.map((path) => adapter.exists(path)));
	return results.includes(true);
}

/** The paths that the folder note of the folder can have, in the order in which they are looked up. */
function getPossiblePaths(
	plugin: FolderNotesPlugin,
	folderPath: string,
	storageLocation?: string,
	file?: TFile,
	oldFolderNoteName?: string,
): string[] {
	const folder = getFolderInfo(folderPath);
	if (!folder) return [];

	const fileName = resolveFileName(plugin, folder, file, oldFolderNoteName);
	if (!fileName) return [];

	adjustFolderPathForStorage(folder, folderPath, plugin, storageLocation);

	const path = buildFullPath(folder, fileName);
	return getFolderNoteExtensions(plugin).map((extension) => path + extension);
}

/** Whether the folder has a folder note that is not detached. */
export function hasFolderNote(plugin: FolderNotesPlugin, folderPath: string): boolean {
	return !!getFolderNote(plugin, folderPath) && !getDetachedFolder(plugin, folderPath);
}

export function detachFolderNote(plugin: FolderNotesPlugin, file: TFile): void {
	const folder = getFolder(plugin, file);
	if (!folder) return;
	const excludedFolder = new ExcludedFolder(
		folder.path,
		plugin.settings.excludeFolders.length,
		undefined,
		plugin,
	);
	excludedFolder.showFolderNote = true;
	excludedFolder.hideInSettings = true;
	excludedFolder.disableFolderNote = true;
	excludedFolder.disableSync = true;
	excludedFolder.subFolders = false;
	excludedFolder.excludeFromFolderOverview = false;
	excludedFolder.detached = true;
	excludedFolder.detachedFilePath = file.path;
	addExcludedFolder(plugin, excludedFolder);
	void updateCSSClassesForFolderNote(file.path, plugin);
}


export function getFolder(
	plugin: FolderNotesPlugin,
	file: TFile,
	storageLocation?: string,
): TFolder | TAbstractFile | null {
	if (!file) return null;
	let folderName = extractFolderName(plugin.settings.folderNoteName, file.basename);
	if (
		plugin.settings.folderNoteName === file.basename &&
		plugin.settings.storageLocation === 'insideFolder'
	) {
		// Not file.parent, which is null once the file is deleted.
		folderName = getFileNameFromPathString(getFolderPathFromString(file.path));
	}
	if (!folderName) return null;
	let folderPath = getFolderPathFromString(file.path);
	let folder: TFolder | TAbstractFile | null = null;

	if (
		(plugin.settings.storageLocation === 'parentFolder' ||
			storageLocation === 'parentFolder') &&
		storageLocation !== 'insideFolder'
	) {
		if (folderPath.trim() === '' || folderPath === '/') {
			folderPath = folderName;
		} else {
			folderPath = `${folderPath}/${folderName}`;
		}
		folder = plugin.app.vault.getAbstractFileByPath(folderPath);
	} else {
		folder = plugin.app.vault.getAbstractFileByPath(folderPath);
	}

	if (!folder) { return null; }
	return folder;
}

/**
 * The folder whose folder note is the file at `path`, going by the path alone: the file may be gone.
 */
export function getFolderNoteFolder(plugin: FolderNotesPlugin, path: string): TFolder | null {
	const fileName = getFileNameFromPathString(path);
	const baseName = removeExtension(fileName);
	if (!isFolderNoteExtension(plugin, fileName.slice(baseName.length))) return null;

	const parentPath = getFolderPathFromString(path);
	let folderPath = parentPath;
	if (plugin.settings.storageLocation === 'parentFolder') {
		const folderName = extractFolderName(plugin.settings.folderNoteName, baseName);
		if (!folderName) return null;
		folderPath = buildFullPath({ path: parentPath }, folderName);
	}

	const folder = plugin.app.vault.getAbstractFileByPath(folderPath);
	if (!(folder instanceof TFolder)) return null;
	return getFolderNoteName(plugin, folder.name) === baseName ? folder : null;
}

export function getFolderNoteName(plugin: FolderNotesPlugin, folderName: string): string {
	return plugin.settings.folderNoteName.replace('{{folder_name}}', () => folderName);
}

function getFolderInfo(folderPath: string): { path: string; name: string } | null {
	if (!folderPath) return null;
	return {
		path: folderPath,
		name: getFolderNameFromPathString(folderPath),
	};
}

function resolveFileName(
	plugin: FolderNotesPlugin,
	folder: { path: string; name: string },
	file?: TFile,
	oldFolderNoteName?: string,
): string | null {
	const templateName = oldFolderNoteName ?? plugin.settings.folderNoteName;
	if (!templateName) return null;
	const nameSource = file ? file.basename : folder.name;
	return templateName.replace('{{folder_name}}', () => nameSource);
}

function adjustFolderPathForStorage(
	folder: { path: string; name: string },
	folderPath: string,
	plugin: FolderNotesPlugin,
	storageLocation?: string,
): void {
	if (
		(plugin.settings.storageLocation === 'parentFolder' ||
			storageLocation === 'parentFolder') &&
		storageLocation !== 'insideFolder'
	) {
		folder.path = getFolderPathFromString(folderPath);
	}
}

export function buildFullPath(folder: { path: string }, fileName: string): string {
	return folder.path === '' || folder.path === '/' ? fileName : `${folder.path}/${fileName}`;
}

function normalizeFolderNoteType(type: string): string {
	return type === '.excalidraw' ? '.md' : type;
}
