import { TFolder, View, type Plugin, type TAbstractFile } from 'obsidian';
import type { FileExplorerWorkspaceLeaf, FileExplorerView } from '../globals';
import type FolderNotesPlugin from '../main';
// Adds the undocumented parts of the Obsidian API to its types.
import type {} from 'obsidian-typings';

function isFileExplorerWorkspaceLeaf(leaf: unknown): leaf is FileExplorerWorkspaceLeaf {
	const tabHeaderEl = (leaf as { tabHeaderEl?: HTMLElement | null } | null)?.tabHeaderEl;
	return tabHeaderEl?.dataset?.type === 'file-explorer';
}

export function getFileNameFromPathString(path: string): string {
	return path.substring(path.lastIndexOf('/') >= 0 ? path.lastIndexOf('/') + 1 : 0);
}

export function getFolderNameFromPathString(path: string): string {
	const PARENT_FOLDER_INDEX = -2;
	const LAST_FOLDER_INDEX = -1;
	if (path.endsWith('.md') || path.endsWith('.canvas')) {
		return path.split('/').slice(PARENT_FOLDER_INDEX)[0];
	}
	return path.split('/').slice(LAST_FOLDER_INDEX)[0];
}

export function removeExtension(name: string): string {
	return name.replace(/\.[^/.]+$/, '');
}

export function getFolderPathFromString(path: string): string {
	const subString = path.lastIndexOf('/') >= 0 ? path.lastIndexOf('/') : 0;
	const folderPath = path.substring(0, subString);
	if (folderPath === '') {
		return '/';
	}
	return folderPath;

}

export function getFileExplorer(
	plugin: Plugin,
): FileExplorerWorkspaceLeaf | undefined {
	let leaf = plugin.app.workspace.getLeavesOfType('file-explorer')[0];

	if (!leaf) { return undefined; }

	/* make.md plugin integration */
	if ((leaf.containerEl?.lastChild as HTMLElement)?.dataset?.type === 'mk-path-view') {
		plugin.app.workspace.iterateAllLeaves((x) => {
			if (isFileExplorerWorkspaceLeaf(x)) {
				leaf = x;
			}
		});
	}

	return isFileExplorerWorkspaceLeaf(leaf) ? leaf : undefined;
}

export function getFileExplorerActiveFolder(plugin: FolderNotesPlugin): TFolder | null {
	// Check if the active view is a file explorer.
	const view = plugin.app.workspace.getActiveViewOfType(View);
	if (view?.getViewType() !== 'file-explorer') return null;
	// Check if there is a focused or active item in the file explorer.
	const fe = view as FileExplorerView;
	const activeFileOrFolder =
		fe.tree.focusedItem?.file ?? fe.activeDom?.file;
	if (!(activeFileOrFolder instanceof TFolder)) return null;
	return activeFileOrFolder;
}

export function getAttachmentFolderPath(plugin: FolderNotesPlugin): string {
	const attachmentFolderPath = plugin.app.vault.getConfig('attachmentFolderPath') as string;
	const cleanAttachmentFolderPath = attachmentFolderPath?.replace('./', '') || '';
	return cleanAttachmentFolderPath;
}

export function isFileInAttachmentFolder(plugin: FolderNotesPlugin, file: TAbstractFile): boolean {
	const attachmentFolderPath = getAttachmentFolderPath(plugin);
	if (!attachmentFolderPath) return false;
	return file.path.startsWith(attachmentFolderPath + '/')
		|| file.path.includes('/' + attachmentFolderPath + '/');
}
