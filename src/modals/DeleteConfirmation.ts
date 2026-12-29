import { Modal, Platform, type App, type TFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import { deleteFolderNote } from '../functions/folderNoteFunctions';
export default class DeleteConfirmationModal extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	file: TFile;
	private dontAskAgain = false;
	private deleteButton: HTMLButtonElement | null = null;
	constructor(app: App, plugin: FolderNotesPlugin, file: TFile) {
		super(app);
		this.plugin = plugin;
		this.app = app;
		this.file = file;
	}
	open(): void {
		super.open();
		// Obsidian focuses the first field after onOpen().
		this.deleteButton?.focus();
	}
	onOpen(): void {
		const { contentEl, plugin } = this;
		const modalTitle = contentEl.createDiv({ cls: 'fn-modal-title' });
		const modalContent = contentEl.createDiv({ cls: 'fn-modal-content' });
		modalTitle.createEl('h2', { text: 'Delete folder note' });
		modalContent.createEl('p', { text: `Are you sure you want to delete the folder note '${this.file.name}' ?` });
		switch (plugin.app.vault.getConfig('trashOption')) {
			case 'system':
				modalContent.createEl('p', { text: 'It will be moved to your system trash.' });
				break;
			case 'local':
				modalContent.createEl('p', { text: 'It will be moved to your Obsidian trash, which is located in the ".trash" hidden folder in your vault.' });
				break;
			case 'none':
				modalContent.createEl('p', {
					text: 'It will be permanently deleted.',
					cls: 'fn-warning-text',
				});
				break;
		}

		const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

		if (!Platform.isMobile) {
			const checkbox = buttonContainer.createEl('label', { cls: 'mod-checkbox' });
			checkbox.tabIndex = -1;
			const input = checkbox.createEl('input', { type: 'checkbox' });
			checkbox.appendText('Don\'t ask again');
			input.addEventListener('change', (e) => {
				this.dontAskAgain = (e.target as HTMLInputElement).checked;
			});
		} else {
			const confirmButton = buttonContainer.createEl('button', {
				text: 'Delete and don\'t ask again',
				cls: 'mod-destructive',
			});
			confirmButton.addEventListener('click', () => {
				this.dontAskAgain = true;
				this.confirm();
			});
		}

		this.deleteButton = buttonContainer.createEl('button', {
			text: 'Delete',
			cls: 'mod-warning',
		});
		this.deleteButton.addEventListener('click', () => this.confirm());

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
	private confirm(): void {
		if (this.dontAskAgain) {
			this.plugin.settings.showDeleteConfirmation = false;
			void this.plugin.saveSettings();
		}
		this.close();
		void deleteFolderNote(this.plugin, this.file, false);
	}
}
