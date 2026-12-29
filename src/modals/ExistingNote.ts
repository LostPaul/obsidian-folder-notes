import {
	Modal,
	Setting,
	Platform,
	type App,
	type TFile,
	type TFolder,
} from 'obsidian';
import type FolderNotesPlugin from '../main';
import { turnIntoFolderNote } from '../functions/folderNoteFunctions';
export default class ExistingFolderNoteModal extends Modal {
	plugin: FolderNotesPlugin;
	app: App;
	file: TFile;
	folder: TFolder;
	folderNote: TFile;
	private dontAskAgain = false;
	private renameButton: HTMLButtonElement | null = null;
	constructor(
		app: App,
		plugin: FolderNotesPlugin,
		file: TFile,
		folder: TFolder,
		folderNote: TFile,
	) {
		super(app);
		this.plugin = plugin;
		this.app = app;
		this.file = file;
		this.folder = folder;
		this.folderNote = folderNote;
	}
	open(): void {
		super.open();
		// Obsidian focuses the first field after onOpen().
		this.renameButton?.focus();
	}
	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl('h2', { text: 'A folder note for this folder already exists' });
		const setting = new Setting(contentEl);
		setting.infoEl.createEl('p', { text: 'Are you sure you want to turn the note into a folder note and rename the existing folder note?' });

		setting.infoEl.parentElement?.classList.add('fn-delete-confirmation-modal');

		// Create a container for the buttons and the checkbox
		const buttonContainer = setting.infoEl.createDiv({ cls: 'fn-delete-confirmation-modal-buttons' });
		if (Platform.isMobileApp) {
			const confirmButton = buttonContainer.createEl('button', {
				text: 'Rename and don\'t ask again',
			});
			confirmButton.classList.add('mod-warning', 'fn-confirmation-modal-button');
			confirmButton.addEventListener('click', () => {
				this.dontAskAgain = true;
				this.confirm();
			});
		} else {
			const checkbox = buttonContainer.createEl('input', { type: 'checkbox' });
			checkbox.addEventListener('change', (e) => {
				this.dontAskAgain = (e.target as HTMLInputElement).checked;
			});
			const checkBoxText = buttonContainer.createSpan({ text: 'Don\'t ask again' });
			checkBoxText.addEventListener('click', () => {
				checkbox.click();
			});
		}
		this.renameButton = buttonContainer.createEl('button', { text: 'Rename' });
		this.renameButton.classList.add('mod-warning', 'fn-confirmation-modal-button');
		this.renameButton.addEventListener('click', () => this.confirm());
		const cancelButton = buttonContainer.createEl('button', { text: 'Cancel' });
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
			this.plugin.settings.showRenameConfirmation = false;
			void this.plugin.saveSettings();
		}
		this.close();
		void turnIntoFolderNote(this.plugin, this.file, this.folder, this.folderNote, true);
	}
}
