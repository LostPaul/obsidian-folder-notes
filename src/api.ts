import { TFile, TFolder } from 'obsidian';
import type FolderNotesPlugin from './main';
import { getFolderNote, createFolderNote } from './functions/folderNoteFunctions';
import { withFolderNoteAutoCreateSuppressed } from './functions/folderNoteAutoCreate';
import { getDetachedFolder, getExcludedFolder } from './ExcludeFolders/functions/folderFunctions';

const API_VERSION = '1.0.0';

/**
 * Public API exposed by the folder-notes plugin on its instance as `plugin.api`.
 *
 * External plugins can access it via:
 *   app.plugins.plugins['folder-notes']?.api
 *
 * The API is available after folder-notes has finished onload (settings loaded).
 */
export interface FolderNotesApi {
	/** Semver-ish version string for feature detection. */
	version: string;

	/**
	 * Returns the folder note TFile for the given folder path only if the
	 * folder's note is enabled — i.e., the folder is not detached and not
	 * excluded with `disableFolderNote`. Matches the plugin's own UI
	 * gating (the rules that decide whether `.has-folder-note` gets
	 * applied in the file explorer).
	 *
	 * Returns null if:
	 *   - the folder does not exist or has no folder note
	 *   - the folder is detached
	 *   - the folder is excluded with disableFolderNote
	 */
	getEnabledFolderNote(folderPath: string): TFile | null;

	/**
	 * Creates a same-named folder beside the note and makes the note that
	 * folder's folder note. With default settings, Projects/A.md becomes
	 * Projects/A/A.md; vault-root notes work too. The final note path follows
	 * the configured folder note name and storage location.
	 * Throws FolderNotesApiPathError if the path is invalid or the target
	 * folder path is already occupied or being created by another conversion.
	 * Throws FolderNotesApiAlreadyFolderNoteError if the note is already
	 * a folder note (e.g. aa/aa.md).
	 */
	convertNoteToFolderNote(notePath: string): Promise<void>;
}

export class FolderNotesApiPathError extends Error {
	constructor(
		message: string,
		readonly notePath: string,
	) {
		super(message);
		this.name = 'FolderNotesApiPathError';
	}
}

export class FolderNotesApiAlreadyFolderNoteError extends Error {
	constructor(readonly notePath: string) {
		super(`Note is already a folder note: ${notePath}`);
		this.name = 'FolderNotesApiAlreadyFolderNoteError';
	}
}

export function getApi(plugin: FolderNotesPlugin): FolderNotesApi {
	return {
		version: API_VERSION,
		getEnabledFolderNote: (folderPath) => getEnabledFolderNote(plugin, folderPath),
		convertNoteToFolderNote: (notePath) => convertNoteToFolderNote(plugin, notePath),
	};
}

function getEnabledFolderNote(plugin: FolderNotesPlugin, folderPath: string): TFile | null {
	const note = getFolderNote(plugin, folderPath);
	if (!note) return null;
	if (getDetachedFolder(plugin, folderPath)) return null;
	const excluded = getExcludedFolder(plugin, folderPath, true);
	if (excluded?.disableFolderNote) return null;
	return note;
}

async function convertNoteToFolderNote(
	plugin: FolderNotesPlugin,
	notePath: string,
): Promise<void> {
	const file = plugin.app.vault.getAbstractFileByPath(notePath);
	if (!(file instanceof TFile)) {
		throw new FolderNotesApiPathError(`No note exists at path: ${notePath}`, notePath);
	}

	const parentFolder = file.parent;
	/* v8 ignore next 3 -- A file that is in the vault always has a parent. */
	if (!(parentFolder instanceof TFolder)) {
		throw new FolderNotesApiPathError(`Note has no parent folder: ${notePath}`, notePath);
	}

	// Guard: already a folder note (e.g. aa/aa.md)
	if (getFolderNote(plugin, parentFolder.path) === file) {
		throw new FolderNotesApiAlreadyFolderNoteError(notePath);
	}

	if (!file.basename || file.basename === '.' || file.basename === '..') {
		throw new FolderNotesApiPathError(`Invalid folder name for note: ${notePath}`, notePath);
	}

	const parentPath = parentFolder.path;
	const newFolderPath = parentPath === '' || parentPath === '/'
		? file.basename
		: `${parentPath}/${file.basename}`;

	if (plugin.app.vault.getAbstractFileByPath(newFolderPath)) {
		throw new FolderNotesApiPathError(`A file or folder already exists at: ${newFolderPath}`, notePath);
	}

	await withFolderNoteAutoCreateSuppressed(plugin, newFolderPath, async () => {
		const newFolder = await plugin.app.vault.createFolder(newFolderPath);
		await createFolderNote(plugin, newFolder.path, false, '.' + file.extension, false, file);
	}, () => {
		throw new FolderNotesApiPathError(`A conversion is already creating: ${newFolderPath}`, notePath);
	});
}
