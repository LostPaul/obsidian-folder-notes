import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileView, Platform, type TFile, type WorkspaceLeaf } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
	registerFileExplorerObserver, unregisterFileExplorerObserver,
} from '../../src/events/MutationObserver';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import type FolderNotesPlugin from '../../src/main';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';
import { enableFrontMatterTitle } from './enableFrontMatterTitle';

const files = {
	'Garden/Garden.md': '', 'Garden/Plants/Rose.md': '', 'Garden/Tools.md': '', 'Rake.md': '',
	'Garden/Plants/Garden.md': '', 'Yard/Shed.md': '', 'Shed/Shed.md': '',
	'Pond/Pond.canvas': '', 'Pond/Fish.canvas': '', 'Barn/Barn.base': '', 'Barn/Barn.md': '',
};

let openedPlugin: FolderNotesPlugin | undefined;

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	openedPlugin?.unload();
	openedPlugin = undefined;
	unregisterFileExplorerObserver();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

interface Header {
	breadcrumbs: HTMLElement[];
	containerEl: HTMLElement;
	/** The folders that Obsidian itself was asked to reveal, by a click in the path. */
	revealed: string[];
	titleEl: HTMLElement;
}

/** Shows the path and the title of a note in the header above it, as Obsidian does. */
function createHeader(): { header: Header; viewEl: HTMLElement; show(path: string): void } {
	const viewEl = document.body.createDiv();
	const containerEl = viewEl.createDiv('view-header-title-container');
	const parentEl = containerEl.createDiv('view-header-title-parent');
	const titleEl = containerEl.createDiv('view-header-title');
	const header: Header = { breadcrumbs: [], containerEl, revealed: [], titleEl };

	function show(path: string): void {
		const names = path.split('/');
		titleEl.setText(names.pop()!.replace(/\.\w+$/, ''));
		parentEl.empty();
		header.breadcrumbs = names.map((name, index) => {
			const breadcrumb = parentEl.createSpan({ cls: 'view-header-breadcrumb', text: name });
			breadcrumb.addEventListener('click', () => {
				header.revealed.push(names.slice(0, index + 1).join('/'));
			});
			parentEl.createSpan({ cls: 'view-header-breadcrumb-separator', text: '/' });
			return breadcrumb;
		});
	}
	return { header, viewEl, show };
}

/** Starts the plugin and opens a note. `open` then opens another one in the same tab. */
async function openNote(
	path: string,
	settings: Parameters<typeof createPlugin>[1] = {},
	prepare: (plugin: FolderNotesPlugin) => void = (): void => undefined,
): Promise<{ header: Header; open(path: string): Promise<void>; plugin: FolderNotesPlugin }> {
	const plugin = createPlugin(files, settings);
	createFileExplorer(plugin);
	const { header, show, viewEl } = createHeader();
	const view = { containerEl: viewEl, file: null as TFile | null };
	Object.assign(plugin.app, { internalPlugins: { getEnabledPluginById: () => null } });
	Object.assign(plugin.app.workspace, { getActiveFileView: () => view });
	prepare(plugin);
	await plugin.saveData(plugin.settings);
	openedPlugin = plugin;
	plugin.load();
	await vi.advanceTimersByTimeAsync(0);
	App.fromOriginalType__(plugin.app).workspace.setLayoutReady__();

	async function open(newPath: string): Promise<void> {
		show(newPath);
		view.file = plugin.app.vault.getFileByPath(newPath);
		plugin.app.workspace.trigger('layout-change');
		await vi.advanceTimersByTimeAsync(0);
	}
	await open(path);
	return { header, open, plugin };
}

async function click(el: HTMLElement, modifiers: MouseEventInit = {}): Promise<void> {
	el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...modifiers }));
	await vi.advanceTimersByTimeAsync(1000);
}

function hidesTitle({ containerEl, titleEl }: Header): boolean {
	const hidden = titleEl.classList.contains('path-is-folder-note');
	expect(containerEl.classList.contains('hide-folder-note-title-in-path')).toBe(hidden);
	return hidden;
}

describe('the path above a note', () => {
	it('marks the folders that have a folder note', async () => {
		const { header } = await openNote('Garden/Plants/Rose.md');

		expect(header.breadcrumbs.map((el) => [el.dataset.path, el.classList.contains('has-folder-note')]))
			.toEqual([['Garden', true], [undefined, false]]);
	});

	it('marks the separator between the last folder and the title', async () => {
		const { header } = await openNote('Garden/Plants/Rose.md');

		const separators = [...header.containerEl.querySelectorAll('.view-header-breadcrumb-separator')];
		expect(separators.map((el) => el.classList.contains('is-last-separator'))).toEqual([false, true]);
	});

	it('does not mark a folder excluded from folder notes', async () => {
		const { header } = await openNote('Garden/Tools.md', {}, (plugin) => {
			const excluded = new ExcludedFolder('Garden', 0, undefined, plugin);
			plugin.settings.excludeFolders.push(Object.assign(excluded, { disableFolderNote: true }));
		});

		expect(header.breadcrumbs[0].dataset.path).toBeUndefined();
		expect([...header.breadcrumbs[0].classList]).not.toContain('has-folder-note');
	});

	it('marks the folders if another plugin puts text between them', async () => {
		const { header, plugin } = await openNote('Garden/Plants/Rose.md');
		const [garden] = header.breadcrumbs;
		garden.classList.remove('has-folder-note');
		garden.before('Path: ');

		plugin.app.workspace.trigger('layout-change');
		await vi.advanceTimersByTimeAsync(0);

		expect([...garden.classList]).toContain('has-folder-note');
	});

	it('shows the title again in a header without a path', async () => {
		const { header, plugin } = await openNote('Garden/Garden.md');
		header.containerEl.querySelector('.view-header-title-parent')!.remove();

		plugin.app.workspace.trigger('layout-change');
		await vi.advanceTimersByTimeAsync(0);

		expect(hidesTitle(header)).toBe(false);
	});

	it('hides the title of a folder note, but not of the notes opened after it', async () => {
		const { header, open } = await openNote('Garden/Garden.md');
		expect(hidesTitle(header)).toBe(true);

		await open('Garden/Tools.md');
		expect(hidesTitle(header)).toBe(false);
	});

	it.each([
		['at the vault root', 'Rake.md'],
		['in a folder without a folder note', 'Yard/Shed.md'],
		['in a subfolder, named like the folder note above it', 'Garden/Plants/Garden.md'],
	])('shows the title of a note %s after a folder note', async (_, path) => {
		const { header, open } = await openNote('Garden/Garden.md');
		expect(hidesTitle(header)).toBe(true);

		await open(path);

		expect(hidesTitle(header)).toBe(false);
	});

	it.each([
		['hides', 'Pond/Pond.canvas', true],
		['shows', 'Pond/Fish.canvas', false],
		['hides', 'Barn/Barn.md', true],
		['shows', 'Barn/Barn.base', false],
	])('%s the title of %s', async (_, path, isHidden) => {
		const { header } = await openNote(path, { supportedFileTypes: ['md', 'canvas', 'base'] });

		expect(hidesTitle(header)).toBe(isHidden);
	});

	it('shows the title of a note in an excluded folder after a folder note', async () => {
		const { header, open } = await openNote('Garden/Garden.md', {}, (plugin) => {
			const excluded = new ExcludedFolder('Shed', 0, undefined, plugin);
			plugin.settings.excludeFolders.push(Object.assign(excluded, { disableFolderNote: true }));
		});
		expect(hidesTitle(header)).toBe(true);

		await open('Shed/Shed.md');

		expect(hidesTitle(header)).toBe(false);
	});

	it.each([
		['with', (callback: () => void): number => window.setTimeout(callback)],
		['without', undefined],
	])('is marked at startup %s requestIdleCallback()', async (_, requestIdleCallback) => {
		vi.stubGlobal('requestIdleCallback', requestIdleCallback);
		const plugin = createPlugin(files);
		createFileExplorer(plugin);
		const { header, show, viewEl } = createHeader();
		show('Pond/Pond.canvas');
		const view: unknown = Object.assign(Object.create(FileView.prototype), {
			containerEl: viewEl, file: plugin.app.vault.getFileByPath('Pond/Pond.canvas'),
		});
		const views = [view, { containerEl: createHeader().viewEl }, { containerEl: createDiv() }];
		vi.spyOn(plugin.app.workspace, 'iterateAllLeaves').mockImplementation((callback) => {
			views.forEach((v) => {
				callback({ view: v } as WorkspaceLeaf);
			});
		});

		registerFileExplorerObserver(plugin);
		await vi.advanceTimersByTimeAsync(2000);
		expect(header.breadcrumbs[0].dataset.path).toBeUndefined();

		const workspace = plugin.app.workspace as unknown as { setLayoutReady__(): void };
		workspace.setLayoutReady__();
		await vi.advanceTimersByTimeAsync(2000);
		expect(header.breadcrumbs[0].dataset.path).toBe('Pond');
		expect(hidesTitle(header)).toBe(true);
	});

	it('shows the title from Front Matter Title', async () => {
		const { header, open } = await openNote('Rake.md', {}, (plugin) => {
			enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' });
		});

		await open('Garden/Tools.md');

		expect(header.breadcrumbs[0].textContent).toBe('My garden');
		expect(header.breadcrumbs[0].getAttribute('old-name')).toBe('Garden');
	});
});

describe('clicking a folder in the path above a note', () => {
	/** Records what the plugin reveals in the file explorer. */
	function watchReveals(plugin: FolderNotesPlugin): string[] {
		const reveals: string[] = [];
		const fileExplorerPlugin = {
			revealInFolder: ({ path }: TFile): void => {
				reveals.push(path);
			},
		};
		Object.assign(plugin.app, {
			internalPlugins: { getEnabledPluginById: (): typeof fileExplorerPlugin => fileExplorerPlugin },
		});
		return reveals;
	}

	function excludeFolder(plugin: FolderNotesPlugin, rule: Partial<ExcludedFolder>): void {
		plugin.settings.excludeFolders.push(Object.assign(new ExcludedFolder('Garden', 0, undefined, plugin), rule));
	}

	it.each([
		['desktop', false],
		['mobile', true],
	])('opens and reveals its folder note on %s', async (platform, isMobile) => {
		vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(isMobile);
		vi.spyOn(Platform, 'isDesktop', 'get').mockReturnValue(!isMobile);
		const { header, plugin } = await openNote('Garden/Tools.md', {
			openSidebar: { desktop: platform === 'desktop', mobile: platform === 'mobile' },
		});
		const reveals = watchReveals(plugin);

		await click(header.breadcrumbs[0]);

		expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md');
		expect(reveals).toEqual(['Garden/Garden.md']);
		expect(header.revealed).toEqual([]);
	});

	it.each([
		['desktop', false],
		['mobile', true],
	])('does not reveal the folder note if that is off on %s', async (platform, isMobile) => {
		vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(isMobile);
		vi.spyOn(Platform, 'isDesktop', 'get').mockReturnValue(!isMobile);
		const { header, plugin } = await openNote('Garden/Tools.md', {
			openSidebar: { desktop: platform !== 'desktop', mobile: platform !== 'mobile' },
		});
		const reveals = watchReveals(plugin);

		await click(header.breadcrumbs[0]);

		expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md');
		expect(reveals).toEqual([]);
	});

	it('is left to Obsidian if the setting is off', async () => {
		const { header, plugin } = await openNote('Garden/Tools.md', { openFolderNoteOnClickInPath: false });

		await click(header.breadcrumbs[0]);

		expect(plugin.app.workspace.getActiveFile()).toBeNull();
		expect(header.revealed).toEqual(['Garden']);
	});

	it('is left to Obsidian for a folder without a folder note', async () => {
		const { header, plugin } = await openNote('Garden/Plants/Rose.md');

		await click(header.breadcrumbs[1]);

		expect(plugin.app.workspace.getActiveFile()).toBeNull();
		expect(header.revealed).toEqual(['Garden/Plants']);
	});

	it.each([
		['Ctrl', 'Windows', false, { ctrlKey: true }, {}],
		['Cmd', 'macOS', true, { metaKey: true }, {}],
		['Alt', 'Windows', false, { altKey: true }, { altKey: true, ctrlKey: false }],
	])('creates the missing folder note with %s on %s', async (_key, _os, isMacOS, modifiers, settings) => {
		vi.spyOn(Platform, 'isMacOS', 'get').mockReturnValue(isMacOS);
		const { header, plugin } = await openNote('Garden/Plants/Rose.md', settings);

		await click(header.breadcrumbs[1], modifiers);

		expect(getFilePaths(plugin)).toContain('Garden/Plants/Plants.md');
		expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Plants/Plants.md');
		expect(header.revealed).toEqual([]);
	});

	it.each([
		['with Ctrl, if only Alt creates folder notes', { ctrlKey: true }, { altKey: true, ctrlKey: false }],
		['with Alt, if only Ctrl creates folder notes', { altKey: true }, { altKey: false, ctrlKey: true }],
		['if the setting is off', { ctrlKey: true }, { openFolderNoteOnClickInPath: false }],
	])('creates no folder note %s', async (_, modifiers, settings) => {
		const { header, plugin } = await openNote('Garden/Plants/Rose.md', settings);

		await click(header.breadcrumbs[1], modifiers);

		expect(getFilePaths(plugin)).not.toContain('Garden/Plants/Plants.md');
		expect(header.revealed).toEqual(['Garden/Plants']);
	});

	it('creates no folder note in a folder excluded from folder notes', async () => {
		const { header, plugin } = await openNote('Yard/Shed.md', {}, (p) => {
			const excluded = new ExcludedFolder('Yard', 0, undefined, p);
			p.settings.excludeFolders.push(Object.assign(excluded, { disableFolderNote: true }));
		});

		await click(header.breadcrumbs[0], { ctrlKey: true });

		expect(getFilePaths(plugin)).not.toContain('Yard/Yard.md');
		expect(header.revealed).toEqual(['Yard']);
	});

	it('is left to Obsidian once the plugin is turned off', async () => {
		const { header, plugin } = await openNote('Garden/Plants/Rose.md');
		plugin.unload();

		await click(header.breadcrumbs[0]);
		await click(header.breadcrumbs[1], { ctrlKey: true });

		expect(plugin.app.workspace.getActiveFile()).toBeNull();
		expect(getFilePaths(plugin)).not.toContain('Garden/Plants/Plants.md');
		expect(header.revealed).toEqual(['Garden', 'Garden/Plants']);
	});

	it('creates nothing if the text in the path is not the name of a folder', async () => {
		// Another plugin can show another name in the path.
		const { header, plugin } = await openNote('My yard/Shed.md');
		const paths = getFilePaths(plugin);

		await click(header.breadcrumbs[0], { ctrlKey: true });

		expect(getFilePaths(plugin)).toEqual(paths);
		expect(header.revealed).toEqual(['My yard']);
	});

	it.each([
		['Ctrl', 'Windows', false, { ctrlKey: true }, {}],
		['Cmd', 'macOS', true, { metaKey: true }, {}],
		['Alt', 'Windows', false, { altKey: true }, { altKey: true }],
	])('creates the folder note again with %s on %s', async (_key, _os, isMacOS, modifiers, settings) => {
		vi.spyOn(Platform, 'isMacOS', 'get').mockReturnValue(isMacOS);
		const { header, plugin } = await openNote('Garden/Tools.md', settings);
		await plugin.app.vault.delete(plugin.app.vault.getAbstractFileByPath('Garden/Garden.md')!);
		expect(getFilePaths(plugin)).not.toContain('Garden/Garden.md');

		await click(header.breadcrumbs[0], modifiers);

		expect(getFilePaths(plugin)).toContain('Garden/Garden.md');
		expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md');
		expect(header.revealed).toEqual([]);
	});

	it.each([
		['without a modifier', {}, false],
		['without a modifier, after the path was updated', {}, true],
		['with Alt, if that does not create folder notes', { altKey: true }, false],
	])('is left to Obsidian once the folder note is deleted, %s', async (_, modifiers, updatePath) => {
		const { header, plugin } = await openNote('Garden/Tools.md', { altKey: false });
		await plugin.app.vault.delete(plugin.app.vault.getAbstractFileByPath('Garden/Garden.md')!);
		if (updatePath) plugin.app.workspace.trigger('layout-change');

		await click(header.breadcrumbs[0], modifiers);

		expect(getFilePaths(plugin)).not.toContain('Garden/Garden.md');
		expect(plugin.app.workspace.getActiveFile()).toBeNull();
		expect(header.revealed).toEqual(['Garden']);
	});

	it('is left to Obsidian once the folder is excluded from folder notes', async () => {
		const { header, plugin } = await openNote('Garden/Tools.md');
		excludeFolder(plugin, { disableFolderNote: true });

		await click(header.breadcrumbs[0]);

		expect(plugin.app.workspace.getActiveFile()).toBeNull();
		expect(header.revealed).toEqual(['Garden']);
	});

	it.each([
		['for all folders', { enableCollapsing: true }, false],
		['for this folder', {}, true],
	])('also reveals the folder if collapsing is on %s', async (_, settings, enableForFolder) => {
		const { header, plugin } = await openNote('Garden/Tools.md', {
			...settings, openSidebar: { desktop: true, mobile: false },
		});
		if (enableForFolder) excludeFolder(plugin, { disableFolderNote: false, enableCollapsing: true });
		// Obsidian reports a layout change often while the same path is shown.
		plugin.app.workspace.trigger('layout-change');
		const reveals = watchReveals(plugin);

		await click(header.breadcrumbs[0]);

		expect(plugin.app.workspace.getActiveFile()?.path).toBe('Garden/Garden.md');
		expect(header.revealed).toEqual(['Garden']);
		expect(reveals).toEqual(['Garden/Garden.md']);
	});
});
