import BackupWarningModal from './BackupWarning';
import { Setting } from 'obsidian';

export default class RenameFolderNotesModal extends BackupWarningModal {
	private oldName = this.plugin.settings.oldFolderNoteName ?? '';
	private newName = this.plugin.settings.folderNoteName;

	protected insertCustomHtml(): void {
		const { contentEl } = this;
		new Setting(contentEl)
			.setName('Old folder note name')
			.setDesc('Every folder note that matches this name will be renamed to the new folder note name.')
			.addText((text) => text
				.setPlaceholder('Enter the old folder note name')
				.setValue(this.oldName)
				.onChange((value) => {
					this.oldName = value;
				}),
			);

		new Setting(contentEl)
			.setName('New folder note name')
			.setDesc('Every folder note that matches the old folder note name will be renamed to this name.')
			.addText((text) => text
				.setPlaceholder('Enter the new folder note name')
				.setValue(this.newName)
				.onChange((value) => {
					this.newName = value;
				}),
			);
	}

	protected confirm(): void {
		const { settings, settingsTab } = this.plugin;
		// An empty field keeps the name from the settings.
		if (this.oldName.trim() !== '') settings.oldFolderNoteName = this.oldName;
		if (this.newName.trim() !== '') settings.folderNoteName = this.newName;
		super.confirm();
		settingsTab.refresh();
	}
}
