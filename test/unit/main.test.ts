import {
	Component, Modal, Platform, type MarkdownPostProcessorContext, type TAbstractFile, type TFile,
	type Vault, type WorkspaceLeaf,
} from 'obsidian';
import { App, MarkdownEditView, Notice, Plugin } from 'obsidian-test-mocks/obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { WhitelistedFolder } from '../../src/ExcludeFolders/WhitelistFolder';
import { refreshAllFolderStyles } from '../../src/functions/styleFunctions';
import { DEFAULT_SETTINGS } from '../../src/settings/SettingsTab';
import { FOLDER_OVERVIEW_VIEW } from '../../src/obsidian-folder-overview/src/view';
import { FvIndexDB } from '../../src/obsidian-folder-overview/src/utils/IndexDB';
import { FolderOverviewSettings } from '../../src/obsidian-folder-overview/src/modals/Settings';
import { createFileExplorer, createFolderEl, type FileExplorer } from './createFileExplorer';
import { createPlugin, getFilePaths } from './createPlugin';
import { enableFrontMatterTitle } from './enableFrontMatterTitle';

const { requireApiVersion } = vi.hoisted(() => ({ requireApiVersion: vi.fn() }));
vi.mock('obsidian', async (importOriginal) => ({
	...await importOriginal<object>(), requireApiVersion,
}));

type Settings = Parameters<typeof createPlugin>[1];
type Prepare = (plugin: FolderNotesPlugin) => void;

const plugins: FolderNotesPlugin[] = [];

beforeEach(() => {
	requireApiVersion.mockReturnValue(true);
	// An undocumented part of Obsidian that the in-memory app lacks. See setClipboardManager().
	Object.assign(MarkdownEditView.prototype, { clipboardManager: undefined });
});

afterEach(() => {
	plugins.splice(0).forEach((plugin) => plugin.unload());
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Loads a plugin as Obsidian does at startup, with its settings as the saved ones. */
async function load(plugin: FolderNotesPlugin): Promise<void> {
	plugins.push(plugin);
	// Undocumented parts of Obsidian that the in-memory app lacks.
	if (!Object.keys(plugin.app).includes('internalPlugins')) {
		Object.assign(plugin.app, { internalPlugins: { getEnabledPluginById: () => null } });
	}
	Object.assign(plugin.app.workspace, { getActiveFileView: () => null });
	await plugin.saveData(plugin.settings);
	// Loading must bring these back.
	Object.assign(plugin, { settings: undefined, tabManager: undefined });
	plugin.load();
	await settle();
}

function finishLayout(plugin: FolderNotesPlugin): void {
	App.fromOriginalType__(plugin.app).workspace.setLayoutReady__();
}

async function start(plugin: FolderNotesPlugin): Promise<void> {
	await load(plugin);
	finishLayout(plugin);
}

function getFile(plugin: FolderNotesPlugin, path: string): TFile {
	return plugin.app.vault.getFileByPath(path)!;
}

function getActivePath(plugin: FolderNotesPlugin): string | undefined {
	return plugin.app.workspace.getActiveFile()?.path;
}

function exclude(path: string, changes: Partial<ExcludedFolder>): Prepare {
	return (plugin) => {
		const excluded = new ExcludedFolder(path, 0, undefined, plugin);
		plugin.settings.excludeFolders.push(Object.assign(excluded, changes));
	};
}

function click(el: Element, modifiers: MouseEventInit = {}, type = 'click'): MouseEvent {
	const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...modifiers });
	el.dispatchEvent(event);
	return event;
}

const DETACHED = { detached: true, disableFolderNote: true, showFolderNote: false };

const files = {
	'Garden/Garden.md': '',
	'Garden/Plants/Plants.md': '',
	'Garden/Plants/Rose.md': '',
	'Garden/Plants/Roses/Roses.md': '',
	'Yard/Tools.md': '',
};

describe('startup', () => {
	it.each([
		[true, 'path'],
		[false, 'general'],
	])('keeps the last tab of the settings only if the setting is on: %s', async (afterRestart, settingsTab) => {
		const plugin = createPlugin({}, {
			settingsTab: 'path', persistentSettingsTab: { afterRestart, afterChangingTab: true },
		});

		await load(plugin);

		expect(plugin.settings.settingsTab).toBe(settingsTab);
	});

	it('uses the default settings after the installation', async () => {
		const plugin = createPlugin();
		vi.spyOn(plugin, 'loadData').mockResolvedValue(null);

		await plugin.loadSettings();

		expect(plugin.settings).toEqual({ ...DEFAULT_SETTINGS, oldFolderNoteName: '{{folder_name}}' });
	});

	it.each([
		['the name used before', 'index', 'index'],
		['the current name if there is no other', undefined, 'note'],
	])('remembers %s, for "Rename existing folder notes"', async (_, oldFolderNoteName, expected) => {
		const plugin = createPlugin({}, { folderNoteName: 'note', oldFolderNoteName });

		await load(plugin);

		expect(plugin.settings.oldFolderNoteName).toBe(expected);
	});

	it('makes the API and the commands available before the layout is ready', async () => {
		const plugin = createPlugin(files);

		await load(plugin);

		expect(plugin.api.getEnabledFolderNote('Garden')).toBe(getFile(plugin, 'Garden/Garden.md'));
		const { commands__, settingTabs__ } = Plugin.fromOriginalType2__(plugin);
		expect([...commands__.keys()])
			.toEqual(expect.arrayContaining(['create-folder-note', 'insert-folder-overview']));
		expect(settingTabs__).toHaveLength(1);
		expect([...document.body.classList]).toContain('folder-notes-plugin');
	});

	it('marks the folders', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);

		await start(plugin);

		await vi.waitFor(() => expect(explorer.getClasses('Garden')).toContain('has-folder-note'));
		expect(explorer.getClasses('Yard')).not.toContain('has-folder-note');
	});

	it('marks a folder that appears later, until the plugin is turned off', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		await start(plugin);
		const addFolder = async (): Promise<string[]> => {
			const folderEl = explorer.containerEl.appendChild(createFolderEl('Garden'));
			await settle();
			return [...folderEl.firstElementChild!.classList];
		};

		expect(await addFolder()).toContain('has-folder-note');
		plugin.unload();
		expect(await addFolder()).not.toContain('has-folder-note');
	});

	it('stops if the plugin was turned off before the layout was ready', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		await load(plugin);
		plugin.unload();

		finishLayout(plugin);

		expect([...document.body.classList]).toEqual([]);
		click(explorer.getTitleEl('Garden'));
		await settle();
		expect(getActivePath(plugin)).toBeUndefined();
	});

	it('makes the file explorer draw more rows than it shows, for the hidden notes (#274)', async () => {
		const plugin = createPlugin(files);
		createFileExplorer(plugin);
		const infinityScroll = { rootMargin: 1 };
		Object.assign(plugin.activeFileExplorer.view, { tree: { infinityScroll } });

		await start(plugin);

		expect(infinityScroll.rootMargin).toBeGreaterThan(1);
	});

	it('uses the titles of the Front Matter Title plugin until the plugin is turned off', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		const frontMatterTitle = enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' });

		await start(plugin);

		await vi.waitFor(() => expect(explorer.getTitleEl('Garden').textContent).toBe('My garden'));
		expect(frontMatterTitle.hasListeners()).toBe(true);
		plugin.unload();
		expect(frontMatterTitle.hasListeners()).toBe(false);
	});

	it('shows the name of the folder in the tab of its folder note, also in a new tab, until it is turned off', async () => {
		const plugin = createPlugin({ 'Garden/index.md': '', 'Yard/index.md': '' }, { folderNoteName: 'index' });
		const { workspace } = plugin.app;
		const openTab = async (path: string): Promise<HTMLElement> => {
			const leaf = workspace.getLeaf('tab');
			await leaf.openFile(getFile(plugin, path));
			return leaf.tabHeaderInnerTitleEl;
		};
		const gardenEl = await openTab('Garden/index.md');

		await start(plugin);
		expect(gardenEl.textContent).toBe('Garden');

		const yardEl = await openTab('Yard/index.md');
		workspace.trigger('layout-change');
		expect(yardEl.textContent).toBe('Yard');

		plugin.unload();
		yardEl.setText('index');
		workspace.trigger('layout-change');
		expect(yardEl.textContent).toBe('index');
	});

	it.each([true, false])('looks for overviews only if their links are kept up to date: %s', async (
		autoUpdateLinks,
	) => {
		const init = vi.spyOn(FvIndexDB.prototype, 'init').mockReturnValue(undefined);
		const plugin = createPlugin(files, { fvGlobalSettings: { autoUpdateLinks } });

		await start(plugin);

		expect(init).toHaveBeenCalledTimes(autoUpdateLinks ? 1 : 0);
	});
});

describe('the classes for the settings', () => {
	it('are on the page of each window while the plugin is on', async () => {
		const settings = { boldName: true, underlineFolder: false, highlightFolder: false };
		const plugin = createPlugin(files, settings);
		await start(plugin);
		const popout = document.implementation.createHTMLDocument();
		plugin.app.workspace.trigger('window-open', { doc: popout }, window);

		for (const { body } of [document, popout]) {
			expect([...body.classList]).toEqual(expect.arrayContaining([
				'folder-notes-plugin', 'folder-note-bold', 'disable-folder-highlight', 'version-1-7-2',
			]));
			expect([...body.classList]).not.toContain('folder-note-underline');
		}
		plugin.unload();
		expect([...document.body.classList, ...popout.body.classList]).toEqual([]);
	});

	it('are on the page of a window that was open already', async () => {
		const plugin = createPlugin(files);
		const popout = document.implementation.createHTMLDocument();
		const { body: containerEl } = popout;
		vi.spyOn(plugin.app.workspace, 'iterateAllLeaves')
			.mockImplementation((callback) => {
				callback({ view: { containerEl, getViewType: () => 'empty' } } as never);
			});

		await start(plugin);

		expect([...containerEl.classList]).toContain('folder-notes-plugin');
	});
});

describe('a click on a folder in the file explorer', () => {
	interface Result {
		activePath: string | undefined;
		/** Whether Obsidian still gets the click, which expands or collapses the folder. */
		reachesObsidian: boolean;
	}

	interface Click {
		/** What is clicked, if it is not the name of `folder`. */
		getEl?: (explorer: FileExplorer) => HTMLElement;
		folder?: string;
		modifiers?: MouseEventInit;
		prepare?: Prepare;
		settings?: Settings;
		type?: string;
	}

	async function clickFolder({
		folder = 'Garden', getEl, modifiers, prepare, settings, type = 'click',
	}: Click): Promise<{ explorer: FileExplorer; plugin: FolderNotesPlugin; result: Result }> {
		const plugin = createPlugin(files, settings);
		prepare?.(plugin);
		const explorer = createFileExplorer(plugin);
		await start(plugin);
		const obsidianListener = vi.fn();
		explorer.containerEl.addEventListener(type, obsidianListener);

		const { defaultPrevented } = click(getEl?.(explorer) ?? explorer.getTitleEl(folder), modifiers, type);
		await settle();

		const reachesObsidian = obsidianListener.mock.calls.length > 0;
		expect(defaultPrevented).toBe(!reachesObsidian);
		return { explorer, plugin, result: { activePath: getActivePath(plugin), reachesObsidian } };
	}

	const OPENS: Result = { activePath: 'Garden/Garden.md', reachesObsidian: false };
	const OPENS_AND_EXPANDS: Result = { activePath: 'Garden/Garden.md', reachesObsidian: true };
	const IS_LEFT_TO_OBSIDIAN: Result = { activePath: undefined, reachesObsidian: true };

	const ALT = { altKey: true };
	const CTRL = { ctrlKey: true };

	const getRow = (explorer: FileExplorer): HTMLElement => explorer.getTitleEl('Garden').parentElement!;
	const getArrow = (explorer: FileExplorer): HTMLElement =>
		explorer.getTitleEl('Garden').createDiv('collapse-icon');
	const getNameWithoutPath = (explorer: FileExplorer): HTMLElement => {
		getRow(explorer).removeAttribute('data-path');
		return explorer.getTitleEl('Garden');
	};

	it.each<[string, Click]>([
		['the name', {}],
		['the name, with the middle button', { type: 'auxclick', modifiers: { button: 1 } }],
		['the name, with Ctrl, even if a click also expands', {
			settings: { enableCollapsing: true }, modifiers: CTRL,
		}],
		['the name, with Ctrl, if it needs Ctrl', { settings: { openWithCtrl: true }, modifiers: CTRL }],
		['the name, with Alt, if it needs Alt', { settings: { openWithAlt: true }, modifiers: ALT }],
		['the name on a computer, if it is off for phones', { settings: { disableOpenFolderNoteOnClick: true } }],
		['the space next to the name', { getEl: getRow }],
	])('opens the folder note: %s', async (_, options) => {
		expect((await clickFolder(options)).result).toEqual(OPENS);
	});

	it.each<[string, Click]>([
		['with Shift', { modifiers: { shiftKey: true } }],
		['with the right button', { type: 'auxclick', modifiers: { button: 2 } }],
		['without Ctrl, if it needs Ctrl', { settings: { openWithCtrl: true } }],
		['without Alt, if it needs Alt', { settings: { openWithAlt: true } }],
		['a folder without a folder note', { folder: 'Yard' }],
		['a folder whose folder note is detached', { prepare: exclude('Garden', DETACHED) }],
		['a folder without a path', { getEl: getNameWithoutPath }],
		['the arrow', { getEl: getArrow }],
		['the space next to the name, if it collapses', {
			getEl: getRow, settings: { stopWhitespaceCollapsing: false },
		}],
		['the space below the folders', { getEl: ({ containerEl }): HTMLElement => containerEl }],
	])('is left to Obsidian: %s', async (_, options) => {
		expect((await clickFolder(options)).result).toEqual(IS_LEFT_TO_OBSIDIAN);
	});

	it('opens the folder note and expands the folder if the setting is on', async () => {
		const { result } = await clickFolder({ settings: { enableCollapsing: true } });

		expect(result).toEqual(OPENS_AND_EXPANDS);
	});

	it.each([
		['on for the folder', { enableCollapsing: true }, {}, OPENS_AND_EXPANDS],
		['on for the folder, with Ctrl', { enableCollapsing: true }, CTRL, OPENS],
		['off', { enableCollapsing: false }, {}, OPENS],
	])('of an excluded folder follows "Collapse folder when opening folder note": %s', async (
		_, options, modifiers, expected,
	) => {
		const prepare = exclude('Garden', { disableFolderNote: false, ...options });

		expect((await clickFolder({ modifiers, prepare })).result).toEqual(expected);
	});

	it('of a whitelisted folder follows "Don\'t collapse folder when opening folder note"', async () => {
		const settings = { enableCollapsing: true };
		const whitelist = (disableCollapsing: boolean): Prepare => (plugin) => {
			exclude('Garden', {})(plugin);
			const folder = new WhitelistedFolder('Garden', 0, undefined, plugin);
			Object.assign(folder, { disableCollapsing, enableFolderNote: true });
			plugin.settings.whitelistFolders = [folder];
		};

		const collapsing = await clickFolder({ prepare: whitelist(false), settings });
		expect(collapsing.result).toEqual(OPENS_AND_EXPANDS);
		const notCollapsing = await clickFolder({ prepare: whitelist(true), settings });
		expect(notCollapsing.result).toEqual(OPENS);
	});

	it.each([
		[true, IS_LEFT_TO_OBSIDIAN],
		[false, OPENS],
	])('on a phone is left to Obsidian only if the setting is on: %s', async (
		disableOpenFolderNoteOnClick, expected,
	) => {
		vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);

		expect((await clickFolder({ settings: { disableOpenFolderNoteOnClick } })).result).toEqual(expected);
	});

	const CREATE_WITH_ALT = { altKey: true, ctrlKey: false };
	const CREATE_WITH_CTRL = { altKey: false, ctrlKey: true };

	it.each([
		['Ctrl', CREATE_WITH_CTRL, CTRL, true],
		['Alt', CREATE_WITH_ALT, ALT, true],
		['Alt if it needs Ctrl', CREATE_WITH_CTRL, ALT, false],
		['Ctrl if it needs Alt', CREATE_WITH_ALT, CTRL, false],
		['no key', CREATE_WITH_CTRL, {}, false],
	])('with %s: creates a missing folder note?', async (_, settings, modifiers, isCreated) => {
		const { plugin, explorer } = await clickFolder({ folder: 'Yard', settings, modifiers });

		expect(getFilePaths(plugin).includes('Yard/Yard.md')).toBe(isCreated);
		expect(explorer.getClasses('Yard').includes('has-folder-note')).toBe(isCreated);
		expect(getActivePath(plugin)).toBe(isCreated ? 'Yard/Yard.md' : undefined);
	});

	it.each([
		['Cmd', { metaKey: true }, true],
		['Ctrl', CTRL, false],
	])('on macOS, with %s: creates a missing folder note?', async (_, modifiers, isCreated) => {
		vi.spyOn(Platform, 'isMacOS', 'get').mockReturnValue(true);

		const { plugin } = await clickFolder({ folder: 'Yard', settings: CREATE_WITH_CTRL, modifiers });

		expect(getFilePaths(plugin).includes('Yard/Yard.md')).toBe(isCreated);
	});

	it('is handled once in a window that opens later, until that window closes', async () => {
		const plugin = createPlugin(files);
		await start(plugin);
		const doc = document.implementation.createHTMLDocument();
		const handle = vi.spyOn(plugin, 'handleFileExplorerClick').mockReturnValue(undefined);

		plugin.app.workspace.trigger('window-open', { doc }, window);
		plugin.app.workspace.trigger('window-open', { doc }, window);
		click(doc.body);
		expect(handle).toHaveBeenCalledOnce();

		const removeChild = vi.spyOn(plugin, 'removeChild');
		plugin.app.workspace.trigger('window-close', { doc }, window);
		plugin.app.workspace.trigger('window-close', { doc }, window);
		expect(removeChild).toHaveBeenCalledOnce();
		click(doc.body);
		expect(handle).toHaveBeenCalledOnce();
		expect([...doc.body.classList]).toEqual([]);
	});
});

describe('the page preview of a folder note', () => {
	const CTRL = { key: 'Control', ctrlKey: true };

	/** Presses keys while the pointer is over a folder, and returns what the previews were opened with. */
	async function press(
		folder: string | null, keys: KeyboardEventInit[], prepare?: (titleEl: HTMLElement) => void,
	): Promise<object[]> {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		await start(plugin);
		const trigger = vi.spyOn(plugin.app.workspace, 'trigger');
		plugin.hoveredElement = folder ? explorer.getTitleEl(folder) : null;
		if (plugin.hoveredElement) prepare?.(plugin.hoveredElement);
		plugin.mouseEvent = new MouseEvent('pointerover');

		keys.forEach((key) => window.dispatchEvent(new KeyboardEvent('keydown', key)));

		return trigger.mock.calls.filter(([name]) => name === 'hover-link').map(([, preview]) => preview as object);
	}

	it('opens once when Ctrl is held over the folder', async () => {
		expect(await press('Garden', [CTRL, CTRL])).toEqual([expect.objectContaining({
			event: expect.any(MouseEvent) as MouseEvent,
			linktext: 'Garden',
			sourcePath: 'Garden/Garden.md',
			targetEl: expect.any(HTMLElement) as HTMLElement,
		})]);
	});

	it.each([
		['with another key', 'Garden', { key: 'a' }],
		['for a folder without a folder note', 'Yard', CTRL],
		['if the pointer is not over a folder', null, CTRL],
	])('does not open %s', async (_, folder, key) => {
		expect(await press(folder, [key])).toEqual([]);
	});

	it('does not open if Obsidian has drawn the folder again under the pointer', async () => {
		expect(await press('Garden', [CTRL], (titleEl) => titleEl.remove())).toEqual([]);
	});
});

describe('opening a folder note', () => {
	interface Opener {
		/** What the plugin did with the file explorer. */
		calls: string[];
		explorer: FileExplorer;
		plugin: FolderNotesPlugin;
		open(path: string | null): Promise<void>;
		/** Runs what waits for the next frame. */
		nextFrame(): void;
	}

	async function createOpener(
		settings: Settings = {}, prepare?: Prepare, view: object = {},
	): Promise<Opener> {
		const plugin = createPlugin(files, settings);
		prepare?.(plugin);
		const explorer = createFileExplorer(plugin);
		await start(plugin);

		const calls: string[] = [];
		const { view: explorerView } = plugin.activeFileExplorer;
		const { fileItems } = explorerView;
		for (const [path, item] of Object.entries(fileItems)) {
			item.setCollapsed = (collapsed): void => void calls.push(`${collapsed ? 'collapse' : 'expand'} ${path}`);
		}
		const scrollIntoView = (item: unknown, margin: number): void => {
			const path = Object.keys(fileItems).find((key) => fileItems[key] === item);
			calls.push(`scroll to ${path}, margin ${margin}`);
		};
		Object.assign(explorerView, {
			autoRevealFile: true,
			containerEl: explorer.containerEl,
			tree: { infinityScroll: { scrollIntoView } },
			...view,
		});

		const frames: FrameRequestCallback[] = [];
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => frames.push(frame));
		return {
			calls, explorer, plugin,
			nextFrame: (): void => frames.splice(0).forEach((frame) => frame(0)),
			open: async (path): Promise<void> => {
				if (path) await plugin.app.workspace.getLeaf().openFile(getFile(plugin, path));
				plugin.app.workspace.trigger('file-open', path && getFile(plugin, path));
			},
		};
	}

	function getActiveFolders({ explorer, plugin }: Opener): string[] {
		return plugin.app.vault.getAllFolders().map(({ path }) => path)
			.filter((path) => explorer.getClasses(path).includes('fn-is-active'));
	}

	it('highlights its folder until another file is opened', async () => {
		const opener = await createOpener();

		await opener.open('Garden/Garden.md');
		expect(getActiveFolders(opener)).toEqual(['Garden']);

		await opener.open('Garden/Plants/Plants.md');
		expect(getActiveFolders(opener)).toEqual(['Garden/Plants']);

		await opener.open(null);
		expect(getActiveFolders(opener)).toEqual([]);
	});

	it('stops highlighting its folder if the plugin is turned off', async () => {
		const opener = await createOpener();
		await opener.open('Garden/Garden.md');

		opener.plugin.unload();

		expect(getActiveFolders(opener)).toEqual([]);
	});

	it.each<[string, string, Prepare?]>([
		['another note', 'Garden/Plants/Rose.md'],
		['a note in a folder without a folder note', 'Yard/Tools.md'],
		['a detached folder note', 'Garden/Garden.md', exclude('Garden', DETACHED)],
	])('is not the same as opening %s', async (_, path, prepare) => {
		const opener = await createOpener({}, prepare);

		await opener.open(path);
		opener.nextFrame();
		opener.nextFrame();

		expect(opener.calls).toEqual([]);
		expect(getActiveFolders(opener)).toEqual([]);
	});

	it('is not the same as opening a note without a folder', async () => {
		const plugin = createPlugin({ 'Loose.md': '' }, { storageLocation: 'parentFolder' });
		createFileExplorer(plugin);
		await start(plugin);

		plugin.app.workspace.trigger('file-open', getFile(plugin, 'Loose.md'));

		expect(plugin.activeFolderDom).toBeNull();
	});

	it('scrolls to its folder in the file explorer, since the note itself is hidden', async () => {
		const { calls, nextFrame, open } = await createOpener({ fileExplorerRevealMargin: 7 });

		await open('Garden/Plants/Roses/Roses.md');
		expect(calls).toEqual([]);
		nextFrame();
		expect(calls.splice(0)).toEqual(['expand Garden', 'expand Garden/Plants']);
		nextFrame();

		expect(calls).toEqual(['scroll to Garden/Plants/Roses, margin 7']);
	});

	it('does not scroll if another file is opened meanwhile', async () => {
		const { calls, nextFrame, open } = await createOpener();

		await open('Garden/Plants/Plants.md');
		await open('Yard/Tools.md');
		nextFrame();
		expect(calls).toEqual([]);

		await open('Garden/Plants/Plants.md');
		nextFrame();
		await open('Yard/Tools.md');
		nextFrame();
		expect(calls).toEqual(['expand Garden']);
	});

	it.each<[string, Parameters<typeof createOpener>]>([
		['folder notes are not hidden', [{ hideFolderNote: false }]],
		['this folder note is shown', [
			{}, exclude('Garden/Plants', { showFolderNote: true, disableFolderNote: false }),
		]],
		['Obsidian does not reveal the open file', [{}, undefined, { autoRevealFile: false }]],
		['the window of the file explorer is closed', [
			{}, undefined, { containerEl: document.implementation.createHTMLDocument().body },
		]],
	])('does not scroll if %s', async (_, args) => {
		const { calls, nextFrame, open } = await createOpener(...args);

		await open('Garden/Plants/Plants.md');
		nextFrame();
		nextFrame();

		expect(calls).toEqual([]);
	});

	it('does not scroll to a folder that is not in the file explorer', async () => {
		const { calls, nextFrame, open, plugin } = await createOpener();
		delete plugin.activeFileExplorer.view.fileItems['Garden/Plants'];

		await open('Garden/Plants/Plants.md');
		nextFrame();
		nextFrame();

		expect(calls).toEqual(['expand Garden']);
	});
});

describe('"Reveal file in navigation"', () => {
	it.each<[string, string, string, Settings?, Prepare?]>([
		['the folder of a hidden folder note', 'Garden/Garden.md', 'Garden'],
		['a folder note, if they are not hidden', 'Garden/Garden.md', 'Garden/Garden.md', { hideFolderNote: false }],
		['a folder note that is shown', 'Garden/Garden.md', 'Garden/Garden.md', {},
			exclude('Garden', { showFolderNote: true, disableFolderNote: false })],
		['a detached folder note', 'Garden/Garden.md', 'Garden/Garden.md', {}, exclude('Garden', DETACHED)],
		['another note', 'Garden/Plants/Rose.md', 'Garden/Plants/Rose.md'],
		['a note in a folder without a folder note', 'Yard/Tools.md', 'Yard/Tools.md'],
		['a note without a folder of its own', 'Yard/Tools.md', 'Yard/Tools.md', { storageLocation: 'parentFolder' }],
		['a folder', 'Garden', 'Garden'],
	])('shows %s', async (_, path, revealedPath, settings, prepare) => {
		const plugin = createPlugin(files, settings);
		prepare?.(plugin);
		const revealed: string[] = [];
		const fileExplorerPlugin = {
			revealed,
			revealInFolder(file: TAbstractFile): string {
				this.revealed.push(file.path);
				return file.path;
			},
		};
		const { revealInFolder } = fileExplorerPlugin;
		Object.assign(plugin.app, {
			internalPlugins: {
				getEnabledPluginById: (id: string) => id === 'file-explorer' ? fileExplorerPlugin : null,
			},
		});
		await start(plugin);

		const result = fileExplorerPlugin.revealInFolder(plugin.app.vault.getAbstractFileByPath(path)!);

		expect(revealed).toEqual([revealedPath]);
		expect(result).toBe(revealedPath);
		plugin.unload();
		expect(fileExplorerPlugin.revealInFolder).toBe(revealInFolder);
	});
});

interface Draggable {
	file: TAbstractFile | null;
	type: string;
}

interface Clipboard {
	/** The texts that Obsidian shows next to the pointer. */
	actions: string[];
	/** The calls of Obsidian's own handlers: the name, the path and the type of what is dragged, the rest. */
	handled: unknown[][];
	drag(draggable: Draggable | null): void;
	/** Returns what Obsidian's own handler returned. */
	drop(draggable: Draggable | null): unknown;
}

/** Adds the undocumented part of an editor that handles what is dropped on it. */
function setClipboardManager(leaf: WorkspaceLeaf, clipboardManager: object): void {
	Object.assign((leaf.view as unknown as { editMode: object }).editMode, { clipboardManager });
}

/** Opens a note in an editor that accepts what is dropped on it, as Obsidian's does. */
async function openWithClipboard(plugin: FolderNotesPlugin): Promise<Clipboard> {
	const actions: string[] = [];
	const handled: unknown[][] = [];
	const dragManager = {
		draggable: null as Draggable | null,
		setAction: (action: string): void => void actions.push(action),
	};

	class ClipboardManager {
		app = { dragManager };

		handleDragOver(_: DragEvent, ...args: unknown[]): void {
			const { draggable } = this.app.dragManager;
			handled.push(['drag', draggable?.file?.path, draggable?.type, ...args]);
		}

		handleDrop(_: DragEvent, ...args: unknown[]): boolean {
			const { draggable } = this.app.dragManager;
			handled.push(['drop', draggable?.file?.path, draggable?.type, ...args]);
			return true;
		}
	}

	vi.stubGlobal('i18next', { t: (key: string) => key });
	const clipboardManager = new ClipboardManager();
	const leaf = plugin.app.workspace.getLeaf('tab');
	await leaf.openFile(getFile(plugin, 'Yard/Tools.md'));
	setClipboardManager(leaf, clipboardManager);

	return {
		actions, handled,
		drag: (draggable): void => {
			dragManager.draggable = draggable;
			clipboardManager.handleDragOver({} as DragEvent, 'more');
		},
		drop: (draggable): unknown => {
			dragManager.draggable = draggable;
			return clipboardManager.handleDrop({} as DragEvent, 'more');
		},
	};
}

describe('dragging a folder into a note', () => {
	it.each([
		['before', async (plugin: FolderNotesPlugin): Promise<Clipboard> => {
			const clipboard = await openWithClipboard(plugin);
			await start(plugin);
			return clipboard;
		}],
		['after', async (plugin: FolderNotesPlugin): Promise<Clipboard> => {
			await start(plugin);
			const clipboard = await openWithClipboard(plugin);
			plugin.app.workspace.trigger('layout-change');
			return clipboard;
		}],
		['in a tab that is not loaded yet, before', async (plugin: FolderNotesPlugin): Promise<Clipboard> => {
			const leaf = plugin.app.workspace.getLeaf('tab');
			await leaf.openFile(getFile(plugin, 'Garden/Garden.md'));
			Object.assign(leaf.view, { editMode: undefined });
			const clipboard = await openWithClipboard(plugin);
			await start(plugin);
			return clipboard;
		}],
	])('inserts a link to its folder note, if the first note was opened %s the start', async (_, open) => {
		const plugin = createPlugin(files);
		const { actions, drag, drop, handled } = await open(plugin);
		const file = plugin.app.vault.getFolderByPath('Garden');

		drag({ file, type: 'folder' });
		expect(actions).toEqual(['interface.drag-and-drop.insert-link-here']);
		expect(handled).toEqual([]);

		// Later changes of the layout must not add another handler.
		plugin.app.workspace.trigger('layout-change');
		expect(drop({ file, type: 'folder' })).toBe(true);
		expect(handled.splice(0)).toEqual([['drop', 'Garden/Garden.md', 'file', 'more']]);

		plugin.unload();
		drag({ file, type: 'folder' });
		drop({ file, type: 'folder' });
		expect(handled).toEqual([['drag', 'Garden', 'folder', 'more'], ['drop', 'Garden', 'folder', 'more']]);
	});

	it.each([
		['a folder without a folder note', 'Yard', 'folder'],
		['a file', 'Garden/Garden.md', 'file'],
		['something else', undefined, undefined],
	])('is left to Obsidian for %s', async (_, path, type) => {
		const plugin = createPlugin(files);
		const { actions, drag, drop, handled } = await openWithClipboard(plugin);
		await start(plugin);
		const createDraggable = (): Draggable | null =>
			path && type ? { file: plugin.app.vault.getAbstractFileByPath(path), type } : null;

		drag(createDraggable());
		drop(createDraggable());

		expect(actions).toEqual([]);
		expect(handled).toEqual([['drag', path, type, 'more'], ['drop', path, type, 'more']]);
	});
});

describe('a change in the vault', () => {
	it('creates the folder note of a new folder', async () => {
		const plugin = createPlugin(files, { autoCreate: true });
		await start(plugin);

		await plugin.app.vault.createFolder('Shed');

		await vi.waitFor(() => expect(getFilePaths(plugin)).toContain('Shed/Shed.md'));
	});

	it('shows a notice if the folder note of a new folder cannot be created', async () => {
		const logError = vi.spyOn(console, 'error').mockReturnValue(undefined);
		const showNotice = vi.spyOn(Notice.prototype, 'constructor__');
		const plugin = createPlugin(files, { autoCreate: true });
		await start(plugin);
		const error = new Error('No space left');
		vi.spyOn(plugin.app.vault, 'create').mockRejectedValue(error);

		await plugin.app.vault.createFolder('Shed');

		await vi.waitFor(() => expect(showNotice).toHaveBeenCalledWith('Error handling file creation', undefined));
		expect(logError).toHaveBeenCalledExactlyOnceWith(error);
	});

	it('renames the folder of a renamed folder note', async () => {
		const plugin = createPlugin({ 'Projects/Garden/Garden.md': '' });
		await start(plugin);

		await plugin.app.vault.rename(getFile(plugin, 'Projects/Garden/Garden.md'), 'Projects/Garden/Yard.md');

		await vi.waitFor(() => expect(plugin.app.vault.getFolderByPath('Projects/Yard')).not.toBeNull());
	});

	it('takes the mark off the folder of a deleted folder note', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		await start(plugin);
		await vi.waitFor(() => expect(explorer.getClasses('Garden')).toContain('has-folder-note'));

		await plugin.app.vault.delete(getFile(plugin, 'Garden/Garden.md'));

		expect(explorer.getClasses('Garden')).not.toContain('has-folder-note');
	});

	const CHANGES: [string, (vault: Vault, file: TFile) => Promise<unknown>][] = [
		['a new file', (vault): Promise<unknown> => vault.create('Yard/New.md', '')],
		['a renamed file', (vault, file): Promise<unknown> => vault.rename(file, 'Yard/Old.md')],
		['a deleted file', (vault, file): Promise<unknown> => vault.delete(file)],
	];

	async function countOverviewUpdates(
		changes: typeof CHANGES, autoUpdateLinks = true, isLayoutReady = true,
	): Promise<number> {
		vi.spyOn(FvIndexDB.prototype, 'init').mockReturnValue(undefined);
		const update = vi.spyOn(FvIndexDB.prototype, 'getAllNotes').mockResolvedValue([]);
		const plugin = createPlugin(files, { fvGlobalSettings: { autoUpdateLinks } });
		await load(plugin);
		if (isLayoutReady) finishLayout(plugin);
		vi.useFakeTimers();

		for (const [, change] of changes) await change(plugin.app.vault, getFile(plugin, 'Yard/Tools.md'));
		expect(update).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(5000);
		return update.mock.calls.length;
	}

	it.each(CHANGES)('updates the overviews a moment later: %s', async (...change) => {
		expect(await countOverviewUpdates([change])).toBe(1);
	});

	it('updates the overviews once for several changes', async () => {
		expect(await countOverviewUpdates([CHANGES[0], CHANGES[2]])).toBe(1);
	});

	it('does not update the overviews if the setting is off or the vault is still loading', async () => {
		expect(await countOverviewUpdates(CHANGES.slice(0, 1), false)).toBe(0);
		vi.useRealTimers();
		vi.restoreAllMocks();
		requireApiVersion.mockReturnValue(true);
		expect(await countOverviewUpdates(CHANGES.slice(0, 1), true, false)).toBe(0);
	});
});

describe('the mark of a folder that has only a folder note', () => {
	const NOTE = { 'Garden/Garden.md': '' };
	const NOTE_AND_ASSETS = { ...NOTE, 'Garden/assets/rose.png': '' };

	/** Returns the marks of the folder `Garden`. */
	function getMarks(
		contents: Record<string, string>, attachmentFolderPath: string, settings?: Settings,
	): string[] {
		const plugin = createPlugin(contents, settings);
		plugin.app.vault.setConfig('attachmentFolderPath', attachmentFolderPath);
		const explorer = createFileExplorer(plugin);
		refreshAllFolderStyles(true, plugin);
		const classes = [...explorer.getClasses('Garden'), ...explorer.getParentClasses('Garden')];
		return ['fn-empty-folder', 'only-has-folder-note', 'fn-has-attachment-folder'].filter((name) => classes.includes(name));
	}

	it('is set for the folder note alone', () => {
		expect(getMarks(NOTE, './assets')).toEqual(['fn-empty-folder', 'only-has-folder-note']);
		expect(getMarks({ 'Garden.md': '', 'Garden/': '' }, './assets', { storageLocation: 'parentFolder' }))
			.toEqual(['fn-empty-folder', 'only-has-folder-note']);
	});

	it('is set for the folder note and its attachments, with a mark for these', () => {
		expect(getMarks(NOTE_AND_ASSETS, './assets')).toEqual([
			'fn-empty-folder', 'only-has-folder-note', 'fn-has-attachment-folder',
		]);
	});

	it.each<[string, Record<string, string>, string, Settings?]>([
		['another note', { ...NOTE, 'Garden/Rose.md': '' }, './assets'],
		['another folder', { ...NOTE, 'Garden/Roses/Rose.md': '' }, './assets'],
		['attachments and another note', { ...NOTE_AND_ASSETS, 'Garden/Rose.md': '' }, './assets'],
		['a folder, if attachments are next to the note', NOTE_AND_ASSETS, './'],
		['a folder, if attachments are in the root of the vault', NOTE_AND_ASSETS, ''],
		['a note, if the folder note is next to the folder', { 'Garden.md': '', 'Garden/Rose.md': '' }, './assets', {
			storageLocation: 'parentFolder',
		}],
	])('is not set for a folder that contains %s', (_, contents, attachmentFolderPath, settings) => {
		expect(getMarks(contents, attachmentFolderPath, settings)).toEqual([]);
	});
});

describe('the folder overview', () => {
	/** Draws the code block of an overview, with an edit button next to it, as Obsidian does. */
	function createBlock(
		plugin: FolderNotesPlugin, source: string,
	): { close: () => void; editButtonEl: HTMLElement; el: HTMLElement } {
		const blockComponent = new Component();
		blockComponent.load();
		const containerEl = document.body.createDiv();
		const el = containerEl.createDiv();
		const editButtonEl = containerEl.createDiv('embed-actions').createDiv('edit-block-button');
		const processor = Plugin.fromOriginalType2__(plugin).markdownCodeBlockProcessors__.get('folder-overview')!;
		const context = {
			addChild: (child: Component): void => {
				blockComponent.addChild(child);
			},
			getSectionInfo: (): null => null,
			sourcePath: 'Garden/Garden.md',
		};
		void processor(source, el, context as unknown as MarkdownPostProcessorContext);
		return { close: () => blockComponent.unload(), editButtonEl, el };
	}

	// The in-memory page has no innerText, so what the overview writes to it stays a plain property.
	const getNames = (el: HTMLElement): string[] =>
		[...el.querySelectorAll('a')].map(({ innerText }) => innerText);

	it('lists the notes of the folder', async () => {
		const plugin = createPlugin(files);
		await start(plugin);

		const { el } = createBlock(plugin, 'folderPath: ""');

		await vi.waitFor(() => expect(getNames(el)).toContain('Rose'));
		expect(getNames(el)).not.toContain('Tools');
	});

	it('waits for the vault at startup', async () => {
		const plugin = createPlugin(files);
		await load(plugin);

		const { el } = createBlock(plugin, 'folderPath: ""');
		await settle();
		expect(getNames(el)).toEqual([]);

		finishLayout(plugin);
		await vi.waitFor(() => expect(getNames(el)).toContain('Rose'));
	});

	it('shows a notice if its settings cannot be read', async () => {
		const logError = vi.spyOn(console, 'error').mockReturnValue(undefined);
		const showNotice = vi.spyOn(Notice.prototype, 'constructor__');
		const plugin = createPlugin(files);
		await start(plugin);

		createBlock(plugin, 'folderPath: "Garden');

		expect(showNotice).toHaveBeenCalledWith(
			expect.stringContaining('Error creating folder overview'), undefined,
		);
		expect(logError).toHaveBeenCalledOnce();
	});

	it('opens its settings with the edit button, instead of the source', async () => {
		const open = vi.spyOn(Modal.prototype, 'open').mockReturnValue(undefined);
		const plugin = createPlugin(files);
		await start(plugin);
		const { editButtonEl, el } = createBlock(plugin, 'folderPath: "Yard"');
		const showSource = vi.fn();
		editButtonEl.addEventListener('click', showSource);
		await vi.waitFor(() => expect(getNames(el)).toContain('Tools'));
		// Another change of the overview must not make the button open a second dialog.
		el.createDiv();
		await settle();

		const event = click(editButtonEl);

		expect(open).toHaveBeenCalledOnce();
		const dialog = open.mock.contexts[0] as FolderOverviewSettings;
		expect(dialog).toBeInstanceOf(FolderOverviewSettings);
		expect(dialog.yaml.folderPath).toBe('Yard');
		expect(showSource).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(true);
	});

	it('does not open its settings with a click on it in a callout, which has no edit button', async () => {
		const open = vi.spyOn(Modal.prototype, 'open').mockReturnValue(undefined);
		const plugin = createPlugin(files);
		await start(plugin);
		const { editButtonEl, el } = createBlock(plugin, 'folderPath: ""');
		editButtonEl.parentElement!.remove();
		// A callout has a line break before its first block.
		el.before('\n');
		el.createDiv();
		await vi.waitFor(() => expect(getNames(el)).toContain('Rose'));
		await settle();

		const event = click(el);

		expect(open).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it('leaves the edit button alone after the block is closed', async () => {
		const open = vi.spyOn(Modal.prototype, 'open').mockReturnValue(undefined);
		const plugin = createPlugin(files);
		await start(plugin);
		const { close, editButtonEl, el } = createBlock(plugin, 'folderPath: ""');
		await vi.waitFor(() => expect(getNames(el)).toContain('Rose'));

		close();
		el.createDiv();
		await settle();
		click(editButtonEl);

		expect(open).not.toHaveBeenCalled();
	});

	it('is not drawn if the block is closed before the vault is ready', async () => {
		const plugin = createPlugin(files);
		await load(plugin);
		const { close, el } = createBlock(plugin, 'folderPath: ""');

		close();
		finishLayout(plugin);
		await settle();

		expect(el.childElementCount).toBe(0);
	});

	it('works without an edit button', async () => {
		const plugin = createPlugin(files);
		await start(plugin);
		const { editButtonEl, el } = createBlock(plugin, 'folderPath: ""');
		editButtonEl.remove();

		await vi.waitFor(() => expect(getNames(el)).toContain('Rose'));
	});

	it.each([true, false])('has settings in the sidebar, in one tab, with revealLeaf(): %s', async (
		hasRevealLeaf,
	) => {
		requireApiVersion.mockReturnValue(hasRevealLeaf);
		const plugin = createPlugin(files);
		await start(plugin);
		const { workspace } = plugin.app;
		const revealLeaf = vi.spyOn(workspace, 'revealLeaf');
		const setActiveLeaf = vi.spyOn(workspace, 'setActiveLeaf');

		await plugin.activateOverviewView();
		setActiveLeaf.mockClear();
		await plugin.activateOverviewView();

		const leaves = workspace.getLeavesOfType(FOLDER_OVERVIEW_VIEW);
		expect(leaves).toHaveLength(1);
		expect(leaves[0].getRoot()).toBe(workspace.rightSplit);
		if (hasRevealLeaf) {
			expect(revealLeaf.mock.calls).toEqual([[leaves[0]], [leaves[0]]]);
		} else {
			expect(revealLeaf).not.toHaveBeenCalled();
			expect(setActiveLeaf).toHaveBeenCalledExactlyOnceWith(leaves[0], { focus: true });
		}
	});
});

it('opening the folder overview does nothing if Obsidian has no sidebar for it', async () => {
	const plugin = createPlugin(files);
	await start(plugin);
	vi.spyOn(plugin.app.workspace, 'getRightLeaf').mockReturnValue(null);
	const revealLeaf = vi.spyOn(plugin.app.workspace, 'revealLeaf');

	await plugin.activateOverviewView();

	expect(revealLeaf).not.toHaveBeenCalled();
});

describe('changeFolderNameInPath', () => {
	it.each([['My garden', 'My garden'], [null, 'Garden']])('shows the title %s as %s', async (title, expected) => {
		const plugin = createPlugin(files);
		const garden = plugin.app.vault.getFolderByPath('Garden')!;
		garden.newName = title;
		const breadcrumb = createSpan({ text: 'Old title' });

		await plugin.changeFolderNameInPath(garden, breadcrumb);

		expect(breadcrumb.textContent).toBe(expected);
		expect(breadcrumb.getAttribute('old-name')).toBe('Garden');
		expect(breadcrumb.dataset.path).toBe('Garden');
	});
});

describe('updateAllBreadcrumbs', () => {
	it('leaves the path alone if titles are not shown there', () => {
		const plugin = createPlugin(files);
		plugin.settings.frontMatterTitle.path = false;
		plugin.app.vault.getFolderByPath('Garden')!.newName = 'My garden';
		const breadcrumb = document.body.createSpan({
			cls: 'view-header-breadcrumb', text: 'Garden', attr: { 'data-path': 'Garden' },
		});

		plugin.updateAllBreadcrumbs();

		expect(breadcrumb.textContent).toBe('Garden');
	});

	it('shows the names of the folders again when the titles are turned off', () => {
		const plugin = createPlugin(files);
		for (const path of ['Garden', 'Missing', null]) {
			document.body.createSpan({
				cls: 'view-header-breadcrumb', text: 'A title', attr: { 'old-name': 'Old', 'data-path': path },
			});
		}

		plugin.updateAllBreadcrumbs(true);

		const crumbs = [...document.querySelectorAll('.view-header-breadcrumb')];
		expect(crumbs.map((el) => [el.textContent, el.getAttribute('old-name')])).toEqual([
			['Garden', null], ['A title', 'Old'], ['A title', 'Old'],
		]);
	});

	it('shows the titles of the folders, and keeps their names', () => {
		const plugin = createPlugin(files);
		plugin.settings.frontMatterTitle.path = true;
		plugin.app.vault.getAllFolders(true).forEach((folder) => folder.newName = null);
		plugin.app.vault.getFolderByPath('Garden')!.newName = 'My garden';
		for (const path of ['Garden', 'Yard']) {
			document.body.createSpan({ cls: 'view-header-breadcrumb', text: path, attr: { 'data-path': path } });
		}

		plugin.updateAllBreadcrumbs();

		const crumbs = [...document.querySelectorAll('.view-header-breadcrumb')];
		expect(crumbs.map((el) => [el.textContent, el.getAttribute('old-name')]))
			.toEqual([['My garden', 'Garden'], ['Yard', 'Yard']]);
	});
});

describe('changeFolderNameInExplorer', () => {
	it.each([
		[{ enabled: true, explorer: true }, 'My garden', 'Garden'],
		[{ enabled: true, explorer: false }, 'Garden', null],
		[{ enabled: false, explorer: true }, 'Garden', null],
	])('with the settings %o shows %s', async (frontMatterTitle, name, oldName) => {
		const plugin = createPlugin(files);
		Object.assign(plugin.settings.frontMatterTitle, frontMatterTitle);
		const titleEl = createFileExplorer(plugin).getTitleEl('Garden');

		await plugin.changeFolderNameInExplorer(plugin.app.vault.getFolderByPath('Garden')!, 'My garden');

		expect([titleEl.textContent, titleEl.getAttribute('old-name')]).toEqual([name, oldName]);
	});

	it('leaves a folder alone whose name is not drawn yet', async () => {
		const plugin = createPlugin(files);
		const explorer = createFileExplorer(plugin);
		const rowEl = explorer.getTitleEl('Garden').parentElement!;
		rowEl.empty();

		await plugin.changeFolderNameInExplorer(plugin.app.vault.getFolderByPath('Garden')!, 'My garden');

		expect(rowEl.textContent).toBe('');
	});

	it.each([
		// How long the folder takes to appear, whether it is still wanted then, and whether it gets its title.
		[1200, true, true],
		[1200, false, false],
		[4000, true, false],
	])('waits for a folder that appears after %i ms and is wanted: %s', async (delay, isWanted, isRenamed) => {
		const plugin = createPlugin(files);
		Object.assign(plugin.settings.frontMatterTitle, { enabled: true, explorer: true });
		const explorer = createFileExplorer(plugin);
		const { fileItems } = plugin.activeFileExplorer.view;
		const { Garden: item } = fileItems;
		delete fileItems.Garden;
		vi.useFakeTimers();
		let canRetry = true;

		const folder = plugin.app.vault.getFolderByPath('Garden')!;
		void plugin.changeFolderNameInExplorer(folder, 'My garden', () => canRetry);
		await vi.advanceTimersByTimeAsync(delay);
		canRetry = isWanted;
		fileItems.Garden = item;
		await vi.advanceTimersByTimeAsync(5000);

		expect(explorer.getTitleEl('Garden').textContent).toBe(isRenamed ? 'My garden' : 'Garden');
	});
});
