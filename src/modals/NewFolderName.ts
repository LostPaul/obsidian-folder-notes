import { Modal, type App, type TFolder } from 'obsidian';
import type FolderNotesPlugin from '../main';
export default class NewFolderNameModal extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	folder: TFolder;
	textarea!: HTMLTextAreaElement;
	constructor(app: App, plugin: FolderNotesPlugin, folder: TFolder) {
		super(app);
		this.plugin = plugin;
		this.app = app;
		this.folder = folder;
	}

	onOpen(): void {
		const { contentEl } = this;

		contentEl.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') {
				this.saveFolderName();
				this.close();
			}
		});

		this.modalEl.classList.add('mod-file-rename');
		this.titleEl.setText('Folder title');

		this.textarea = contentEl.createEl('textarea', {
			text: this.folder.name,
			attr: {
				placeholder: 'Enter the name of the folder',
				rows: '1',
				spellcheck: 'false',
				class: 'rename-textarea',
			},
		});

		this.textarea.addEventListener('focus', function () {
			this.select();
		});

		this.textarea.focus();

		const buttonContainer = this.modalEl.createDiv({ cls: 'modal-button-container' });
		const saveButton = buttonContainer.createEl('button', { text: 'Save', cls: 'mod-cta' });
		saveButton.addEventListener('click', () => {
			this.saveFolderName();
			this.close();
		});

		const cancelButton = buttonContainer.createEl('button', {
			text: 'Cancel',
			cls: 'mod-cancel',
		});
		cancelButton.addEventListener('click', () => {
			this.close();
		});
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
	}

	saveFolderName(): void {
		const newName = this.textarea.value.trim();
		if (newName === '') return;
		const folderBasePath = this.folder.path.slice(
			0,
			this.folder.path.lastIndexOf('/') + 1,
		);
		const newFolderPath = folderBasePath + newName;
		if (!this.app.vault.getAbstractFileByPath(newFolderPath)) {
			void this.plugin.app.fileManager.renameFile(this.folder, newFolderPath);
		}
	}
}
