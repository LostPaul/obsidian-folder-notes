import {
	Notice, PluginSettingTab, TFile, TFolder, requireApiVersion,
	type App, type SettingDefinitionItem,
} from 'obsidian';
import type FolderNotesPlugin from '../main';
import type { ExcludePattern } from '../ExcludeFolders/ExcludePattern';
import type { ExcludedFolder } from '../ExcludeFolders/ExcludeFolder';
import { getFolderNote, getFolderNoteName } from '../functions/folderNoteFunctions';
import type { defaultOverviewSettings } from '../obsidian-folder-overview/src/FolderOverview';
import { renderGeneral } from './GeneralSettings';
import { renderFileExplorer } from './FileExplorerSettings';
import { renderPath } from './PathSettings';
import { renderFolderOverview } from './FolderOverviewSettings';
import { renderExcludeFolders } from './ExcludedFoldersSettings';
import { getFolderPathFromString } from '../functions/utils';
import { refreshAllFolderStyles } from '../functions/styleFunctions';
import type { WhitelistedFolder } from '../ExcludeFolders/WhitelistFolder';
import type { WhitelistedPattern } from '../ExcludeFolders/WhitelistPattern';
import { generateId } from '../functions/generateId';
import { showFailedPaths } from '../functions/showFailedPaths';
import { getFolderNotesSettingDefinitions, SETTING_EFFECTS } from './SettingDefinitions';

interface FolderNoteMove {
	folderNote: TFile;
	newPath: string;
}

export interface FolderNotesSettings {
	syncFolderName: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	hideFolderNote: boolean;
	templatePath: string;
	autoCreate: boolean;
	autoCreateForAttachmentFolder: boolean;
	autoCreateFocusFiles: boolean;
	autoCreateForFiles: boolean;
	enableCollapsing: boolean;
	excludeFolders: (ExcludePattern | ExcludedFolder)[];
	whitelistFolders: (WhitelistedFolder | WhitelistedPattern)[];
	showDeleteConfirmation: boolean;
	showRenameConfirmation: boolean;
	underlineFolder: boolean;
	stopWhitespaceCollapsing: boolean;
	underlineFolderInPath: boolean;
	openFolderNoteOnClickInPath: boolean;
	openInNewTab: boolean;
	focusExistingTab: boolean;
	oldFolderNoteName: string | undefined;
	folderNoteName: string;
	newFolderNoteName: string;
	folderNoteType: string;
	disableFolderHighlighting: boolean;
	storageLocation: 'insideFolder' | 'parentFolder';
	syncDelete: boolean;
	defaultOverview: defaultOverviewSettings;
	useSubmenus: boolean;
	syncMove: boolean;
	frontMatterTitle: {
		enabled: boolean;
		explorer: boolean;
		path: boolean;
	},
	settingsTab: string;
	supportedFileTypes: string[];
	boldName: boolean;
	boldNameInPath: boolean;
	cursiveName: boolean;
	cursiveNameInPath: boolean;
	disableOpenFolderNoteOnClick: boolean;
	openByClick: boolean;
	openWithCtrl: boolean;
	openWithAlt: boolean;
	excludeFolderDefaultSettings: ExcludedFolder;
	excludePatternDefaultSettings: ExcludePattern;
	hideCollapsingIcon: boolean;
	hideCollapsingIconForEmptyFolders: boolean;
	ignoreAttachmentFolder: boolean;
	tabManagerEnabled: boolean;
	openSidebar: {
		mobile: boolean;
		desktop: boolean;
	}
	highlightFolder: boolean;
	persistentSettingsTab: {
		afterRestart: boolean;
		afterChangingTab: boolean;
	},
	firstTimeInsertOverview: boolean;
	fvGlobalSettings: {
		autoUpdateLinks: boolean;
	}
	hideFolderNoteNameInPath: boolean;
	fileExplorerRevealMargin: number;
}

export const DEFAULT_SETTINGS: FolderNotesSettings = {
	syncFolderName: true,
	ctrlKey: true,
	altKey: false,
	hideFolderNote: true,
	templatePath: '',
	autoCreate: false,
	autoCreateFocusFiles: true,
	autoCreateForAttachmentFolder: false,
	autoCreateForFiles: false,
	enableCollapsing: false,
	excludeFolders: [],
	whitelistFolders: [],
	showDeleteConfirmation: true,
	underlineFolder: true,
	stopWhitespaceCollapsing: true,
	underlineFolderInPath: true,
	openFolderNoteOnClickInPath: true,
	openInNewTab: false,
	focusExistingTab: false,
	oldFolderNoteName: undefined,
	folderNoteName: '{{folder_name}}',
	folderNoteType: '.md',
	disableFolderHighlighting: false,
	newFolderNoteName: '{{folder_name}}',
	storageLocation: 'insideFolder',
	syncDelete: false,
	showRenameConfirmation: true,
	defaultOverview: {
		id: '',
		folderPath: '',
		title: '{{folderName}} overview',
		showTitle: false,
		depth: 3,
		includeTypes: ['folder', 'markdown'],
		style: 'list',
		disableFileTag: false,
		sortBy: 'name',
		sortByAsc: true,
		showEmptyFolders: false,
		onlyIncludeSubfolders: false,
		storeFolderCondition: true,
		showFolderNotes: false,
		disableCollapseIcon: true,
		alwaysCollapse: false,
		autoSync: true,
		allowDragAndDrop: true,
		hideLinkList: true,
		hideFolderOverview: false,
		useActualLinks: false,
		fmtpIntegration: false,
		titleSize: 1,
		isInCallout: false,
		useWikilinks: true,
	},
	useSubmenus: true,
	syncMove: true,
	frontMatterTitle: {
		enabled: false,
		explorer: true,
		path: true,
	},
	settingsTab: 'general',
	supportedFileTypes: ['md', 'canvas', 'base'],
	boldName: false,
	boldNameInPath: false,
	cursiveName: false,
	cursiveNameInPath: false,
	disableOpenFolderNoteOnClick: false,
	openByClick: true,
	openWithCtrl: false,
	openWithAlt: false,
	excludeFolderDefaultSettings: {
		type: 'folder',
		path: '',
		id: generateId(),
		subFolders: true,
		disableSync: true,
		disableAutoCreate: true,
		disableFolderNote: false,
		enableCollapsing: false,
		position: 0,
		excludeFromFolderOverview: false,
		string: '',
		hideInSettings: false,
		detached: false,
		showFolderNote: false,
	},
	excludePatternDefaultSettings: {
		type: 'pattern',
		path: '',
		id: generateId(),
		subFolders: true,
		includeSubfolders: false,
		disableSync: true,
		disableAutoCreate: true,
		disableFolderNote: false,
		enableCollapsing: false,
		position: 0,
		excludeFromFolderOverview: false,
		string: '',
		hideInSettings: false,
		detached: false,
		showFolderNote: false,
	},
	hideCollapsingIcon: false,
	hideCollapsingIconForEmptyFolders: false,
	tabManagerEnabled: true,
	ignoreAttachmentFolder: true,
	openSidebar: {
		mobile: false,
		desktop: true,
	},
	highlightFolder: true,
	persistentSettingsTab: {
		afterRestart: true,
		afterChangingTab: true,
	},
	firstTimeInsertOverview: true,
	fvGlobalSettings: {
		autoUpdateLinks: false,
	},
	hideFolderNoteNameInPath: false,
	fileExplorerRevealMargin: 4,
};

export class SettingsTab extends PluginSettingTab {
	plugin!: FolderNotesPlugin;
	app!: App;
	excludeFolders!: ExcludedFolder[];
	settingsPage!: HTMLElement;
	constructor(app: App, plugin: FolderNotesPlugin) {
		super(app, plugin);
	}
	TABS = {
		GENERAL: {
			name: 'General',
			id: 'general',
		},
		FOLDER_OVERVIEW: {
			name: 'Folder overview',
			id: 'folder_overview',
		},
		EXCLUDE_FOLDERS: {
			name: 'Exclude folders',
			id: 'exclude_folders',
		},
		FILE_EXPLORER: {
			name: 'File explorer',
			id: 'file_explorer',
		},
		PATH: {
			name: 'Path',
			id: 'path',
		},
	};

	renderSettingsPage(tabId: string): void {
		this.settingsPage.empty();
		switch (tabId.toLocaleLowerCase()) {
			case this.TABS.GENERAL.id:
				void renderGeneral(this);
				break;
			case this.TABS.FOLDER_OVERVIEW.id:
				void renderFolderOverview(this);
				break;
			case this.TABS.EXCLUDE_FOLDERS.id:
				void renderExcludeFolders(this);
				break;
			case this.TABS.FILE_EXPLORER.id:
				void renderFileExplorer(this);
				break;
			case this.TABS.PATH.id:
				void renderPath(this);
				break;
		}
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return getFolderNotesSettingDefinitions(this);
	}

	getControlValue(key: string): unknown {
		const { settings } = this.plugin;
		switch (key) {
			case 'createKey':
				return settings.ctrlKey ? 'ctrl' : 'alt';
			case 'openKey':
				if (settings.openByClick) return 'click';
				return settings.openWithCtrl ? 'ctrl' : 'alt';
			case 'overviewSortOrder':
				return settings.defaultOverview.sortByAsc ? 'asc' : 'desc';
		}
		if (key.startsWith('!')) {
			return !this.getControlValue(key.slice(1));
		}
		return key.split('.').reduce<unknown>(
			(obj, part) => (obj as Record<string, unknown> | undefined)?.[part],
			settings,
		);
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const { settings } = this.plugin;
		if (key === 'createKey') {
			settings.ctrlKey = value === 'ctrl';
			settings.altKey = value === 'alt';
		} else if (key === 'openKey') {
			settings.openByClick = value === 'click';
			settings.openWithCtrl = value === 'ctrl';
			settings.openWithAlt = value === 'alt';
		} else if (key === 'overviewSortOrder') {
			settings.defaultOverview.sortByAsc = value === 'asc';
		} else {
			const path = (key.startsWith('!') ? key.slice(1) : key).split('.');
			const last = path.pop() as string;
			const target = path.reduce<Record<string, unknown>>(
				(obj, part) => obj[part] as Record<string, unknown>,
				settings as unknown as Record<string, unknown>,
			);
			target[last] = key.startsWith('!') ? !value : value;
		}
		if (key === 'defaultOverview.showEmptyFolders') {
			settings.defaultOverview.onlyIncludeSubfolders = false;
		}
		if (key.startsWith('defaultOverview.') || key === 'overviewSortOrder') {
			await this.saveOverviewDefaults();
		} else {
			await this.save();
		}
		SETTING_EFFECTS[key]?.(this, value);
		if (requireApiVersion('1.13.0')) {
			this.refreshDomState();
		}
	}

	async save(): Promise<void> {
		this.plugin.settingsOpened = true;
		await this.plugin.saveSettings();
	}

	async saveOverviewDefaults(): Promise<void> {
		await this.save();
		void this.plugin.updateOverviewView(this.plugin);
	}

	refresh(): void {
		if (requireApiVersion('1.13.0')) {
			this.update();
		} else {
			this.renderTabs();
		}
	}

	/** Called by Obsidian below 1.13, which has no `getSettingDefinitions`. */
	display(): void {
		this.renderTabs();
	}

	private renderTabs(): void {
		const { plugin } = this;
		plugin.settingsOpened = true;
		const { containerEl } = this;
		if (!plugin.settings.persistentSettingsTab.afterChangingTab) {
			plugin.settings.settingsTab = this.TABS.GENERAL.id;
		}

		containerEl.empty();

		const tabBar = containerEl.createEl('nav', { cls: 'fn-settings-tab-bar' });
		for (const [tabId, tabInfo] of Object.entries(this.TABS)) {
			const tabEl = tabBar.createDiv({ cls: 'fn-settings-tab' });
			tabEl.createDiv({ cls: 'fn-settings-tab-name', text: tabInfo.name });
			if (
				plugin.settings.settingsTab.toLocaleLowerCase() ===
					tabId.toLocaleLowerCase()
			) {
				tabEl.addClass('fn-settings-tab-active');
			}
			tabEl.addEventListener('click', () => {
				for (const child of Array.from(tabBar.children)) {
					(child as HTMLElement).classList.remove('fn-settings-tab-active');
					plugin.settings.settingsTab = tabId.toLocaleLowerCase();
					void plugin.saveSettings();
				}
				tabEl.addClass('fn-settings-tab-active');
				this.renderSettingsPage(tabId);
			});
		}
		this.settingsPage = containerEl.createDiv({ cls: 'fn-settings-page' });
		this.renderSettingsPage(plugin.settings.settingsTab);
	}

	async renameFolderNotes(): Promise<void> {
		new Notice('Starting to update folder notes...');
		const moves: FolderNoteMove[] = [];
		const oldTemplate = this.plugin.settings.oldFolderNoteName ?? '{{folder_name}}';

		for (const folder of this.app.vault.getAllLoadedFiles()) {
			if (folder instanceof TFolder) {
				const folderNote = getFolderNote(
					this.plugin,
					folder.path,
					undefined,
					undefined,
					oldTemplate,
				);
				if (!(folderNote instanceof TFile)) { continue; }

				// The old name may not contain the folder's name (e.g. "index"), so take it from the folder
				const newFolderNoteName = getFolderNoteName(this.plugin, folder.name);
				// The vault's root folder has no name
				if (!newFolderNoteName.trim()) { continue; }
				let newPath = '';

				if (this.plugin.settings.storageLocation === 'parentFolder') {
					if (getFolderPathFromString(folder.path).trim() === '/') {
						newPath = `${newFolderNoteName}.${folderNote.extension}`;
					} else {

						newPath = `${folderNote.parent?.path}/${newFolderNoteName}.${folderNote.extension}`;
					}
				} else if (this.plugin.settings.storageLocation === 'insideFolder') {
					newPath = `${folder.path}/${newFolderNoteName}.${folderNote.extension}`;
				}

				moves.push({ folderNote, newPath });
			}
		}

		this.plugin.settings.oldFolderNoteName = this.plugin.settings.folderNoteName;
		void this.plugin.saveSettings();
		await this.moveFolderNotes(moves, 'Could not rename', 'Finished updating folder notes');
	}

	async switchStorageLocation(oldMethod: string): Promise<void> {
		new Notice('Starting to switch storage location...');
		const moves: FolderNoteMove[] = [];
		this.app.vault.getAllLoadedFiles().forEach((file) => {
			if (file instanceof TFolder) {
				const folderNote = getFolderNote(this.plugin, file.path, oldMethod);
				if (folderNote instanceof TFile) {
					if (this.plugin.settings.storageLocation === 'parentFolder') {
						let newPath = '';
						if (getFolderPathFromString(file.path).trim() === '/') {
							newPath = `${folderNote.name}`;
						} else {
							newPath = `${getFolderPathFromString(file.path)}/${folderNote.name}`;
						}
						moves.push({ folderNote, newPath });
					} else if (this.plugin.settings.storageLocation === 'insideFolder') {
						if (getFolderPathFromString(folderNote.path) === file.path) {
							return;
						}
						const newPath = `${file.path}/${folderNote.name}`;
						moves.push({ folderNote, newPath });
					}
				}
			}
		});
		await this.moveFolderNotes(moves, 'Could not move', 'Finished switching storage location');
	}

	/**
	 * Moves the notes one after another and goes on after a failure. Takes the whole list, because a note that was
	 * moved already can look like the old note of another folder.
	 */
	private async moveFolderNotes(
		moves: FolderNoteMove[], failureMessage: string, successMessage: string,
	): Promise<void> {
		const failedPaths: string[] = [];
		for (const { folderNote, newPath } of moves) {
			const { path } = folderNote;
			if (path === newPath) continue;
			try {
				await this.app.fileManager.renameFile(folderNote, newPath);
			} catch (e) {
				console.error(`${failureMessage} ${path} to ${newPath}:`, e);
				failedPaths.push(path);
			}
		}

		if (failedPaths.length > 0) {
			showFailedPaths(failureMessage, failedPaths);
		} else {
			new Notice(successMessage);
		}
	}

	/** Called by Obsidian when the settings are closed or another tab is opened. */
	hide(): void {
		super.hide();
		if (!this.plugin.settingsOpened) { return; }
		this.plugin.settingsOpened = false;
		// While the settings are open, saving them doesn't draw the marks in the file explorer again.
		refreshAllFolderStyles(true, this.plugin);
	}
}
