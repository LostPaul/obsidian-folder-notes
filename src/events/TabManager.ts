import type FolderNotesPlugin from '../main';
import { EditableFileView, TFolder, type App } from 'obsidian';
import { getFolderNote, getFolderNoteFolder } from '../functions/folderNoteFunctions';
export class TabManager {
	plugin: FolderNotesPlugin;
	app: App;
	constructor(plugin: FolderNotesPlugin) {
		this.plugin = plugin;
		this.app = plugin.app;
	}

	/** Shows the file names again. Not limited to `isEnabled()`: it runs when the setting was just turned off. */
	resetTabs(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof EditableFileView)) return;
			const file = leaf.view?.file;
			if (!file) return;
			leaf.tabHeaderInnerTitleEl.setText(file.basename);
		});
	}

	updateTabs(): void {
		if (!this.isEnabled()) return;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof EditableFileView)) return;
			const file = leaf.view?.file;
			if (!file) return;
			const folder = getFolderNoteFolder(this.plugin, file.path);
			if (!folder || getFolderNote(this.plugin, folder.path)?.path !== file.path) return;
			leaf.tabHeaderInnerTitleEl.setText(folder.name);
		});
	}

	updateTab(folderPath: string): void {
		if (!this.isEnabled()) return;

		const folder = this.app.vault.getAbstractFileByPath(folderPath);
		if (!(folder instanceof TFolder)) return;

		const folderNote = getFolderNote(this.plugin, folder.path);
		if (!folderNote) return;

		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof EditableFileView)) return;
			const file = leaf.view?.file;
			if (!file) return;
			if (file.path === folderNote.path) {
				leaf.tabHeaderInnerTitleEl.setText(folder.name);
			}
		});
	}

	isEnabled(): boolean {
		if (this.plugin.settings.folderNoteName === '{{folder_name}}') return false;
		return this.plugin.settings.tabManagerEnabled;
	}
}
