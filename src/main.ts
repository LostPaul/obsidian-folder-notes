import {
	type App, type TAbstractFile,
	type MarkdownPostProcessorContext,
	type WorkspaceLeaf,
	Component, Plugin, TFile, TFolder,
	parseYaml, Notice, Keymap,
	requireApiVersion, Platform, debounce,
} from 'obsidian';
import {
	type FolderNotesSettings, DEFAULT_SETTINGS, SettingsTab,
} from './settings/SettingsTab';
import { FolderOverview, type defaultOverviewSettings } from './obsidian-folder-overview/src/FolderOverview';
import { Commands } from './Commands';
import type { FileExplorerWorkspaceLeaf } from './globals';
import {
	registerFileExplorerObserver, unregisterFileExplorerObserver,
} from './events/MutationObserver';
import { handleRename } from './events/handleRename';
import {
	getFolderNote, getFolder, openFolderNote, createFolderNote,
} from './functions/folderNoteFunctions';
import { handleCreate } from './events/handleCreate';
import { FrontMatterTitlePluginHandler } from './events/FrontMatterTitle';
import { FolderOverviewSettings } from './obsidian-folder-overview/src/modals/Settings';
import { TabManager } from './events/TabManager';
import './functions/ListComponent';
import { handleDelete } from './events/handleDelete';
import {
	addCSSClassToFileExplorerEl, getFileExplorerElement, removeCSSClassFromFileExplorerEL,
	refreshAllFolderStyles, setActiveFolder, removeActiveFolder,
} from './functions/styleFunctions';
import { getExcludedFolder } from './ExcludeFolders/functions/folderFunctions';
import { getFileExplorer } from './functions/utils';
import { patchMethod } from './functions/patchMethod';
import { FOLDER_OVERVIEW_VIEW, FolderOverviewView } from './obsidian-folder-overview/src/view';
import { registerOverviewCommands } from './obsidian-folder-overview/src/Commands';
import { updateOverviewView, updateViewDropdown } from './obsidian-folder-overview/src/main';
import { FvIndexDB } from './obsidian-folder-overview/src/utils/IndexDB';
import { registerLinkListHiding } from './obsidian-folder-overview/src/utils/LinkListHiding';
import { OverviewBlockLifecycle } from './obsidian-folder-overview/src/utils/OverviewBlockLifecycle';
import { updateAllOverviews } from './obsidian-folder-overview/src/utils/functions';
import { getApi, type FolderNotesApi } from './api';

interface FileExplorerPluginLike extends Plugin {
	revealInFolder: (file: TAbstractFile) => unknown;
}

interface DragManagerLike {
	draggable?: {
		file?: TAbstractFile;
		type?: string;
	} | null;
	setAction(action: string): void;
}

interface ClipboardManagerLike {
	app: App & {
		dragManager?: DragManagerLike;
	};
	handleDragOver: (evt: DragEvent, ...args: unknown[]) => unknown;
	handleDrop: (evt: DragEvent, ...args: unknown[]) => unknown;
}

interface EditModeLike {
	clipboardManager: ClipboardManagerLike;
}

interface ViewWithEditModes {
	editMode?: EditModeLike;
	sourceMode?: EditModeLike;
}

const OVERVIEW_UPDATE_DEBOUNCE_MS = 2000;

type LegacySettingsData = Partial<FolderNotesSettings> & {
	allowWhitespaceCollapsing?: boolean;
	defaultOverview?: defaultOverviewSettings;
};

export default class FolderNotesPlugin extends Plugin {
	settings!: FolderNotesSettings;
	settingsTab!: SettingsTab;
	activeFolderDom!: HTMLElement | null;
	activeFileExplorer!: FileExplorerWorkspaceLeaf;
	fmtpHandler: FrontMatterTitlePluginHandler | null = null;
	hoveredElement: HTMLElement | null = null;
	mouseEvent: MouseEvent | null = null;
	hoverLinkTriggered = false;
	tabManager!: TabManager;
	settingsOpened = false;
	askModalCurrentlyOpen = false;
	fvIndexDB!: FvIndexDB;
	api!: FolderNotesApi;
	private fileExplorerClickComponents: Map<Document, Component> = new Map();
	private isEditorDropPatched = false;
	private updateAllOverviewsDebounced = debounce(() => {
		void updateAllOverviews(this);
	}, OVERVIEW_UPDATE_DEBOUNCE_MS, true);

	async onload(): Promise<void> {
		console.debug('loading folder notes plugin');
		await this.loadSettings();
		this.settingsTab = new SettingsTab(this.app, this);
		this.addSettingTab(this.settingsTab);
		await this.saveSettings();
		this.api = getApi(this);
		this.fvIndexDB = new FvIndexDB(this);

		// Add CSS Classes
		this.addSettingCssClasses();

		new Commands(this.app, this).registerCommands();
		registerOverviewCommands(this);
		registerLinkListHiding(this);

		this.app.workspace.onLayoutReady(() => this.onLayoutReady());

		if (!this.settings.persistentSettingsTab.afterRestart) {
			this.settings.settingsTab = 'general';
		}

		this.registerDomEvent(window, 'keydown', (event: KeyboardEvent) => {
			const { hoveredElement } = this;
			if (this.hoverLinkTriggered) return;
			if (!hoveredElement) return;
			if (!Keymap.isModEvent(event)) return;

			const folderPath = hoveredElement?.parentElement?.getAttribute('data-path') || '';
			const folderNote = getFolderNote(this, folderPath);
			if (!folderNote) return;

			this.app.workspace.trigger('hover-link', {
				event: this.mouseEvent,
				source: 'preview',
				hoverParent: {
					file: folderNote,
				},
				targetEl: hoveredElement,
				linktext: folderNote?.basename,
				sourcePath: folderNote?.path,
			});
			this.hoverLinkTriggered = true;
		});

		this.registerEvent(this.app.workspace.on('file-open', (openFile: TFile | null) => {
			removeActiveFolder(this);

			if (!openFile || !openFile.basename) { return; }

			const folder = getFolder(this, openFile);
			if (!(folder instanceof TFolder)) { return; }
			const excludedFolder = getExcludedFolder(this, folder.path, true);
			if (excludedFolder?.disableFolderNote) return;
			const folderNote = getFolderNote(this, folder.path);
			if (!folderNote) { return; }
			if (folderNote.path !== openFile.path) { return; }
			setActiveFolder(folder.path, this);
			if (!excludedFolder?.showFolderNote) {
				this.revealFolderNoteInExplorer(folder, folderNote.path);
			}
		}));

		this.registerEvent(this.app.vault.on('create', (file: TAbstractFile) => {
			handleCreate(file, this).catch((err) => {
				console.error(err); new Notice('Error handling file creation');
			});
			this.handleVaultChange();
		}));

		this.registerEvent(this.app.vault.on('rename', (file: TAbstractFile, oldPath: string) => {
			handleRename(file, oldPath, this);
			this.handleVaultChange();
		}));

		this.registerEvent(this.app.vault.on('delete', (file: TAbstractFile) => {
			handleDelete(file, this);
			this.handleVaultChange();
		}));

		this.registerMarkdownCodeBlockProcessor(
			'folder-overview',
			(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
				this.handleOverviewBlock(source, el, ctx);
			},
		);
	}

	private getSettingCssClasses(): Record<string, boolean> {
		return {
			'folder-notes-plugin': true,
			'hide-folder-note': this.settings.hideFolderNote,
			'fn-hide-empty-collapse-icon': this.settings.hideCollapsingIconForEmptyFolders,
			'folder-note-hide-name-path': this.settings.hideFolderNoteNameInPath,
			'folder-note-underline': this.settings.underlineFolder,
			'folder-note-bold': this.settings.boldName,
			'folder-note-cursive': this.settings.cursiveName,
			'folder-note-bold-path': this.settings.boldNameInPath,
			'folder-note-cursive-path': this.settings.cursiveNameInPath,
			'folder-note-underline-path': this.settings.underlineFolderInPath,
			'fn-whitespace-stop-collapsing': this.settings.stopWhitespaceCollapsing,
			'fn-hide-collapse-icon': this.settings.hideCollapsingIcon,
			'fn-ignore-attachment-folder': this.settings.ignoreAttachmentFolder,
			'disable-folder-highlight': !this.settings.highlightFolder,
			'version-1-7-2': requireApiVersion('1.7.2'),
		};
	}

	addSettingCssClasses(doc: Document = this.app.workspace.containerEl.ownerDocument): void {
		Object.entries(this.getSettingCssClasses()).forEach(([name, enabled]) => {
			doc.body.classList.toggle(name, enabled);
		});
	}

	private removeSettingCssClasses(doc: Document): void {
		doc.body.classList.remove(...Object.keys(this.getSettingCssClasses()));
	}

	private registerFileExplorerClickEvents(): void {
		const { workspace } = this.app;
		this.registerEvent(workspace.on('window-open', (workspaceWindow) => {
			this.registerFileExplorerDocument(workspaceWindow.doc);
		}));
		this.registerEvent(workspace.on('window-close', (workspaceWindow) => {
			const component = this.fileExplorerClickComponents.get(workspaceWindow.doc);
			if (component) this.removeChild(component);
		}));

		// Focus can be in a pop-out while the plugin loads, so always include the main document.
		this.registerFileExplorerDocument(workspace.containerEl.ownerDocument);
		workspace.iterateAllLeaves((leaf) => {
			this.registerFileExplorerDocument(leaf.view.containerEl.ownerDocument);
		});
	}

	private registerFileExplorerDocument(doc: Document): void {
		if (this.fileExplorerClickComponents.has(doc)) return;

		const component = this.addChild(new Component());
		this.fileExplorerClickComponents.set(doc, component);
		this.addSettingCssClasses(doc);
		component.register(() => {
			this.removeSettingCssClasses(doc);
			this.fileExplorerClickComponents.delete(doc);
		});
		component.registerDomEvent(doc, 'click', (evt: MouseEvent) => {
			this.handleFileExplorerClick(evt);
		}, true);
		component.registerDomEvent(doc, 'auxclick', (evt: MouseEvent) => {
			const rightClick = 2;
			if (evt.button === rightClick) return;
			this.handleFileExplorerClick(evt);
		}, true);
	}

	onLayoutReady(): void {
		if (!this._loaded) {
			return;
		}

		this.registerFileExplorerClickEvents();
		registerFileExplorerObserver(this);

		const fileExplorer = getFileExplorer(this);
		const infinityScroll = fileExplorer?.view?.tree?.infinityScroll;

		if (infinityScroll) {
			// increase infinity scroll buffer to show hidden folder notes
			// Issue: https://github.com/LostPaul/obsidian-folder-notes/issues/274
			infinityScroll.rootMargin = 1.5;
		}

		this.registerView(FOLDER_OVERVIEW_VIEW, (leaf: WorkspaceLeaf) => {
			return new FolderOverviewView(leaf, this);
		});

		this.registerEvent(this.app.workspace.on('layout-change', () => {
			this.tabManager.updateTabs();
			this.patchEditorDrop();
		}));

		if (this.app.plugins.getPlugin('obsidian-front-matter-title-plugin')) {
			this.fmtpHandler = new FrontMatterTitlePluginHandler(this);
		}
		this.tabManager = new TabManager(this);
		this.tabManager.updateTabs();

		this.patchRevealInFolder();
		this.patchEditorDrop();

		if (this.settings.fvGlobalSettings.autoUpdateLinks) {
			this.fvIndexDB.init(false);
		}
	}

	/** Makes "Reveal file in navigation" show the folder of a hidden folder note. */
	private patchRevealInFolder(): void {
		const fileExplorerPlugin = this.app.internalPlugins.getEnabledPluginById('file-explorer');
		if (!fileExplorerPlugin) return;

		const getRevealed = (file: TAbstractFile): TAbstractFile => this.getRevealedFile(file);
		const fileExplorer = fileExplorerPlugin as unknown as FileExplorerPluginLike;
		patchMethod(this, fileExplorer, 'revealInFolder', (original) =>
			function (this: FileExplorerPluginLike, file: TAbstractFile): unknown {
				return original.call(this, getRevealed(file));
			});
	}

	/** The folder of the file, if that is what the file explorer shows instead of it. */
	private getRevealedFile(file: TAbstractFile): TAbstractFile {
		if (!(file instanceof TFile) || !this.settings.hideFolderNote) return file;
		const folder = getFolder(this, file);
		if (!(folder instanceof TFolder)) return file;
		if (getFolderNote(this, folder.path)?.path !== file.path) return file;
		const excludedFolder = getExcludedFolder(this, folder.path, true);
		if (excludedFolder?.showFolderNote || excludedFolder?.disableFolderNote) return file;
		return folder;
	}

	/**
	 * Makes a folder that is dropped on a note insert a link to its folder note.
	 * All editors share the patched object, but it can only be reached through an open note.
	 */
	private patchEditorDrop(): void {
		if (this.isEditorDropPatched) return;
		const clipboardManager = this.app.workspace.getLeavesOfType('markdown')
			.map(({ view }) => view as ViewWithEditModes)
			.map((view) => (view.editMode ?? view.sourceMode)?.clipboardManager)
			.find((manager) => manager);
		if (!clipboardManager) return;

		this.isEditorDropPatched = true;
		const clipboardProto = Object.getPrototypeOf(clipboardManager) as ClipboardManagerLike;
		const getDraggedFolderNote = (draggable: DragManagerLike['draggable']): TFile | null | undefined =>
			draggable?.file instanceof TFolder ? getFolderNote(this, draggable.file.path) : null;

		patchMethod(this, clipboardProto, 'handleDragOver', (original) =>
			function (this: ClipboardManagerLike, evt, ...args): unknown {
				const { dragManager } = this.app;
				if (dragManager && getDraggedFolderNote(dragManager.draggable)) {
					dragManager.setAction(
						window.i18next.t('interface.drag-and-drop.insert-link-here'),
					);
					return undefined;
				}
				return original.call(this, evt, ...args);
			});
		patchMethod(this, clipboardProto, 'handleDrop', (original) =>
			function (this: ClipboardManagerLike, evt, ...args): unknown {
				const draggable = this.app.dragManager?.draggable;
				const folderNote = getDraggedFolderNote(draggable);
				if (draggable && folderNote) {
					draggable.file = folderNote;
					draggable.type = 'file';
				}
				return original.call(this, evt, ...args);
			});
	}

	private revealFolderNoteInExplorer(folder: TFolder, folderNotePath: string): void {
		if (!this.settings.hideFolderNote) return;
		const fileExplorerView = getFileExplorer(this)?.view;
		if (!fileExplorerView?.autoRevealFile) return;
		const { defaultView } = fileExplorerView.containerEl.ownerDocument;
		if (!defaultView) return;
		const folderNoteIsStillActive = (): boolean =>
			this.app.workspace.getActiveFile()?.path === folderNotePath;

		defaultView.requestAnimationFrame(() => {
			if (!folderNoteIsStillActive()) return;

			const ancestors: TFolder[] = [];
			let { parent } = folder;
			while (parent && !parent.isRoot()) {
				ancestors.unshift(parent);
				({ parent } = parent);
			}
			for (const ancestor of ancestors) {
				fileExplorerView.fileItems?.[ancestor.path]?.setCollapsed?.(false);
			}

			defaultView.requestAnimationFrame(() => {
				if (!folderNoteIsStillActive()) return;
				const folderItem = fileExplorerView.fileItems?.[folder.path];
				if (!folderItem) return;
				fileExplorerView.tree.infinityScroll?.scrollIntoView(
					folderItem,
					this.settings.fileExplorerRevealMargin,
				);
			});
		});
	}

	handleVaultChange(): void {
		// Obsidian fires 'create' for every existing file while the vault loads.
		if (!this.app.workspace.layoutReady) return;
		if (!this.settings.fvGlobalSettings.autoUpdateLinks) return;
		this.updateAllOverviewsDebounced();
	}

	handleFileExplorerClick(evt: MouseEvent): void {
		const target = evt.target as HTMLElement;
		if (evt.shiftKey) return;
		if (this.isMobileClickDisabled()) return;

		const { folderTitleEl, onlyClickedOnFolderTitle } = this.getFolderTitleInfo(target);
		if (!folderTitleEl) return;
		if (this.shouldIgnoreClickByWhitespaceOrCollapse(target, onlyClickedOnFolderTitle)) return;

		const folderPath = folderTitleEl.getAttribute('data-path');
		if (!folderPath) return;
		const excludedFolder = getExcludedFolder(this, folderPath, true);
		if (excludedFolder?.disableFolderNote) return;

		const usedCtrl = this.isCtrlUsed(evt);
		const folderNote = getFolderNote(this, folderPath);

		if (!folderNote && this.shouldCreateNote(evt, usedCtrl)) {
			this.createNoteAndMark(folderPath);
			return;
		}
		if (!(folderNote instanceof TFile)) return;
		if (!this.shouldOpenNote(usedCtrl, evt)) return;

		const { enableCollapsing } = excludedFolder ?? this.settings;
		if (!enableCollapsing || usedCtrl) {
			evt.preventDefault();
			evt.stopImmediatePropagation();
			if (evt.type === 'click' && !usedCtrl && !evt.altKey) {
				this.syncFileExplorerSelection(folderPath);
			}
		}

		void openFolderNote(this, folderNote, evt);
	}

	private syncFileExplorerSelection(folderPath: string): void {
		const fileExplorerView = getFileExplorer(this)?.view;
		const tree = fileExplorerView?.tree;
		const folderItem = fileExplorerView?.fileItems?.[folderPath];
		if (!tree || !folderItem) return;

		// Keep Obsidian's selection state aligned with the clicked folder when we
		// stop propagation to prevent collapsing, so Shift+Click starts from here.
		tree.clearSelectedDoms?.();
		tree.setFocusedItem?.(folderItem, false);
	}

	private isMobileClickDisabled(): boolean {
		return Platform.isMobile && this.settings.disableOpenFolderNoteOnClick;
	}

	private getFolderTitleInfo(target: HTMLElement): {
		folderTitleEl: HTMLElement | null;
		onlyClickedOnFolderTitle: boolean;
	} {
		const folderTitleEl = target.closest('.nav-folder-title');
		const onlyClickedOnFolderTitle = !!target.closest('.nav-folder-title-content');
		return {
			folderTitleEl: folderTitleEl?.instanceOf(HTMLElement) ? folderTitleEl : null,
			onlyClickedOnFolderTitle,
		};
	}

	private shouldIgnoreClickByWhitespaceOrCollapse(
		target: HTMLElement,
		onlyClickedOnFolderTitle: boolean,
	): boolean {
		if (!this.settings.stopWhitespaceCollapsing && !onlyClickedOnFolderTitle) return true;
		if (target.closest('.collapse-icon')) return true;
		return false;
	}

	private isCtrlUsed(evt: MouseEvent): boolean {
		return Platform.isMacOS ? evt.metaKey : evt.ctrlKey;
	}

	private shouldCreateNote(evt: MouseEvent, usedCtrl: boolean): boolean {
		const isTabMod = Keymap.isModEvent(evt) === 'tab';
		if (!(evt.altKey || isTabMod)) return false;
		return (this.settings.altKey && evt.altKey) || (usedCtrl && this.settings.ctrlKey);
	}

	private createNoteAndMark(folderPath: string): void {
		void createFolderNote(this, folderPath, true, undefined, true);
		void addCSSClassToFileExplorerEl(folderPath, 'has-folder-note', false, this);
		void removeCSSClassFromFileExplorerEL(folderPath, 'has-not-folder-note', false, this);
	}

	private shouldOpenNote(usedCtrl: boolean, evt: MouseEvent): boolean {
		if (this.settings.openWithCtrl && !usedCtrl) return false;
		if (this.settings.openWithAlt && !evt.altKey) return false;
		return true;
	}

	handleOverviewBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
		const lifecycle = new OverviewBlockLifecycle(el, () => {
			new FolderOverviewSettings(
				this.app,
				this,
				parseYaml(source) as defaultOverviewSettings,
				ctx,
				el,
				this.settings.defaultOverview,
			).open();
		});
		ctx.addChild(lifecycle);

		try {
			if (this.app.workspace.layoutReady) {
				const { defaultOverview } = this.settings;
				const folderOverview = new FolderOverview(
					this,
					ctx,
					source,
					el,
					defaultOverview,
				);
				void folderOverview.create(this, el, ctx);
			} else {
				this.app.workspace.onLayoutReady(() => {
					if (lifecycle.disposed) return;
					const folderOverview = new FolderOverview(
						this,
						ctx,
						source,
						el,
						this.settings.defaultOverview,
					);
					void folderOverview.create(this, el, ctx);
				});
			}
		} catch (e) {
			new Notice('Error creating folder overview (folder notes plugin) - check console for more details');
			console.error(e);
		}
	}

	async activateOverviewView(): Promise<void> {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(FOLDER_OVERVIEW_VIEW);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getRightLeaf(false);
			await leaf?.setViewState({ type: FOLDER_OVERVIEW_VIEW, active: true });
		}

		if (!leaf) return;
		if (requireApiVersion('1.7.2')) {
			await workspace.revealLeaf(leaf);
		} else {
			workspace.setActiveLeaf(leaf, { focus: true });
		}
	}

	updateOverviewView: typeof updateOverviewView = updateOverviewView;
	updateViewDropdown: typeof updateViewDropdown = updateViewDropdown;

	isEmptyFolderNoteFolder(folder: TFolder): boolean {
		let attachmentFolderPath = this.app.vault.getConfig('attachmentFolderPath') as string;
		const cleanAttachmentFolderPath = attachmentFolderPath?.replace('./', '') || '';
		const attachmentsAreInRootFolder = attachmentFolderPath === './'
			|| attachmentFolderPath === '';
		const threshold = this.settings.storageLocation === 'insideFolder' ? 1 : 0;
		if (folder.children.length === 0) {
			void addCSSClassToFileExplorerEl(folder.path, 'fn-empty-folder', false, this);
		}
		attachmentFolderPath = `${folder.path}/${cleanAttachmentFolderPath}`;

		if (folder.children.length === threshold) {
			void addCSSClassToFileExplorerEl(folder.path, 'fn-empty-folder', false, this);
			return true;
		} else if (folder.children.length > threshold) {
			if (attachmentsAreInRootFolder) {
				return false;
			} else if (
				this.app.vault.getAbstractFileByPath(attachmentFolderPath) instanceof TFolder
			) {
				const attachmentFolder = this.app.vault.getAbstractFileByPath(attachmentFolderPath);
				if (
					attachmentFolder instanceof TFolder &&
					folder.children.length <= threshold + 1
				) {
					void addCSSClassToFileExplorerEl(folder.path, 'fn-empty-folder', false, this);
					void addCSSClassToFileExplorerEl(
						folder.path, 'fn-has-attachment-folder',
						false, this,
					);
					void addCSSClassToFileExplorerEl(
						folder.path, 'fn-has-attachment-folder',
						true, this,
					);
				}
				return folder.children.length <= threshold + 1;
			}
			return false;

		}
		return true;
	}

	async changeFolderNameInExplorer(
		folder: TFolder,
		newName: string | null | undefined,
		canRetry?: () => boolean,
		count = 0,
	): Promise<void> {
		const MAX_RETRY_COUNT = 5;
		const RETRY_DELAY_MS = 500;
		if (!newName) newName = folder.name;
		let fileExplorerItem = getFileExplorerElement(folder.path, this);
		if (!fileExplorerItem) {
			if (canRetry?.() && count < MAX_RETRY_COUNT) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, RETRY_DELAY_MS));
				if (canRetry()) {
					void this.changeFolderNameInExplorer(folder, newName, canRetry, count + 1);
				}
				return;
			}
			return;
		}

		fileExplorerItem = fileExplorerItem?.querySelector('div.nav-folder-title-content');
		if (!fileExplorerItem) { return; }
		// During a rename Obsidian makes the name editable; overwriting it would discard the user's input.
		if (fileExplorerItem.hasAttribute('contenteditable')) { return; }
		if (this.settings.frontMatterTitle.explorer && this.settings.frontMatterTitle.enabled) {
			// Skip redundant writes: the file explorer mutation observer re-applies
			// folder names when Obsidian rewrites the title text, and writing the
			// same value again would trigger the observer once more. Compare
			// textContent, not innerText: innerText returns the rendered text, so a
			// theme's text-transform would make it differ from the title forever.
			if (fileExplorerItem.textContent !== newName) {
				fileExplorerItem.textContent = newName;
			}
			(fileExplorerItem).setAttribute('old-name', folder.name);
		} else {
			if (fileExplorerItem.textContent !== folder.name) {
				fileExplorerItem.textContent = folder.name;
			}
			(fileExplorerItem).removeAttribute('old-name');
		}
	}

	async changeFolderNameInPath(
		folder: TFolder,
		newName: string | null | undefined,
		breadcrumb: HTMLElement,
	): Promise<void> {
		if (!newName) newName = folder.name;

		breadcrumb.textContent = folder.newName || folder.name;
		breadcrumb.setAttribute('old-name', folder.name);
		breadcrumb.setAttribute('data-path', folder.path);
	}

	/**
	 * Updates all folder names in the path above the note editor
	*/
	updateAllBreadcrumbs(remove?: boolean): void {
		if (!this.settings.frontMatterTitle.path && !remove) { return; }
		const viewHeaderItems = activeDocument.querySelectorAll('span.view-header-breadcrumb');
		const files = this.app.vault.getAllLoadedFiles().filter((file) => file instanceof TFolder);
		viewHeaderItems.forEach((item) => {
			if (!item.hasAttribute('data-path')) { return; }
			const path = item.getAttribute('data-path');
			const folder = files.find((file) => file.path === path);
			if (!(folder instanceof TFolder)) { return; }
			if (remove) {
				item.textContent = folder.name;
				item.removeAttribute('old-name');
			} else {
				item.textContent = folder.newName || folder.name;
				item.setAttribute('old-name', folder.name);
				item.setAttribute('data-path', folder.path);
			}
		});
	}

	onunload(): void {
		unregisterFileExplorerObserver();
		this.removeSettingCssClasses(this.app.workspace.containerEl.ownerDocument);
		removeActiveFolder(this);
		if (this.fmtpHandler) {
			this.fmtpHandler.deleteEvent();
		}
	}

	async loadSettings(): Promise<void> {
		const data = await this.loadData() as LegacySettingsData | null;
		if (data) {
			if (data.allowWhitespaceCollapsing === true) {
				data.stopWhitespaceCollapsing = false;
				delete data.allowWhitespaceCollapsing;
			} else if (data.allowWhitespaceCollapsing === false) {
				data.stopWhitespaceCollapsing = true;
				delete data.allowWhitespaceCollapsing;
			}
		}

		this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
		if (!this.settings.oldFolderNoteName) {
			this.settings.oldFolderNoteName = this.settings.folderNoteName;
		}

		if (!data) { return; }
		const overview = data.defaultOverview;
		if (!overview) { return; }
		this.settings.defaultOverview = Object.assign(
			{}, DEFAULT_SETTINGS.defaultOverview, overview,
		);
	}

	async saveSettings(reloadStyles?: boolean): Promise<void> {
		await this.saveData(this.settings);
		// cleanup any css if we need too
		if ((!this.settingsOpened || reloadStyles === true) && reloadStyles !== false) {
			refreshAllFolderStyles(true, this);
		}
	}

}
