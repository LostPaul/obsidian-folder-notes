import { Modal, Setting, TFolder, Notice, normalizePath, type App, type ButtonComponent } from 'obsidian';
import type FolderNotesPlugin from '../../main';
import { createFolderNote, getFolderNote } from '../../functions/folderNoteFunctions';
import { getTemplatePlugins } from '../../template';
import { getExcludedFolder } from '../../ExcludeFolders/functions/folderFunctions';
export default class ConfirmationModal extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	folder!: TFolder;
	extension: string;
	private createButton: HTMLButtonElement | null = null;
	constructor(app: App, plugin: FolderNotesPlugin) {
		super(app);
		this.plugin = plugin;
		this.app = app;
		this.extension = plugin.settings.folderNoteType;
	}

	open(): void {
		super.open();
		// Obsidian focuses the first field after onOpen().
		this.createButton?.focus();
	}

	onOpen(): void {
		this.modalEl.addClass('fn-confirmation-modal');
		const { contentEl } = this;
		contentEl.createEl('h2', { text: 'Create folder note for every folder' });
		const setting = new Setting(contentEl);
		setting.infoEl.createEl('p', { text: 'Make sure to backup your vault before using this feature.' }).addClass('fn-warning-text');
		setting.infoEl.createEl('p', { text: 'This feature will create a folder note for every folder in your vault.' });
		setting.infoEl.createEl('p', { text: 'Every folder that already has a folder note will be ignored.' });
		setting.infoEl.createEl('p', { text: 'Every excluded folder will be ignored.' });
		if (
			!this.plugin.settings.templatePath ||
			this.plugin.settings.templatePath?.trim() === ''
		) {
			new Setting(contentEl)
				.setName('Folder note file extension')
				.setDesc('Choose the file extension for the folder notes.')
				.addDropdown((cb) => {
					this.plugin.settings.supportedFileTypes.forEach((extension) => {
						cb.addOption('.' + extension, extension);
					});
					cb.setValue(this.extension);
					cb.onChange(async (value) => {
						this.extension = value;
					});
				},
				);
		}
		new Setting(contentEl)
			.addButton((cb: ButtonComponent) => {
				cb.setButtonText('Create');
				cb.setCta();
				this.createButton = cb.buttonEl;
				cb.onClick(async () => {
					if (
						this.plugin.settings.templatePath &&
						this.plugin.settings.templatePath.trim() !== ''
					) {
						this.extension = '.' + this.plugin.settings.templatePath.split('.').pop();
					}
					if (this.extension === '.ask') {
						return new Notice('Please choose a file extension');
					}
					this.close();
					await this.createFolderNotes();
				});
			})
			.addButton((cb: ButtonComponent) => {
				cb.setButtonText('Cancel');
				cb.onClick(async () => {
					this.close();
				});
			});
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
	}

	private async createFolderNotes(): Promise<void> {
		const templatesFolderPath = this.getTemplatesFolderPath();
		const failedPaths: string[] = [];
		for (const folder of this.app.vault.getAllLoadedFiles()) {
			if (!(folder instanceof TFolder) || folder.isRoot()) continue;
			if (getExcludedFolder(this.plugin, folder.path, true)) continue;
			if (`${folder.path}/`.startsWith(`${templatesFolderPath}/`)) continue;
			if (getFolderNote(this.plugin, folder.path)) continue;
			try {
				await createFolderNote(this.plugin, folder.path, false, this.extension);
			} catch (e) {
				console.error(`Could not create a folder note for ${folder.path}:`, e);
				failedPaths.push(folder.path);
			}
		}

		if (failedPaths.length > 0) {
			const MAX_SHOWN = 10;
			const hidden = failedPaths.length - MAX_SHOWN;
			const lines = failedPaths.slice(0, MAX_SHOWN);
			if (hidden > 0) lines.push(`and ${hidden} more (see the developer console)`);
			// Stays until it is clicked.
			new Notice(`Could not create a folder note for:\n${lines.join('\n')}`, 0);
		}
	}

	private getTemplatesFolderPath(): string {
		const { templateFolder, templaterPlugin } = getTemplatePlugins(this.plugin.app);
		const path = templaterPlugin
			? (templaterPlugin as unknown as {
				plugin?: { settings?: { templates_folder?: string } }
			}).plugin?.settings?.templates_folder
			: templateFolder;
		// Without a templates folder this is "/", which no folder but the root has.
		return normalizePath(path ?? '');
	}
}
