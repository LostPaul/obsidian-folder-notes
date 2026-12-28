import { vi } from 'vitest';
import type { FileExplorerWorkspaceLeaf } from '../../src/globals';
import type FolderNotesPlugin from '../../src/main';

interface FileExplorer {
	/** The classes of an item, as the plugin set them. */
	getClasses(path: string): string[];
	/** The classes of the element around an item, which holds its children too. */
	getParentClasses(path: string): string[];
}

/** Gives the plugin a file explorer that shows everything that is in the vault now. */
export function createFileExplorer(plugin: FolderNotesPlugin): FileExplorer {
	const containerEl = document.createElement('div');
	document.body.replaceChildren(containerEl);

	const fileItems: Record<string, { selfEl: HTMLElement }> = {};
	for (const { path } of plugin.app.vault.getAllLoadedFiles()) {
		const parentEl = containerEl.appendChild(document.createElement('div'));
		const selfEl = parentEl.appendChild(document.createElement('div'));
		selfEl.dataset.path = path;
		fileItems[path] = { selfEl };
	}

	const tabHeaderEl = document.createElement('div');
	tabHeaderEl.dataset.type = 'file-explorer';
	const leaf = {
		containerEl, tabHeaderEl, view: { fileItems },
	} as unknown as FileExplorerWorkspaceLeaf;
	plugin.activeFileExplorer = leaf;
	vi.spyOn(plugin.app.workspace, 'getLeavesOfType')
		.mockImplementation((type) => type === 'file-explorer' ? [leaf as never] : []);

	return {
		getClasses: (path) => [...fileItems[path].selfEl.classList],
		getParentClasses: (path) => [...fileItems[path].selfEl.parentElement!.classList],
	};
}
