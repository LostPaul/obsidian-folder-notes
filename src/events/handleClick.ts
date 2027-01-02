import { Keymap, Platform, TFolder, type TFile } from 'obsidian';
import type FolderNotesPlugin from '../main';
import { openFolderNote, createFolderNote, getFolderNote } from '../functions/folderNoteFunctions';
import { getExcludedFolder } from '../ExcludeFolders/functions/folderFunctions';
import {
	addCSSClassToFileExplorerEl,
	removeCSSClassFromFileExplorerEL,
} from '../functions/styleFunctions';


/**
 * Handles a click on a folder in the path above a note, before Obsidian does.
 *
 * The event is only stopped if the plugin handles the click, so it has to be decided synchronously. Otherwise
 * Obsidian gets the original click and reveals the folder.
 */
export function handleViewHeaderClick(
	event: MouseEvent,
	plugin: FolderNotesPlugin,
	folderPath: string,
): void {
	if (!plugin.settings.openFolderNoteOnClickInPath) return;
	// The path is put together from the texts on the screen, which a theme or another plugin can change.
	if (!(plugin.app.vault.getAbstractFileByPath(folderPath) instanceof TFolder)) return;

	const excludedFolder = getExcludedFolder(plugin, folderPath, true);
	if (excludedFolder?.disableFolderNote) return;

	const folderNote = getFolderNote(plugin, folderPath);
	if (folderNote) {
		// With collapsing on, Obsidian reveals the folder too.
		if (!(excludedFolder ?? plugin.settings).enableCollapsing) stopEvent(event);
		void openFolderNote(plugin, folderNote, event).then(() => handleFolderNoteReveal(plugin, folderNote));
	} else if (shouldCreateFolderNote(event, plugin)) {
		stopEvent(event);
		void handleFolderNoteCreation(plugin, folderPath);
	}
}

function stopEvent(event: MouseEvent): void {
	event.preventDefault();
	event.stopImmediatePropagation();
}

function shouldCreateFolderNote(event: MouseEvent, plugin: FolderNotesPlugin): boolean {
	const usedCtrl = Platform.isMacOS ? event.metaKey : event.ctrlKey;
	return (plugin.settings.altKey && event.altKey)
		|| (plugin.settings.ctrlKey && usedCtrl && Keymap.isModEvent(event) === 'tab');
}

function handleFolderNoteReveal(plugin: FolderNotesPlugin, folderNote: TFile): void {
	const fileExplorerPlugin = plugin.app.internalPlugins.getEnabledPluginById('file-explorer');
	if (fileExplorerPlugin && Platform.isMobile && plugin.settings.openSidebar.mobile) {
		const OPEN_SIDEBAR_DELAY = 200;
		window.setTimeout(() => { fileExplorerPlugin.revealInFolder(folderNote); }, OPEN_SIDEBAR_DELAY);
	} else if (fileExplorerPlugin && Platform.isDesktop && plugin.settings.openSidebar.desktop) {
		fileExplorerPlugin.revealInFolder(folderNote);
	}
}

async function handleFolderNoteCreation(plugin: FolderNotesPlugin, folderPath: string): Promise<void> {
	await createFolderNote(plugin, folderPath, true, undefined, true);
	void addCSSClassToFileExplorerEl(folderPath, 'has-folder-note', false, plugin);
	removeCSSClassFromFileExplorerEL(folderPath, 'has-not-folder-note', false, plugin);
}
