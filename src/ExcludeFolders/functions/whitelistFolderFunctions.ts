import type FolderNotesPlugin from '../../main';
import { getFolderNameFromPathString } from '../../functions/utils';
import type { WhitelistedFolder } from '../WhitelistFolder';
import { WhitelistedPattern } from '../WhitelistPattern';
import { Setting, ButtonComponent } from 'obsidian';
import { FolderSuggest } from '../../suggesters/FolderSuggester';
import type WhitelistedFoldersSettings from '../modals/WhitelistedFoldersSettings';
import WhitelistFolderSettings from '../modals/WhitelistFolderSettings';
import {
	getWhitelistedFoldersByPattern,
	addWhitelistedPatternListItem,
} from './whitelistPatternFunctions';
import { coversPath, moveRule, sortByPosition } from './ruleFunctions';

export function getWhitelistedFolder(
	plugin: FolderNotesPlugin,
	path: string,
): WhitelistedFolder | WhitelistedPattern | undefined {
	let whitelistedFolder: Partial<WhitelistedFolder> | undefined = {};
	const folderName = getFolderNameFromPathString(path);
	const matchedPatterns = getWhitelistedFoldersByPattern(plugin, folderName);
	const whitelistedFolders = getWhitelistedFoldersByPath(plugin, path);
	const combinedWhitelistedFolders = [
		...sortByPosition(matchedPatterns),
		...sortByPosition(whitelistedFolders),
	];
	const propertiesToCopy: (keyof WhitelistedFolder)[] = [
		'enableAutoCreate',
		'enableFolderNote',
		'enableSync',
		'showInFolderOverview',
		'hideInFileExplorer',
		'disableCollapsing',
	];

	if (combinedWhitelistedFolders.length > 0) {
		for (const matchedFolder of combinedWhitelistedFolders) {
			propertiesToCopy.forEach((property) => {
				const value = (matchedFolder as Partial<WhitelistedFolder>)[property];
				if (value === true) {
					(whitelistedFolder as Partial<WhitelistedFolder>)[property] = true as never;
				} else if (!value) {
					(whitelistedFolder as Partial<WhitelistedFolder>)[property] = false as never;
				}
			});
		}
	}

	if (
		whitelistedFolder
		&& Object.keys(whitelistedFolder).length === 0
	) {
		whitelistedFolder = undefined;
	}

	return whitelistedFolder as WhitelistedFolder | WhitelistedPattern | undefined;
}

export function getWhitelistedFoldersByPath(
	plugin: FolderNotesPlugin,
	path: string,
): Array<WhitelistedFolder | WhitelistedPattern> {
	return plugin.settings.whitelistFolders.filter(
		(whitelistedFolder) => coversPath(whitelistedFolder, path),
	);
}

export function addWhitelistedFolder(
	plugin: FolderNotesPlugin,
	whitelistedFolder: WhitelistedFolder | WhitelistedPattern,
): void {
	plugin.settings.whitelistFolders.push(whitelistedFolder);
	void plugin.saveSettings(true);
}

export async function deleteWhitelistedFolder(
	plugin: FolderNotesPlugin,
	whitelistedFolder: WhitelistedFolder | WhitelistedPattern,
): Promise<void> {
	plugin.settings.whitelistFolders = plugin.settings.whitelistFolders.filter(
		(folder) => folder.id !== whitelistedFolder.id || folder.type === 'pattern',
	);
	await plugin.saveSettings(true);
	resyncArray(plugin);
}

export function updateWhitelistedFolder(
	plugin: FolderNotesPlugin,
	whitelistedFolder: WhitelistedFolder,
	newWhitelistFolder: WhitelistedFolder,
): void {
	plugin.settings.whitelistFolders = plugin.settings.whitelistFolders.filter(
		(folder) => folder.id !== whitelistedFolder.id,
	);
	addWhitelistedFolder(plugin, newWhitelistFolder);
}

export function resyncArray(plugin: FolderNotesPlugin): void {
	plugin.settings.whitelistFolders = plugin.settings.whitelistFolders.sort(
		(a, b) => a.position - b.position,
	);
	plugin.settings.whitelistFolders.forEach((folder, index) => {
		folder.position = index;
	});
	void plugin.saveSettings();
}

export function addWhitelistFolderListItem(
	dialog: WhitelistedFoldersSettings,
	containerEl: HTMLElement,
	whitelistedFolder: WhitelistedFolder,
): void {
	const { plugin } = dialog;
	const setting = new Setting(containerEl);
	setting.setClass('fn-exclude-folder-list');

	const inputContainer = setting.settingEl.createDiv({
		cls: 'fn-whitelist-folder-input-container',
	});
	const SearchComponent = new Setting(inputContainer);
	SearchComponent.addSearch((cb) => {
		new FolderSuggest(
			cb.inputEl,
			plugin,
			true,
		);
		cb.containerEl.addClass('fn-exclude-folder-path');
		cb.setPlaceholder('Folder path');
		cb.setValue(whitelistedFolder.path);
		cb.onChange((value) => {
			if (value.startsWith('{regex}') || value.includes('*')) {
				void deleteWhitelistedFolder(plugin, whitelistedFolder);
				const pattern = new WhitelistedPattern(
					value,
					plugin.settings.whitelistFolders.length,
					undefined,
					plugin,
				);
				addWhitelistedFolder(plugin, pattern);
				addWhitelistedPatternListItem(dialog, containerEl, pattern);
				setting.clear();
				setting.settingEl.remove();
			}
			if (!plugin.app.vault.getAbstractFileByPath(value)) return;
			whitelistedFolder.path = value;
			updateWhitelistedFolder(plugin, whitelistedFolder, whitelistedFolder);
		});
	});
	const buttonContainer = setting.settingEl.createDiv({ cls: 'fn-whitelist-folder-buttons' });

	new ButtonComponent(buttonContainer)
		.setIcon('edit')
		.setTooltip('Edit folder note')
		.onClick(() => {
			new WhitelistFolderSettings(plugin.app, plugin, whitelistedFolder).open();
		});

	new ButtonComponent(buttonContainer)
		.setIcon('up-chevron-glyph')
		.setTooltip('Move up')
		.onClick(() => {
			moveRule(plugin.settings.whitelistFolders, whitelistedFolder, -1);
			void plugin.saveSettings(true);
			dialog.display();
		});

	new ButtonComponent(buttonContainer)
		.setIcon('down-chevron-glyph')
		.setTooltip('Move down')
		.onClick(() => {
			moveRule(plugin.settings.whitelistFolders, whitelistedFolder, 1);
			void plugin.saveSettings(true);
			dialog.display();
		});

	new ButtonComponent(buttonContainer)
		.setIcon('trash-2')
		.setTooltip('Delete excluded folder')
		.onClick(() => {
			void deleteWhitelistedFolder(plugin, whitelistedFolder);
			setting.clear();
			setting.settingEl.remove();
		});
}
