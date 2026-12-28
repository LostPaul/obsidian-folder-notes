import { describe, expect, it, vi } from 'vitest';
import type { TAbstractFile } from 'obsidian';
import type FolderNotesPlugin from '../../src/main';
import {
	getFileExplorer, getFileExplorerActiveFolder, isFileInAttachmentFolder,
} from '../../src/functions/utils';
import { createPlugin } from './createPlugin';

/** Imitates a leaf of the workspace that shows a view of the given type. */
function createLeaf(type: string, content?: { type: string }): unknown {
	const containerEl = createDiv();
	containerEl.createDiv();
	if (content) containerEl.createDiv({ attr: { 'data-type': content.type } });
	return { containerEl, tabHeaderEl: createDiv({ attr: { 'data-type': type } }) };
}

function setLeaves(plugin: FolderNotesPlugin, fileExplorers: unknown[], all = fileExplorers): void {
	vi.spyOn(plugin.app.workspace, 'getLeavesOfType')
		.mockImplementation((type) => type === 'file-explorer' ? fileExplorers as never[] : []);
	vi.spyOn(plugin.app.workspace, 'iterateAllLeaves')
		.mockImplementation((callback) => all.forEach((leaf) => callback(leaf as never)));
}

describe('getFileExplorer', () => {
	it('finds the file explorer of Obsidian', () => {
		const plugin = createPlugin();
		const leaf = createLeaf('file-explorer');
		// Another explorer must not win unless make.md has replaced the first one.
		setLeaves(plugin, [leaf], [leaf, createLeaf('file-explorer')]);

		expect(getFileExplorer(plugin)).toBe(leaf);
	});

	it('finds none if the user closed it', () => {
		const plugin = createPlugin();
		setLeaves(plugin, [], [createLeaf('markdown')]);

		expect(getFileExplorer(plugin)).toBeUndefined();
	});

	it('looks for the original one if make.md took its place', () => {
		const plugin = createPlugin();
		const original = createLeaf('file-explorer');
		const makeMd = createLeaf('mk-path-view', { type: 'mk-path-view' });
		setLeaves(plugin, [makeMd], [makeMd, original, createLeaf('markdown')]);

		expect(getFileExplorer(plugin)).toBe(original);
	});

	it('finds none if make.md is the only one', () => {
		const plugin = createPlugin();
		setLeaves(plugin, [createLeaf('mk-path-view', { type: 'mk-path-view' })]);

		expect(getFileExplorer(plugin)).toBeUndefined();
	});
});

describe('getFileExplorerActiveFolder', () => {
	interface Items { focused?: string, active?: string }

	function getActiveFolder({ focused, active }: Items, viewType = 'file-explorer'): string | undefined {
		const plugin = createPlugin({ 'Garden/Plants.md': '', 'Yard/Tools.md': '' });
		const getItem = (path?: string): { file: TAbstractFile } | null => path
			? { file: plugin.app.vault.getAbstractFileByPath(path)! }
			: null;
		vi.spyOn(plugin.app.workspace, 'getActiveViewOfType').mockReturnValue({
			getViewType: () => viewType,
			tree: { focusedItem: getItem(focused) },
			activeDom: getItem(active),
		} as never);
		return getFileExplorerActiveFolder(plugin)?.path;
	}

	it('is the folder that has the focus', () => {
		expect(getActiveFolder({ focused: 'Garden', active: 'Yard' })).toBe('Garden');
	});

	it('is the active folder if nothing has the focus', () => {
		expect(getActiveFolder({ active: 'Yard' })).toBe('Yard');
	});

	it('is nothing for a file, without a selection, or in another view', () => {
		expect(getActiveFolder({ focused: 'Garden/Plants.md', active: 'Yard' })).toBeUndefined();
		expect(getActiveFolder({})).toBeUndefined();
		expect(getActiveFolder({ focused: 'Garden' }, 'search')).toBeUndefined();
	});

	it('is nothing without an active view', () => {
		expect(getFileExplorerActiveFolder(createPlugin())).toBeNull();
	});
});

describe('isFileInAttachmentFolder', () => {
	it.each([
		['assets', 'assets/a.md', true],
		['assets', 'my assets/a.md', false],
		['assets', 'assets.md', false],
		['./assets', 'assets/a.md', true],
		['./assets', 'Garden/assets/a.md', true],
		['./assets', 'Garden/my assets/a.md', false],
		// The attachments are next to the notes, so no folder is only for them.
		['/', 'Garden/a.md', false],
		['./', 'Garden/a.md', false],
		[undefined, 'Garden/a.md', false],
	])('with the attachment folder %s, the answer for %s is %s', (attachmentFolderPath, path, expected) => {
		const plugin = createPlugin({ [path]: '' });
		plugin.app.vault.setConfig('attachmentFolderPath', attachmentFolderPath as string);

		expect(isFileInAttachmentFolder(plugin, plugin.app.vault.getFileByPath(path)!)).toBe(expected);
	});
});
