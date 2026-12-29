import { Modal, Setting, type App } from 'obsidian';
import type { SettingsTab } from '../../settings/SettingsTab';
import type FolderNotesPlugin from '../../main';
import { WhitelistedFolder } from '../WhitelistFolder';
import {
	addWhitelistFolderListItem,
	addWhitelistedFolder,
} from '../functions/whitelistFolderFunctions';
import { addWhitelistedPatternListItem } from '../functions/whitelistPatternFunctions';
import { RULE_ORDER_HELP } from '../functions/ruleFunctions';

export default class WhitelistedFoldersSettings extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	constructor(settingsTab: SettingsTab) {
		super(settingsTab.app);
		this.plugin = settingsTab.plugin;
		this.app = settingsTab.app;
	}

	onOpen(): void {
		this.display();
	}

	display(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h2', { text: 'Manage whitelisted folders' });

		new Setting(contentEl)
			.setName('Add whitelisted folder')
			.setDesc(RULE_ORDER_HELP)
			.setClass('add-exclude-folder-item')
			.addButton((cb) => {
				cb.setIcon('plus');
				cb.setClass('add-exclude-folder');
				cb.setTooltip('Add whitelisted folder');
				cb.onClick(() => {
					const whitelistedFolder = new WhitelistedFolder(
						'', this.plugin.settings.whitelistFolders.length,
						undefined, this.plugin,
					);
					addWhitelistFolderListItem(this, contentEl, whitelistedFolder);
					addWhitelistedFolder(this.plugin, whitelistedFolder);
				});
			});

		this.plugin.settings.whitelistFolders
			.sort((a, b) => a.position - b.position)
			.forEach((whitelistedFolder) => {
				if (whitelistedFolder.type === 'pattern') {
					addWhitelistedPatternListItem(this, contentEl, whitelistedFolder);
				} else {
					addWhitelistFolderListItem(this, contentEl, whitelistedFolder);
				}
			});
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
	}
}
