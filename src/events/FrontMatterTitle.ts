import type FolderNotesPlugin from '../main';
import {
	type Listener,
	type Events,
	type ApiInterface,
	type DeferInterface,
	type ListenerRef,
	type EventDispatcherInterface,
	PluginNotEnabledError,
	getDefer,
} from 'front-matter-plugin-api-provider';
import { type App, TFile, TFolder } from 'obsidian';
import { getFolder, getFolderNote } from '../functions/folderNoteFunctions';

interface UpdateData {
	id: string;
	result: boolean;
	path: string;
	pathOnly: boolean;
	breadcrumb?: HTMLElement;
}

interface WrappedUpdateData {
	data: UpdateData;
}

const EXPLORER_READY_TIMEOUT_MS = 10_000;
const EXPLORER_READY_POLL_MS = 250;
const TITLE_DELAYED_RETRY_COUNT = 3;
const TITLE_RETRY_DELAY_MS = 400;

function unpackUpdate(data: UpdateData | WrappedUpdateData): UpdateData {
	return 'data' in data ? data.data : data;
}

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export class FrontMatterTitlePluginHandler {
	plugin: FolderNotesPlugin;
	app!: App;
	api: ApiInterface | null = null;
	deffer: DeferInterface | null = null;
	modifiedFolders: Map<string, TFolder> = new Map();
	eventRef: ListenerRef<'manager:update'> | null = null;
	dispatcher: EventDispatcherInterface<Events> | null = null;
	/**
	 * Resolves once the Front Matter Title API is available and the plugin
	 * has finished its own startup, or immediately when the plugin is
	 * unavailable. Every update method awaits this before resolving titles,
	 * so calls made while the integration is still starting up are delayed
	 * instead of being silently dropped.
	 */
	ready: Promise<void>;
	private disposed = false;
	private fileUpdates = new WeakMap<TFolder, object>();
	constructor(plugin: FolderNotesPlugin) {
		this.plugin = plugin;
		this.app = plugin.app;
		this.ready = this.initialize();
	}

	private async initialize(): Promise<void> {
		try {
			this.deffer = getDefer(this.app);
			if (!this.deffer.isPluginReady()) {
				await this.deffer.awaitPlugin();
			}
			this.api = this.deffer.getApi();
		} catch (error) {
			if (!(error instanceof PluginNotEnabledError)) {
				console.error('[FolderNotes] Failed to initialize the Front Matter Title integration', error);
			}
			return;
		}
		if (this.disposed) return;
		if (this.plugin.settings.frontMatterTitle.enabled) {
			const dispatcher = this.api?.getEventDispatcher();
			if (dispatcher) {
				this.dispatcher = dispatcher;
			}
			const event: Listener<Events, 'manager:update'> = {
				name: 'manager:update',
				cb: (data): void => {
					void this.fmptUpdateFileName(data as unknown as UpdateData, true);
				},
			};
			// Keep ref to remove listener
			const ref = dispatcher?.addListener(event);
			if (ref) {
				this.eventRef = ref;
			}
			this.plugin.updateAllBreadcrumbs();
		}
		// Wait for the Front Matter Title plugin to finish processing all files
		// (it initializes its features a few seconds after layout-ready).
		// Resolving titles earlier is unreliable: the metadata cache may not be
		// populated yet, so titles resolve to null and folder names would get
		// reset to their original name without any later retry.
		try {
			if (!this.deffer.isFeaturesReady()) {
				await this.deffer.awaitFeatures();
			}
		} catch (error) {
			console.warn('[FolderNotes] Failed to await Front Matter Title features', error);
		}
		if (!this.disposed && this.plugin.settings.frontMatterTitle.enabled) {
			// The Front Matter Title plugin processes every file during its own
			// startup, before the listener above gets registered, so those
			// manager:update events are lost. Replay all files once the File
			// Explorer DOM exists so folder names are applied on startup and
			// after this plugin was reloaded.
			void this.updateAllFolderNames();
		}
	}

	deleteEvent(): void {
		this.disposed = true;
		if (this.eventRef && this.dispatcher) {
			this.dispatcher.removeListener(this.eventRef);
		}
		this.eventRef = null;
		this.dispatcher = null;
	}

	async fmptUpdateFileName(data: UpdateData | WrappedUpdateData, isEvent: boolean): Promise<void> {
		// The settings handler resets displayed names before disposing this instance.
		if (this.disposed) return;
		const actualData = unpackUpdate(data);
		if (!this.plugin.settings.frontMatterTitle.enabled) {
			const match = this.findFolderNote(actualData.path);
			if (match) this.applyFolderTitle(match.folder, null, actualData, isEvent);
			return;
		}

		await this.ready;
		if (this.disposed || !this.plugin.settings.frontMatterTitle.enabled || !this.api) return;
		const match = this.findFolderNote(actualData.path);
		if (!match) return;

		const { folder, file } = match;
		const update = {};
		this.fileUpdates.set(folder, update);
		let newName = this.resolveTitle(file.path);
		if (this.shouldRetryMissingTitle(folder, newName, actualData)) {
			newName = await this.resolveWithRetry(file.path, () => this.fileUpdates.get(folder) === update);
			if (!this.isCurrentFileUpdate(file, folder, update)) return;
		}
		this.applyFolderTitle(folder, newName, actualData, isEvent);
	}

	private findFolderNote(path: string): { folder: TFolder; file: TFile } | null {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return null;
		const folder = getFolder(this.plugin, file);
		if (!(folder instanceof TFolder)) return null;
		return getFolderNote(this.plugin, folder.path) === file ? { folder, file } : null;
	}

	private isCurrentFileUpdate(file: TFile, folder: TFolder, update: object): boolean {
		return !this.disposed &&
			this.plugin.settings.frontMatterTitle.enabled &&
			this.fileUpdates.get(folder) === update &&
			this.app.vault.getAbstractFileByPath(folder.path) === folder &&
			getFolderNote(this.plugin, folder.path) === file;
	}

	private shouldRetryMissingTitle(folder: TFolder, title: string | null, data: UpdateData): boolean {
		return !title && Boolean(folder.newName) && !data.pathOnly;
	}

	private applyFolderTitle(
		folder: TFolder,
		title: string | null,
		data: UpdateData,
		isEvent: boolean,
	): void {
		folder.newName = title;
		if (title) {
			this.modifiedFolders.set(folder.path, folder);
		} else {
			this.modifiedFolders.delete(folder.path);
		}
		if (!data.pathOnly) {
			const canRetry = (): boolean => !this.disposed && folder.newName === title;
			void this.plugin.changeFolderNameInExplorer(folder, title, canRetry);
		}
		if (data.breadcrumb) {
			void this.plugin.changeFolderNameInPath(folder, title, data.breadcrumb);
		}
		if (isEvent) this.plugin.updateAllBreadcrumbs();
	}

	async fmptUpdateFolderName(data: UpdateData | WrappedUpdateData, _replacePath: boolean): Promise<void> {
		await this.ready;
		if (this.disposed || !this.plugin.settings.frontMatterTitle.enabled) return;
		const actualData = unpackUpdate(data);
		const folder = this.app.vault.getAbstractFileByPath(actualData.path);
		if (!(folder instanceof TFolder)) return;
		const folderNote = getFolderNote(this.plugin, folder.path);
		if (!folderNote) return;

		const newName = this.resolveTitle(folderNote.path);
		if (!newName) return;
		if (!actualData.pathOnly) this.fileUpdates.delete(folder);
		this.applyFolderTitle(folder, newName, actualData, false);
	}

	/** Catch up on startup updates sent before the listener was installed. */
	async updateAllFolderNames(): Promise<void> {
		await this.waitForFileExplorer();
		if (this.disposed || !this.plugin.settings.frontMatterTitle.enabled || !this.api) return;
		const paths = this.getFolderNotePaths();
		await Promise.all([...paths].map((path) =>
			this.fmptUpdateFileName({ id: '', result: false, path, pathOnly: false }, false),
		));
		if (!this.disposed && this.plugin.settings.frontMatterTitle.enabled) {
			this.plugin.updateAllBreadcrumbs();
		}
	}

	private getFolderNotePaths(): Set<string> {
		const paths = new Set<string>();
		// Vault.getAllFolders() needs Obsidian 1.6.6, which is newer than our minAppVersion.
		for (const folder of this.app.vault.getAllLoadedFiles()) {
			if (!(folder instanceof TFolder) || folder.isRoot()) continue;
			const note = getFolderNote(this.plugin, folder.path);
			if (note) paths.add(note.path);
		}
		return paths;
	}

	private async waitForFileExplorer(): Promise<void> {
		const doc = this.app.workspace.containerEl.ownerDocument;
		const deadline = Date.now() + EXPLORER_READY_TIMEOUT_MS;
		while (!this.disposed && !doc.querySelector('.nav-files-container .nav-folder-title')) {
			if (Date.now() >= deadline) return;
			await delay(EXPLORER_READY_POLL_MS);
		}
	}

	/** Recheck immediately, then repeat at most three times after a short delay. */
	private async resolveWithRetry(path: string, isLatest: () => boolean): Promise<string | null> {
		let title = this.resolveTitle(path);
		for (let retry = 0; retry < TITLE_DELAYED_RETRY_COUNT && !title; retry++) {
			await delay(TITLE_RETRY_DELAY_MS);
			if (this.disposed || !isLatest()) return null;
			title = this.resolveTitle(path);
		}
		return title;
	}

	async getNewFolderName(folder: TFolder): Promise<string | null> {
		if (this.modifiedFolders.has(folder.path)) {
			const modifiedFolder = this.modifiedFolders.get(folder.path);
			if (modifiedFolder) {
				return modifiedFolder.newName;
			}
		}
		const folderNote = getFolderNote(this.plugin, folder.path);
		if (!folderNote) return null;
		const resolver = this.api?.getResolverFactory()?.createResolver('#feature-id#');
		return resolver?.resolve(folderNote?.path ?? '') ?? null;
	}

	async getNewFileName(file: TFile): Promise<string | null> {
		return this.resolveTitle(file?.path ?? '');
	}

	resolveTitle(path: string): string | null {
		const resolver = this.api?.getResolverFactory()?.createResolver('#feature-id#');
		return resolver?.resolve(path) ?? null;
	}
}
