import { Keymap, Platform } from 'obsidian';
import type FolderNotesPlugin from '../main';
import { getFolderNote, getFolderNoteFolder } from '../functions/folderNoteFunctions';
import { handleViewHeaderClick } from './handleClick';
import { getExcludedFolder } from '../ExcludeFolders/functions/folderFunctions';
import { updateCSSClassesForFolder } from '../functions/styleFunctions';

let fileExplorerMutationObserver: MutationObserver | null = null;
let observedExplorer: HTMLElement | null = null;
let reconcileTimeout: number | null = null;

export function registerFileExplorerObserver(plugin: FolderNotesPlugin): void {
	// Run once on initial layout
	plugin.app.workspace.onLayoutReady(() => {
		initializeFolderNoteFeatures(plugin);
		initializeBreadcrumbs(plugin);
	});

	// Re-run when layout changes (e.g. File Explorer is reopened)
	plugin.registerEvent(
		plugin.app.workspace.on('layout-change', () => {
			initializeFolderNoteFeatures(plugin);

			const activeLeaf = plugin.app.workspace.getActiveFileView()?.containerEl;
			if (!activeLeaf) return;

			const titleContainer = activeLeaf.querySelector('.view-header-title-container');
			if (!titleContainer?.instanceOf(HTMLElement)) return;

			void updateFolderNamesInPath(plugin, titleContainer);
		}),
	);
}

export function unregisterFileExplorerObserver(): void {
	if (fileExplorerMutationObserver) {
		fileExplorerMutationObserver.disconnect();
		fileExplorerMutationObserver = null;
	}
	observedExplorer = null;
	if (reconcileTimeout !== null) {
		window.clearTimeout(reconcileTimeout);
		reconcileTimeout = null;
	}
}

function initializeFolderNoteFeatures(plugin: FolderNotesPlugin): void {
	const doc = plugin.app.workspace.containerEl.ownerDocument;
	const explorer = doc.querySelector<HTMLElement>('.nav-files-container');
	if (!fileExplorerMutationObserver || explorer !== observedExplorer) {
		unregisterFileExplorerObserver();
		observeFolderTitleMutations(plugin, doc, explorer);
	}
	initializeAllFolderTitles(plugin, doc);
}

function initializeBreadcrumbs(plugin: FolderNotesPlugin): void {
	const titleContainers = activeDocument.querySelectorAll('.view-header-title-container');
	if (!titleContainers.length) return;
	titleContainers.forEach((container) => {
		if (!(container.instanceOf(HTMLElement))) return;
		scheduleIdle(() => { void updateFolderNamesInPath(plugin, container); }, { timeout: 1000 });
	});
}

/**
 * Observes the File Explorer for newly added folder elements and applies plugin logic (e.g., styles, event listeners)
 * automatically when folders are created, expanded, or when the File Explorer view is reopened.
 *
 * Folder overviews with the explorer style render folder titles inside notes, so added elements are watched in the
 * whole document. Text changes are only watched in the File Explorer, to stay out of the editor's way.
 */
function observeFolderTitleMutations(
	plugin: FolderNotesPlugin,
	doc: Document,
	explorer: HTMLElement | null,
): void {
	observedExplorer = explorer;
	fileExplorerMutationObserver = new MutationObserver((mutations) => {
		const affectedFolderPaths = new Set<string>();
		let explorerTouched = false;
		for (const mutation of mutations) {
			// Obsidian can rebuild the parent folder title when its children
			// change. Title text is also rewritten directly on a text node,
			// which reports the text node as the mutation target, so fall back
			// to its parent element.
			const target = mutation.target.instanceOf(Element)
				? mutation.target
				: mutation.target.parentElement;
			const folderPath = getAffectedFolderPath(target);
			if (folderPath) {
				if (explorer?.contains(target)) explorerTouched = true;
				affectedFolderPaths.add(folderPath);
			}

			for (const node of Array.from(mutation.addedNodes)) {
				if (!(node.instanceOf(HTMLElement))) continue;
				if (processAddedFolders(node, plugin) && explorer?.contains(node)) {
					explorerTouched = true;
				}
			}
		}

		affectedFolderPaths.forEach((folderPath) => {
			void updateCSSClassesForFolder(folderPath, plugin);
			// Obsidian rewrites the folder title text in place (e.g. when the
			// explorer re-sorts or re-renders after its children change), which
			// wipes the Front Matter Title folder name applied by
			// changeFolderNameInExplorer. Re-apply it for affected folders.
			if (plugin.settings.frontMatterTitle.enabled) {
				void plugin.fmtpHandler?.fmptUpdateFolderName(
					{ id: '', result: false, path: folderPath, pathOnly: false },
					false,
				);
			}
		});

		if (explorer && explorerTouched && plugin.settings.frontMatterTitle.enabled) {
			scheduleFolderTitleReconcile(plugin, explorer);
		}
	});

	fileExplorerMutationObserver.observe(doc, { childList: true, subtree: true });
	if (explorer) {
		fileExplorerMutationObserver.observe(explorer, {
			childList: true,
			characterData: true,
			subtree: true,
		});
	}
}

const RECONCILE_DELAY_MS = 500;

/**
 * Re-applies the Front Matter Title name to every folder in the File Explorer
 * once explorer mutations have settled.
 *
 * Safety net for title texts that got reset outside of the per-mutation
 * handling above, e.g. while the observer was being re-registered or while a
 * re-apply ran while the Front Matter Title resolver was momentarily unable to
 * resolve the title. Applying a title is idempotent and folders without a
 * resolvable title are skipped by fmptUpdateFolderName, so this cannot loop.
 */
function scheduleFolderTitleReconcile(plugin: FolderNotesPlugin, explorer: HTMLElement): void {
	if (reconcileTimeout !== null) {
		window.clearTimeout(reconcileTimeout);
	}
	reconcileTimeout = window.setTimeout(() => {
		reconcileTimeout = null;
		if (observedExplorer === explorer && explorer.isConnected) {
			reconcileFolderTitles(plugin, explorer);
		}
	}, RECONCILE_DELAY_MS);
}

function reconcileFolderTitles(plugin: FolderNotesPlugin, explorer: HTMLElement): void {
	if (!plugin.settings.frontMatterTitle.enabled) return;
	const allTitles = explorer.querySelectorAll('.nav-folder-title');
	for (const folderTitle of Array.from(allTitles)) {
		if (!(folderTitle.instanceOf(HTMLElement))) continue;
		const folderPath = folderTitle.getAttribute('data-path');
		if (!folderPath) continue;
		void plugin.fmtpHandler?.fmptUpdateFolderName(
			{ id: '', result: false, path: folderPath, pathOnly: false },
			false,
		);
	}
}

function getAffectedFolderPath(target: Node | null): string | null {
	if (!target || !(target.instanceOf(HTMLElement))) return null;
	const folder = target.closest('.nav-folder');
	const folderTitle = folder?.querySelector('.nav-folder-title');
	return folderTitle?.getAttribute('data-path') ?? null;
}

function initializeAllFolderTitles(plugin: FolderNotesPlugin, doc: Document): void {
	const allTitles = doc.querySelectorAll('.nav-folder-title-content');
	for (const title of Array.from(allTitles)) {
		const folderTitle = title as HTMLElement;
		const folderEl = folderTitle.closest('.nav-folder-title');
		if (!folderEl) continue;

		const folderPath = folderEl.getAttribute('data-path') || '';
		void setupFolderTitle(folderTitle, plugin, folderPath);
	}
}

function processAddedFolders(node: HTMLElement, plugin: FolderNotesPlugin): boolean {
	const titles: HTMLElement[] = [];
	if (node.matches('.nav-folder-title-content')) {
		titles.push(node);
	}
	node.querySelectorAll('.nav-folder-title-content').forEach((el) => {
		titles.push(el as HTMLElement);
	});
	if (titles.length === 0) return false;

	titles.forEach((folderTitle) => {
		const folderEl = folderTitle.closest('.nav-folder-title');
		const folderPath = folderEl?.getAttribute('data-path') || '';
		const RETRY_TIMEOUT = 50;
		if (!folderEl || !folderPath) {
			window.setTimeout(() => {
				const retryFolderEl = folderTitle.closest('.nav-folder-title');
				const retryFolderPath = retryFolderEl?.getAttribute('data-path') || '';
				if (!fileExplorerMutationObserver || !folderTitle.isConnected) return;
				if (retryFolderEl && retryFolderPath) {
					void setupFolderTitle(folderTitle, plugin, retryFolderPath);
				}
			}, RETRY_TIMEOUT);
			return;
		}
		void setupFolderTitle(folderTitle, plugin, folderPath);
	});
	return true;
}

async function setupFolderTitle(
	folderTitle: HTMLElement,
	plugin: FolderNotesPlugin,
	folderPath: string,
): Promise<void> {
	if (folderTitle.dataset.initialized === 'true') return;
	if (!folderPath) return;

	folderTitle.dataset.initialized = 'true';
	await updateCSSClassesForFolder(folderPath, plugin);
	if (!fileExplorerMutationObserver || !folderTitle.isConnected) {
		delete folderTitle.dataset.initialized;
		return;
	}

	if (plugin.settings.frontMatterTitle.enabled) {
		void plugin.fmtpHandler?.fmptUpdateFolderName(
			{ id: '', result: false, path: folderPath, pathOnly: false },
			false,
		);
	}

	if (Platform.isMobile && plugin.settings.disableOpenFolderNoteOnClick) return;

	plugin.registerDomEvent(folderTitle, 'pointerover', (event: MouseEvent) => {
		plugin.hoveredElement = folderTitle;
		plugin.mouseEvent = event;

		if (!Keymap.isModEvent(event)) return;
		if (!event.targetNode?.instanceOf(HTMLElement)) return;

		const folderNote = getFolderNote(plugin, folderPath);
		if (!folderNote) return;

		plugin.app.workspace.trigger('hover-link', {
			event,
			source: 'preview',
			hoverParent: { file: folderNote },
			targetEl: event.targetNode,
			linktext: folderNote.basename,
			sourcePath: folderNote.path,
		});
		plugin.hoverLinkTriggered = true;
	});

	plugin.registerDomEvent(folderTitle, 'pointerout', () => {
		plugin.hoveredElement = null;
		plugin.mouseEvent = null;
		plugin.hoverLinkTriggered = false;
	});
}

// eslint-disable-next-line complexity -- one branch per breadcrumb state
async function updateFolderNamesInPath(
	plugin: FolderNotesPlugin,
	titleContainer: HTMLElement,
): Promise<void> {
	const titleParent = titleContainer.querySelector('.view-header-title-parent');
	let path = '';
	const TRAILING_SLASH_LENGTH = 1;

	if (titleParent?.childNodes.length === 0) {
		titleContainer.classList.remove('hide-folder-note-title-in-path');
	}

	for (const breadcrumb of Array.from(titleParent?.childNodes ?? [])) {
		if (!breadcrumb.instanceOf(HTMLElement)) continue;
		if (breadcrumb.classList.contains('view-header-breadcrumb-separator')) {
			if (breadcrumb.nextSibling === null) {
				breadcrumb.classList.add('is-last-separator');
			}
			continue;
		}

		path += breadcrumb.getAttribute('old-name') ?? (breadcrumb).innerText.trim();
		path += '/';
		const folderPath = path.slice(0, -TRAILING_SLASH_LENGTH);

		const excludedFolder = getExcludedFolder(plugin, folderPath, true);
		if (excludedFolder?.disableFolderNote) {
			breadcrumb.classList.remove('has-folder-note');
			breadcrumb.removeAttribute('data-path');
			continue;
		}
		const folderNote = getFolderNote(plugin, folderPath);
		const viewHeaderTitle = titleContainer.querySelector('.view-header-title');

		if (viewHeaderTitle && folderNote) {
			const filePath = path + (viewHeaderTitle as HTMLElement).innerText.trim() + '.md';
			const file = plugin.app.vault.getAbstractFileByPath(
				filePath);
			const folder = getFolderNoteFolder(plugin, folderNote, file?.name ?? '');
			if (folder && file && file.path === folderNote?.path && file.parent?.path !== '/') {
				viewHeaderTitle.parentElement?.classList.add('hide-folder-note-title-in-path');
				viewHeaderTitle.classList.add('path-is-folder-note');
			} else {
				viewHeaderTitle.parentElement?.classList.remove('hide-folder-note-title-in-path');
				viewHeaderTitle.classList.remove('path-is-folder-note');
			}
		}
		if (!folderNote) {
			breadcrumb.classList.remove('has-folder-note');
			breadcrumb.removeAttribute('data-path');
			continue;
		}
		breadcrumb.classList.add('has-folder-note');
		breadcrumb?.setAttribute('data-path', path.slice(0, -TRAILING_SLASH_LENGTH));
		if (!breadcrumb.onclick) {
			breadcrumb.addEventListener('click', (e) => {
				void handleViewHeaderClick(e, plugin);
			}, { capture: true });
		}

		if (plugin.settings.frontMatterTitle.enabled) {
			void plugin.fmtpHandler?.fmptUpdateFolderName(
				{ id: '', result: false, path: folderPath, pathOnly: true, breadcrumb: breadcrumb },
				true,
			);
		}
	}
}

// Schedules a callback to run when the browser is idle, or after a timeout as a fallback.
// - callback: The function to execute when idle or after the timeout.
// - options: Optional object with a 'timeout' property (in milliseconds).
function scheduleIdle(callback: () => void, options?: { timeout: number }): void {
	const DEFAULT_IDLE_TIMEOUT = 200;
	if (typeof window.requestIdleCallback === 'function') {
		window.requestIdleCallback(callback, options);
	} else {
		window.setTimeout(callback, options?.timeout || DEFAULT_IDLE_TIMEOUT);
	}
}
