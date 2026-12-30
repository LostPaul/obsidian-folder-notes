import type { PluginManifest } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import FolderNotesPlugin from '../../src/main';
import { TabManager } from '../../src/events/TabManager';
import { DEFAULT_SETTINGS, type FolderNotesSettings } from '../../src/settings/SettingsTab';

const manifest: PluginManifest = {
	id: 'folder-notes',
	name: 'Folder notes',
	version: '0.0.0',
	minAppVersion: '0.0.0',
	author: '',
	description: '',
};

/**
 * Creates the plugin on top of an in-memory vault, without running onload.
 * A path in `files` that ends with a slash is an empty folder.
 */
export function createPlugin(
	files: Record<string, string> = {},
	settings: Partial<FolderNotesSettings> = {},
): FolderNotesPlugin {
	const app = App.createConfigured__({ files }).asOriginalType__();
	// The in-memory FileManager does not implement the internal link update
	// method. Stand in for its callback when no FileManager rename is in flight.
	Object.defineProperty(app.fileManager, 'runAsyncLinkUpdate', {
		configurable: true,
		value: async (step: () => void | Promise<void>) => { await step(); },
	});
	const plugin = new FolderNotesPlugin(app, manifest);
	plugin.settings = { ...structuredClone(DEFAULT_SETTINGS), ...settings };
	plugin.activeFolderDom = null;
	plugin.tabManager = new TabManager(plugin);
	return plugin;
}

/** The paths of all files in the vault, sorted. */
export function getFilePaths(plugin: FolderNotesPlugin): string[] {
	return plugin.app.vault.getFiles().map((file) => file.path).sort();
}
