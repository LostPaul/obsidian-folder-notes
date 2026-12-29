import { vi } from 'vitest';
import { TFolder } from 'obsidian';
import type { FileExplorerWorkspaceLeaf } from '../../src/globals';
import type FolderNotesPlugin from '../../src/main';

export interface FileExplorer {
	containerEl: HTMLElement;
	/** The classes of an item, as the plugin set them. */
	getClasses(path: string): string[];
	/** The classes of the element around an item, which holds its children too. */
	getParentClasses(path: string): string[];
	/** The element that shows the name of a folder. */
	getTitleEl(path: string): HTMLElement;
}

/** Creates the elements that Obsidian shows for a folder. */
export function createFolderEl(path: string): HTMLElement {
	const folderEl = createDiv('nav-folder');
	const selfEl = folderEl.createDiv({ cls: 'nav-folder-title', attr: { 'data-path': path } });
	selfEl.createDiv({ cls: 'nav-folder-title-content', text: path.split('/').pop() });
	return folderEl;
}

/** Gives the plugin a file explorer that shows everything that is in the vault now. */
export function createFileExplorer(plugin: FolderNotesPlugin): FileExplorer {
	const containerEl = createDiv('nav-files-container');
	document.body.replaceChildren(containerEl);

	const fileItems: Record<string, { selfEl: HTMLElement }> = {};
	for (const file of plugin.app.vault.getAllLoadedFiles()) {
		const parentEl = file instanceof TFolder && !file.isRoot() ? createFolderEl(file.path) : createDiv();
		if (!parentEl.firstChild) parentEl.createDiv({ attr: { 'data-path': file.path } });
		containerEl.appendChild(parentEl);
		fileItems[file.path] = { selfEl: parentEl.firstElementChild as HTMLElement };
	}

	// Obsidian keeps the elements of an item and of its children when it is renamed or moved.
	plugin.app.vault.on('rename', (file, oldPath) => {
		for (const [path, item] of Object.entries(fileItems)) {
			if (path !== oldPath && !path.startsWith(`${oldPath}/`)) continue;
			const newPath = file.path + path.slice(oldPath.length);
			delete fileItems[path];
			fileItems[newPath] = item;
			item.selfEl.dataset.path = newPath;
		}
	});

	const tabHeaderEl = document.createElement('div');
	tabHeaderEl.dataset.type = 'file-explorer';
	const leaf = {
		containerEl, tabHeaderEl, view: { fileItems },
	} as unknown as FileExplorerWorkspaceLeaf;
	plugin.activeFileExplorer = leaf;
	vi.spyOn(plugin.app.workspace, 'getLeavesOfType')
		.mockImplementation((type) => type === 'file-explorer' ? [leaf as never] : []);

	return {
		containerEl,
		getClasses: (path) => [...fileItems[path].selfEl.classList],
		getParentClasses: (path) => [...fileItems[path].selfEl.parentElement!.classList],
		getTitleEl: (path) => fileItems[path].selfEl.querySelector('.nav-folder-title-content')!,
	};
}
