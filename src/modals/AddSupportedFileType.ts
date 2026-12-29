import { Modal, Setting, Notice, type App, type TextComponent } from 'obsidian';
import type { SettingsTab } from '../settings/SettingsTab';
import type FolderNotesPlugin from '../main';
import type { ListComponent } from '../functions/ListComponent';

export default class AddSupportedFileModal extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	list: ListComponent;
	settingsTab: SettingsTab;
	private nameInput!: TextComponent;
	constructor(app: App, plugin: FolderNotesPlugin, settingsTab: SettingsTab, list: ListComponent) {
		super(app);
		this.plugin = plugin;
		this.app = app;
		this.list = list;
		this.settingsTab = settingsTab;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl('h2', { text: 'Extension name' });
		new Setting(contentEl)
			.setName('Enter the name of the extension (only the short form, e.g. "md")')
			.addText((text) => {
				this.nameInput = text;
				text.inputEl.addEventListener('keydown', (e) => {
					if (e.key !== 'Enter') return;
					e.preventDefault();
					this.addFileType();
				});
			});

		const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });
		buttonContainer.createEl('button', { text: 'Add', cls: 'mod-cta' })
			.addEventListener('click', () => this.addFileType());
		buttonContainer.createEl('button', { text: 'Cancel', cls: 'mod-cancel' })
			.addEventListener('click', () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
		// Also resets the dropdown that opened the dialog.
		this.settingsTab.refresh();
	}

	private addFileType(): void {
		let extension = this.nameInput.getValue().trim().replace(/^\.+/, '').toLowerCase();
		if (extension === 'markdown') {
			extension = 'md';
		}

		if (this.plugin.settings.supportedFileTypes.includes(extension)) {
			new Notice('This extension is already supported');
			return;
		}

		if (extension !== '') {
			void this.list.addValue(extension);
			void this.plugin.saveSettings();
		}
		this.close();
	}
}
