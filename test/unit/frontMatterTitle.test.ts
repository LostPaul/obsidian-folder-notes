import { describe, expect, it, vi } from 'vitest';
import type { ApiInterface, DeferInterface } from 'front-matter-plugin-api-provider';
import { TFolder } from 'obsidian';
import { FrontMatterTitlePluginHandler } from '../../src/events/FrontMatterTitle';
import type FolderNotesPlugin from '../../src/main';
import { DEFAULT_SETTINGS } from '../../src/settings/SettingsTab';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';

/** Makes the Front Matter Title plugin available, with a title for each of the given files. */
function enableFrontMatterTitle(plugin: FolderNotesPlugin, titles: Record<string, string>): void {
	const api: Pick<ApiInterface, 'getEventDispatcher' | 'getResolverFactory'> = {
		getEventDispatcher: () => ({
			addListener: (listener) => listener as never,
			dispatch: (_name, event) => event,
			removeListener: () => undefined,
		}),
		getResolverFactory: () => ({
			createResolver: () => ({ resolve: (path) => titles[path] ?? null }),
		}),
	};
	const defer: Pick<DeferInterface, 'getApi' | 'isFeaturesReady' | 'isPluginReady'> = {
		getApi: () => api as ApiInterface,
		isFeaturesReady: () => true,
		isPluginReady: () => true,
	};
	const titlePlugin = { getDefer: (): typeof defer => defer };
	Object.assign(plugin.app, { plugins: { getPlugin: (): typeof titlePlugin => titlePlugin } });
}

/** Shows the folders in a file explorer, and returns a function that reads their titles. */
function showFolderTitles(plugin: FolderNotesPlugin): () => Record<string, string | null> {
	createFileExplorer(plugin);
	document.body.firstElementChild!.classList.add('nav-files-container');
	const titleEls: Record<string, HTMLElement> = {};
	for (const folder of plugin.app.vault.getAllLoadedFiles()) {
		if (!(folder instanceof TFolder) || folder.isRoot()) continue;
		const selfEl = document.querySelector(`[data-path="${folder.path}"]`)!;
		selfEl.classList.add('nav-folder-title');
		const titleEl = selfEl.appendChild(document.createElement('div'));
		titleEl.classList.add('nav-folder-title-content');
		titleEl.textContent = folder.name;
		titleEls[folder.path] = titleEl;
	}
	return () => Object.fromEntries(
		Object.entries(titleEls).map(([path, titleEl]) => [path, titleEl.textContent]),
	);
}

describe('Front Matter Title integration', () => {
	it('shows the titles at startup in Obsidian 1.4.10, which has no Vault.getAllFolders()', async () => {
		const plugin = createPlugin(
			{ 'Garden/Garden.md': '', 'Garden/Plants/Plants.md': '', 'Tools/Rake.md': '' },
			{ frontMatterTitle: { ...DEFAULT_SETTINGS.frontMatterTitle, enabled: true, explorer: true } },
		);
		Object.assign(plugin.app.vault, { getAllFolders: undefined });
		enableFrontMatterTitle(plugin, {
			'Garden/Garden.md': 'My garden',
			'Garden/Plants/Plants.md': 'My plants',
			'Tools/Rake.md': 'My rake',
		});
		const getFolderTitles = showFolderTitles(plugin);

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);

		await vi.waitFor(() => {
			expect(getFolderTitles()).toEqual({
				'Garden': 'My garden',
				'Garden/Plants': 'My plants',
				'Tools': 'Tools',
			});
		});
	});
});
