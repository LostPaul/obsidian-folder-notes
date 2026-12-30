import { Modal, ButtonComponent } from 'obsidian';
import type FolderNotesPlugin from '../../main';

export default class BackupWarningModal extends Modal {
	plugin: FolderNotesPlugin;
	title: string;
	desc: string;
	callback: (oldMethod: string) => Promise<void>;
	args: [string];

	constructor(
		plugin: FolderNotesPlugin,
		title: string,
		description: string,
		callback: (oldMethod: string) => Promise<void>,
		args: [string],
	) {
		super(plugin.app);
		this.plugin = plugin;
		this.title = title;
		this.callback = callback;
		this.args = args;
		this.desc = description;
	}

	onOpen(): void {
		this.modalEl.addClass('fn-backup-warning-modal');
		const { contentEl } = this;

		contentEl.createEl('h2', { text: this.title });

		contentEl.createEl('p', { text: this.desc });

		this.insertCustomHtml();

		contentEl.createEl('p', { text: 'Make sure to backup your vault before using this feature.' }).addClass('fn-warning-text');

		const buttonContainer = contentEl.createDiv({ cls: 'fn-modal-button-container' });
		const confirmButton = new ButtonComponent(buttonContainer);
		confirmButton.setButtonText('Confirm')
			.setCta()
			.onClick(() => {
				this.confirm();
				this.close();
			});

		const cancelButton = new ButtonComponent(buttonContainer);
		cancelButton.setButtonText('Cancel')
			.onClick(() => {
				this.close();
			});
	}

	protected insertCustomHtml(): void {
		// This dialog has no fields. Others can add some.
	}

	protected confirm(): void {
		void this.callback(...this.args);
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
	}
}
