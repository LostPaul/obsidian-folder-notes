import type FolderNotesPlugin from '../../main';
import { getFolderNameFromPathString } from '../../functions/utils';
import type { ExcludedFolder } from '../ExcludeFolder';
import { ExcludePattern } from '../ExcludePattern';
import { Platform, Setting } from 'obsidian';
import { FolderSuggest } from '../../suggesters/FolderSuggester';
import type { SettingsTab } from '../../settings/SettingsTab';
import ExcludedFolderSettings from '../modals/ExcludeFolderSettings';
import {
	updatePattern,
	getExcludedFoldersByPattern,
	getExcludedFoldersByAncestorPattern,
	addExcludePatternListItem,
} from './patternFunctions';
import { getWhitelistedFolder } from './whitelistFolderFunctions';
import { coversPath, sortByPosition } from './ruleFunctions';
import type { WhitelistedFolder } from '../WhitelistFolder';
import type { WhitelistedPattern } from '../WhitelistPattern';

// Names of the folders above the folder at `path` (or above the folder of a note at `path`)
function getAncestorFolderNames(path: string): string[] {
	const segments = path.split('/');
	segments.pop();
	if (path.endsWith('.md') || path.endsWith('.canvas')) segments.pop();
	return segments.filter((segment) => segment !== '');
}

// Sorted so that the last one counts: patterns, then folders, then the detached folder
function combineExcluded(
	plugin: FolderNotesPlugin,
	path: string,
	includeDetached: boolean,
	pathOnly?: boolean,
): Array<ExcludedFolder | ExcludePattern> {
	const folderName = getFolderNameFromPathString(path);
	const matchedPatterns = pathOnly
		? []
		: [
			...getExcludedFoldersByPattern(plugin, folderName),
			...getExcludedFoldersByAncestorPattern(plugin, getAncestorFolderNames(path)),
		];
	const excludedByPath = sortByPosition(getExcludedFoldersByPath(plugin, path));
	const combined = [...sortByPosition(matchedPatterns), ...excludedByPath];
	const attached = combined.filter((f) => !f.detached);
	return includeDetached ? [...attached, ...combined.filter((f) => f.detached)] : attached;
}

function aggregateFlags(
	combinedExcludedFolders: Array<ExcludedFolder | ExcludePattern>,
): Partial<ExcludedFolder> | undefined {
	if (combinedExcludedFolders.length === 0) return undefined;
	const result: Partial<ExcludedFolder> = {};
	const propertiesToCopy: (keyof ExcludedFolder)[] = [
		'disableAutoCreate',
		'disableFolderNote',
		'disableSync',
		'enableCollapsing',
		'excludeFromFolderOverview',
		'detached',
		'hideInSettings',
		'id',
		'showFolderNote',
	];
	for (const matchedFolder of combinedExcludedFolders) {
		for (const property of propertiesToCopy) {
			const value = (matchedFolder as Partial<ExcludedFolder>)[property];
			if (value === true) {
				(result)[property] = true as never;
			} else if (!value) {
				(result)[property] = false as never;
			}
		}
	}
	return result;
}

function applyWhitelistOverrides(
	excluded: Partial<ExcludedFolder>,
	whitelisted: WhitelistedFolder | WhitelistedPattern,
): Partial<ExcludedFolder> {
	const out: Partial<ExcludedFolder> = { ...excluded };
	if (out.disableAutoCreate !== undefined) {
		out.disableAutoCreate = !whitelisted.enableAutoCreate;
	}
	if (out.disableFolderNote !== undefined) {
		out.disableFolderNote = !whitelisted.enableFolderNote;
	}
	if (out.disableSync !== undefined) {
		out.disableSync = !whitelisted.enableSync;
	}
	if (whitelisted.disableCollapsing) {
		out.enableCollapsing = false;
	}
	if (out.excludeFromFolderOverview !== undefined) {
		out.excludeFromFolderOverview = !whitelisted.showInFolderOverview;
	}
	out.showFolderNote = !whitelisted.hideInFileExplorer;
	return out;
}

export function getExcludedFolder(
	plugin: FolderNotesPlugin,
	path: string,
	includeDetached: boolean,
	pathOnly?: boolean,
	ignoreWhitelist?: boolean,
): ExcludedFolder | ExcludePattern | undefined {
	const combined = combineExcluded(plugin, path, includeDetached, pathOnly);
	let excluded = aggregateFlags(combined);
	if (excluded && plugin.settings.enableCollapsing) excluded.enableCollapsing = true;

	const whitelist = getWhitelistedFolder(
		plugin,
		path,
	);

	let skipWhitelist = ignoreWhitelist ?? false;
	if (excluded?.detached) skipWhitelist = true;

	if (whitelist && excluded && !skipWhitelist) {
		excluded = applyWhitelistOverrides(excluded, whitelist);
	}

	return excluded as ExcludedFolder | undefined;
}

/** The rule of the settings that excludes the folder, or the one that counts if there are several. */
export function getExcludingRule(
	plugin: FolderNotesPlugin,
	path: string,
): ExcludedFolder | ExcludePattern | undefined {
	return combineExcluded(plugin, path, false).pop();
}

export function getDetachedFolder(
	plugin: FolderNotesPlugin,
	path: string,
): ExcludedFolder | undefined {
	return plugin.settings.excludeFolders.find((f) => f.path === path && f.detached);
}

export function getExcludedFoldersByPath(
	plugin: FolderNotesPlugin,
	path: string,
): ExcludedFolder[] {
	return plugin.settings.excludeFolders.filter((excludedFolder) => coversPath(excludedFolder, path));
}

export function addExcludedFolder(
	plugin: FolderNotesPlugin,
	excludedFolder: ExcludedFolder,
	reloadStyles = true,
): void {
	plugin.settings.excludeFolders.push(excludedFolder);
	void plugin.saveSettings(reloadStyles);
}

export async function deleteExcludedFolder(
	plugin: FolderNotesPlugin,
	excludedFolder: ExcludedFolder,
): Promise<void> {
	plugin.settings.excludeFolders = plugin.settings.excludeFolders.filter(
		(folder) => folder.id !== excludedFolder.id || folder.type === 'pattern',
	);
	await plugin.saveSettings(true);
	resyncArray(plugin);
}

export function updateExcludedFolder(
	plugin: FolderNotesPlugin,
	excludedFolder: ExcludePattern,
	newExcludeFolder: ExcludePattern,
): void {
	plugin.settings.excludeFolders = plugin.settings.excludeFolders.filter(
		(folder) => folder.id !== excludedFolder.id,
	);
	addExcludedFolder(plugin, newExcludeFolder);
}

export function resyncArray(plugin: FolderNotesPlugin): void {
	plugin.settings.excludeFolders = plugin.settings.excludeFolders.sort(
		(a, b) => a.position - b.position,
	);
	plugin.settings.excludeFolders.forEach((folder, index) => {
		folder.position = index;
	});
	void plugin.saveSettings();
}

export function addExcludeFolderListItem(
	settings: SettingsTab,
	containerEl: HTMLElement,
	excludedFolder: ExcludedFolder,
): void {
	const { plugin } = settings;
	const setting = new Setting(containerEl);
	setting.setClass('fn-exclude-folder-list');
	setting.addSearch((cb) => {
		new FolderSuggest(
			cb.inputEl,
			plugin,
			false,
		);
		cb.containerEl.addClass('fn-exclude-folder-path');
		cb.setPlaceholder('Folder path');
		cb.setValue(excludedFolder.path || '');
		cb.onChange((value) => {
			if (value.startsWith('{regex}') || value.includes('*')) {
				void deleteExcludedFolder(plugin, excludedFolder);
				const pattern = new ExcludePattern(
					value,
					plugin.settings.excludeFolders.length,
					undefined,
					plugin,
				);
				addExcludedFolder(plugin, pattern);
				addExcludePatternListItem(settings, containerEl, pattern);
				setting.clear();
				setting.settingEl.remove();
			}
			if (!plugin.app.vault.getAbstractFileByPath(value)) return;
			excludedFolder.path = value;
			updateExcludedFolder(plugin, excludedFolder, excludedFolder);
		});
	});

	setting.addButton((cb) => {
		cb.setIcon('edit');
		cb.setTooltip('Edit folder note');
		cb.onClick(() => {
			new ExcludedFolderSettings(plugin.app, plugin, excludedFolder).open();
		});
	});

	if (Platform.isDesktop || Platform.isTablet) {
		setting.addButton((cb) => {
			cb.setIcon('up-chevron-glyph');
			cb.setTooltip('Move up');
			cb.onClick(() => {
				if (excludedFolder.position === 0) { return; }
				excludedFolder.position -= 1;
				updateExcludedFolder(plugin, excludedFolder, excludedFolder);
				const oldExcludedFolder = plugin.settings.excludeFolders.find(
					(folder) => folder.position === excludedFolder.position,
				);
				if (oldExcludedFolder) {
					oldExcludedFolder.position += 1;
					if (oldExcludedFolder.type === 'pattern') {
						updatePattern(plugin, oldExcludedFolder, oldExcludedFolder);
					} else {
						updateExcludedFolder(plugin, oldExcludedFolder, oldExcludedFolder);
					}
				}
				settings.refresh();
			});
		});

		setting.addButton((cb) => {
			cb.setIcon('down-chevron-glyph');
			cb.setTooltip('Move down');
			cb.onClick(() => {
				if (excludedFolder.position === plugin.settings.excludeFolders.length - 1) {
					return;
				}
				excludedFolder.position += 1;

				updateExcludedFolder(plugin, excludedFolder, excludedFolder);
				const oldExcludedFolder = plugin.settings.excludeFolders.find(
					(folder) => folder.position === excludedFolder.position,
				);
				if (oldExcludedFolder) {
					oldExcludedFolder.position -= 1;
					if (oldExcludedFolder.type === 'pattern') {
						updatePattern(plugin, oldExcludedFolder, oldExcludedFolder);
					} else {
						updateExcludedFolder(plugin, oldExcludedFolder, oldExcludedFolder);
					}
				}

				settings.refresh();
			});
		});
	}

	setting.addButton((cb) => {
		cb.setIcon('trash-2');
		cb.setTooltip('Delete excluded folder');
		cb.onClick(() => {
			void deleteExcludedFolder(plugin, excludedFolder);
			setting.clear();
			setting.settingEl.remove();
		});
	});
}
