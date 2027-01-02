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

	it('is the name of the file again after the setting is turned off', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, Object.keys(files));
		plugin.tabManager.updateTabs();

		plugin.settings.tabManagerEnabled = false;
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

describe('the tab title of a note that is not a folder note', () => {
	it('stays in a tab whose file is gone', async () => {
		const plugin = createPlugin(files, { folderNoteName: 'index' });
		const getTitles = await openTabs(plugin, ['Garden/Plants.md', 'Garden/index.md']);
		const [goneLeaf] = plugin.app.workspace.getLeavesOfType('markdown');
		Object.assign(goneLeaf.view, { file: null });

		plugin.tabManager.updateTab('Garden');
		expect(getTitles()).toEqual(['Plants', 'Garden']);
		plugin.tabManager.resetTabs();
		expect(getTitles()).toEqual(['Plants', 'index']);
		plugin.tabManager.updateTabs();
		expect(getTitles()).toEqual(['Plants', 'Garden']);
	});

	it('stays if its name only looks like the name of a folder note', async () => {
		const paths = ['Garden/Note Garden.md', 'Garden/Note Rose.md'];
		const plugin = createPlugin(
			Object.fromEntries(paths.map((path) => [path, ''])),
			{ folderNoteName: 'Note {{folder_name}}' },
		);
		const getTitles = await openTabs(plugin, paths);

		plugin.tabManager.updateTabs();

		expect(getTitles()).toEqual(['Garden', 'Note Rose']);
	});

	it('stays if a file of another type is the folder note', async () => {
		const plugin = createPlugin(
			{ 'Garden/index.canvas': '{}', 'Garden/index.md': '' },
			{ folderNoteName: 'index', folderNoteType: '.canvas' },
		);
		const getTitles = await openTabs(plugin, ['Garden/index.md']);

		plugin.tabManager.updateTabs();

		expect(getTitles()).toEqual(['index']);
	});
});
