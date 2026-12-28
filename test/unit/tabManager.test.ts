import { describe, expect, it } from 'vitest';
import type { TFile } from 'obsidian';
import type FolderNotesPlugin from '../../src/main';
import { createPlugin } from './createPlugin';

/** Opens each file in a tab of its own, and returns a function that reads the titles of the tabs. */
async function openTabs(plugin: FolderNotesPlugin, paths: string[]): Promise<() => string[]> {
	const { vault, workspace } = plugin.app;
	const titleEls: HTMLElement[] = [];
	for (const path of paths) {
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(vault.getFileByPath(path)!);
		leaf.tabHeaderInnerTitleEl.setText((leaf.view as unknown as { file: TFile }).file.basename);
		titleEls.push(leaf.tabHeaderInnerTitleEl);
	}
	// An empty tab, which has no file.
	workspace.getLeaf('tab').tabHeaderInnerTitleEl.setText('New tab');
	return () => titleEls.map((el) => el.textContent);
}

const files = { 'Garden/index.md': '', 'Garden/Plants.md': '', 'Yard/index.md': '' };

describe('the tab title of a folder note with a fixed name', () => {
	it('is the name of the folder', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, Object.keys(files));

		plugin.tabManager.updateTabs();

		expect(getTitles()).toEqual(['Garden', 'Plants', 'Yard']);
	});

	it('is the name of the file again after a reset', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, Object.keys(files));
		plugin.tabManager.updateTabs();

		plugin.tabManager.resetTabs();

		expect(getTitles()).toEqual(['index', 'Plants', 'index']);
	});

	it('follows a renamed folder, and only that one', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, Object.keys(files));

		plugin.tabManager.updateTab('Garden');

		expect(getTitles()).toEqual(['Garden', 'Plants', 'index']);
	});

	it('stays if the folder does not exist or has no folder note', async () => {
		const plugin = createPlugin({ ...files, 'Tools/Rake.md': '' }, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, ['Garden/index.md', 'Tools/Rake.md']);

		plugin.tabManager.updateTab('Shed');
		plugin.tabManager.updateTab('Tools');

		expect(getTitles()).toEqual(['index', 'Rake']);
	});

	it('stays if the setting is off', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index', tabManagerEnabled: false });
		const getTitles = await openTabs(plugin, Object.keys(files));

		plugin.tabManager.updateTabs();
		plugin.tabManager.updateTab('Garden');

		expect(getTitles()).toEqual(['index', 'Plants', 'index']);
	});
});
