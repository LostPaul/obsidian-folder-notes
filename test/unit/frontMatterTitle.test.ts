import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TFolder } from 'obsidian';
import { FrontMatterTitlePluginHandler } from '../../src/events/FrontMatterTitle';
import type FolderNotesPlugin from '../../src/main';
import { createFileExplorer } from './createFileExplorer';
import { createPlugin } from './createPlugin';
import { enableFrontMatterTitle } from './enableFrontMatterTitle';

const LONG_MS = 20_000;

const files = {
	'Garden/Garden.md': '', 'Garden/Rose.md': '', 'Garden/Plants/Plants.md': '', 'Tools/Rake.md': '',
};

// The handler waits for the file explorer and for missing titles with timers.
beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

/** Lets everything finish that the handler is still waiting for. */
async function settle(): Promise<void> {
	await vi.advanceTimersByTimeAsync(LONG_MS);
}

function getTitles(explorer: ReturnType<typeof createFileExplorer>): (string | null)[] {
	return ['Garden', 'Garden/Plants', 'Tools'].map((path) => explorer.getTitleEl(path).textContent);
}

/** Shows a folder in the path above a note. */
function createBreadcrumb(path: string): HTMLElement {
	return document.body.createSpan({
		cls: 'view-header-breadcrumb', text: path.split('/').pop(), attr: { 'data-path': path },
	});
}

function getFolder(plugin: FolderNotesPlugin, path: string): TFolder {
	return plugin.app.vault.getFolderByPath(path)!;
}

describe('starting the Front Matter Title integration', () => {
	it('shows the titles in Obsidian 1.4.10, which has no Vault.getAllFolders()', async () => {
		const plugin = createPlugin(files);
		Object.assign(plugin.app.vault, { getAllFolders: undefined });
		enableFrontMatterTitle(plugin, {
			'Garden/Garden.md': 'My garden',
			'Garden/Plants/Plants.md': 'My plants',
			'Tools/Rake.md': 'My rake',
		});
		const explorer = createFileExplorer(plugin);

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(getTitles(explorer)).toEqual(['My garden', 'My plants', 'Tools']);
	});

	it('waits until Front Matter Title has loaded and read all files', async () => {
		const plugin = createPlugin(files);
		const steps: string[] = [];
		const { titles } = enableFrontMatterTitle(plugin, {}, {
			isPluginReady: () => false,
			awaitPlugin: async () => {
				steps.push('loaded');
			},
			isFeaturesReady: () => false,
			awaitFeatures: async () => {
				steps.push('read');
				titles['Garden/Garden.md'] = 'My garden';
			},
		});
		const explorer = createFileExplorer(plugin);

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(steps).toEqual(['loaded', 'read']);
		expect(getTitles(explorer)).toEqual(['My garden', 'Plants', 'Tools']);
	});

	it('shows the titles even if Front Matter Title fails to read some file', async () => {
		const plugin = createPlugin(files);
		const error = new Error('unreadable');
		enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' }, {
			isFeaturesReady: () => false,
			awaitFeatures: () => Promise.reject(error),
		});
		const warn = vi.spyOn(console, 'warn').mockReturnValue();
		const explorer = createFileExplorer(plugin);

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(warn).toHaveBeenCalledWith(expect.any(String), error);
		expect(getTitles(explorer)).toEqual(['My garden', 'Plants', 'Tools']);
	});

	it('waits for a file explorer that opens later', async () => {
		const plugin = createPlugin(files);
		enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' });
		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await vi.advanceTimersByTimeAsync(5000);

		const explorer = createFileExplorer(plugin);
		await settle();

		expect(getTitles(explorer)).toEqual(['My garden', 'Plants', 'Tools']);
	});

	it('shows the titles in the path above a note if the file explorer stays closed', async () => {
		const plugin = createPlugin(files);
		enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' });
		const breadcrumb = createBreadcrumb('Garden');

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(breadcrumb.textContent).toBe('My garden');
	});

	it('does nothing without a message if Front Matter Title is not installed', async () => {
		const plugin = createPlugin(files);
		enableFrontMatterTitle(plugin, {});
		Object.assign(plugin.app, { plugins: { getPlugin: () => null } });
		const logError = vi.spyOn(console, 'error').mockReturnValue();
		const explorer = createFileExplorer(plugin);

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(logError).not.toHaveBeenCalled();
		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
	});

	it('keeps the names if Front Matter Title offers nothing', async () => {
		const plugin = createPlugin(files);
		enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' }, { getApi: () => null });
		const logError = vi.spyOn(console, 'error').mockReturnValue();
		const explorer = createFileExplorer(plugin);

		const handler = new FrontMatterTitlePluginHandler(plugin);
		plugin.fmtpHandler = handler;
		await settle();

		expect(logError).not.toHaveBeenCalled();
		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
		expect(await handler.getNewFolderName(getFolder(plugin, 'Garden'))).toBeNull();
	});

	it('stops if it is turned off before Front Matter Title has loaded', async () => {
		const plugin = createPlugin(files);
		let finishLoading = (): void => undefined;
		const frontMatterTitle = enableFrontMatterTitle(plugin, { 'Garden/Garden.md': 'My garden' }, {
			isPluginReady: () => false,
			awaitPlugin: () => new Promise((resolve) => {
				finishLoading = resolve;
			}),
		});
		const explorer = createFileExplorer(plugin);
		const handler = new FrontMatterTitlePluginHandler(plugin);

		handler.deleteEvent();
		finishLoading();
		await settle();

		expect(frontMatterTitle.hasListeners()).toBe(false);
		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
	});

	it('logs why it could not start', async () => {
		const plugin = createPlugin(files);
		const error = new Error('broken');
		enableFrontMatterTitle(plugin, {}, {
			getApi: () => {
				throw error;
			},
		});
		const logError = vi.spyOn(console, 'error').mockReturnValue();

		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await settle();

		expect(logError).toHaveBeenCalledWith(expect.any(String), error);
	});
});

async function startIntegration(titles: Record<string, string>): Promise<{
	explorer: ReturnType<typeof createFileExplorer>;
	frontMatterTitle: ReturnType<typeof enableFrontMatterTitle>;
	handler: FrontMatterTitlePluginHandler;
	plugin: FolderNotesPlugin;
}> {
	const plugin = createPlugin(files);
	const frontMatterTitle = enableFrontMatterTitle(plugin, titles);
	const explorer = createFileExplorer(plugin);
	const handler = new FrontMatterTitlePluginHandler(plugin);
	plugin.fmtpHandler = handler;
	await settle();
	return { explorer, frontMatterTitle, handler, plugin };
}

describe('a title that changes', () => {
	it('is shown in the file explorer and in the path above a note', async () => {
		const { explorer, frontMatterTitle } = await startIntegration({ 'Garden/Garden.md': 'My garden' });
		const breadcrumb = createBreadcrumb('Garden');

		frontMatterTitle.titles['Garden/Garden.md'] = 'Our garden';
		frontMatterTitle.announce('Garden/Garden.md');
		await settle();

		expect(getTitles(explorer)).toEqual(['Our garden', 'Plants', 'Tools']);
		expect(breadcrumb.textContent).toBe('Our garden');
	});

	it('is ignored for a file that is no folder note', async () => {
		const { explorer, frontMatterTitle } = await startIntegration({});

		Object.assign(frontMatterTitle.titles, { 'Garden/Rose.md': 'My rose', 'Tools/Rake.md': 'My rake' });
		frontMatterTitle.announce('Garden/Rose.md');
		frontMatterTitle.announce('Tools/Rake.md');
		await settle();

		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
	});

	it.each([
		['a folder', 'Garden', '{{folder_name}}'],
		['a file that is gone', 'Garden/Tulip.md', '{{folder_name}}'],
		['a file whose name is no folder note name', 'Garden/Rose.md', '{{folder_name}} note'],
	])('is ignored for %s', async (_, path, folderNoteName) => {
		const { explorer, frontMatterTitle, handler, plugin } = await startIntegration({});
		plugin.settings.folderNoteName = folderNoteName;

		frontMatterTitle.titles[path] = 'My title';
		await handler.fmptUpdateFileName({ id: '', result: true, path, pathOnly: false }, true);
		await settle();

		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
	});

	it('stays while Front Matter Title has no title for a moment', async () => {
		const { explorer, frontMatterTitle } = await startIntegration({ 'Garden/Garden.md': 'My garden' });

		delete frontMatterTitle.titles['Garden/Garden.md'];
		frontMatterTitle.announce('Garden/Garden.md');
		await vi.advanceTimersByTimeAsync(500);
		expect(getTitles(explorer)[0]).toBe('My garden');

		frontMatterTitle.titles['Garden/Garden.md'] = 'Our garden';
		await settle();
		expect(getTitles(explorer)[0]).toBe('Our garden');
	});

	it('gives way to the name of the folder once it is removed', async () => {
		const { explorer, frontMatterTitle, handler, plugin } = await startIntegration(
			{ 'Garden/Garden.md': 'My garden' },
		);
		const garden = getFolder(plugin, 'Garden');
		expect(await handler.getNewFolderName(garden)).toBe('My garden');

		delete frontMatterTitle.titles['Garden/Garden.md'];
		frontMatterTitle.announce('Garden/Garden.md');
		await settle();

		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
		expect(await handler.getNewFolderName(garden)).toBeNull();
	});
});

describe('stopping the Front Matter Title integration', () => {
	it('shows the names of the folders again if the setting is turned off', async () => {
		const { explorer, handler, plugin } = await startIntegration({ 'Garden/Garden.md': 'My garden' });

		plugin.settings.frontMatterTitle.enabled = false;
		for (const { path } of plugin.app.vault.getFiles()) {
			void handler.fmptUpdateFileName({ id: '', result: false, path, pathOnly: false }, false);
		}
		await settle();

		expect(getTitles(explorer)).toEqual(['Garden', 'Plants', 'Tools']);
	});

	it('ignores every later change', async () => {
		const { explorer, frontMatterTitle, handler } = await startIntegration(
			{ 'Garden/Garden.md': 'My garden' },
		);

		void handler.fmptUpdateFileName(
			{ id: '', result: false, path: 'Garden/Garden.md', pathOnly: false }, false,
		);
		handler.deleteEvent();
		expect(frontMatterTitle.hasListeners()).toBe(false);
		frontMatterTitle.titles['Garden/Garden.md'] = 'Our garden';
		await handler.fmptUpdateFolderName(
			{ id: '', result: false, path: 'Garden', pathOnly: false }, false,
		);
		await settle();

		expect(getTitles(explorer)).toEqual(['My garden', 'Plants', 'Tools']);
	});

	it('leaves the file explorer to the instance that replaced it', async () => {
		const { explorer, handler, plugin } = await startIntegration({ 'Garden/Garden.md': 'My garden' });
		plugin.settings.frontMatterTitle.enabled = false;
		handler.deleteEvent();

		await handler.fmptUpdateFileName(
			{ id: '', result: false, path: 'Garden/Garden.md', pathOnly: false }, false,
		);
		await settle();

		expect(getTitles(explorer)[0]).toBe('My garden');
	});

	it('leaves the path above a note alone if the setting is turned off during an update', async () => {
		const { frontMatterTitle, handler, plugin } = await startIntegration(
			{ 'Garden/Garden.md': 'My garden' },
		);
		delete frontMatterTitle.titles['Garden/Garden.md'];
		const update = handler.updateAllFolderNames();
		await vi.advanceTimersByTimeAsync(100);

		plugin.settings.frontMatterTitle.enabled = false;
		const breadcrumb = createBreadcrumb('Garden');
		await settle();
		await update;

		expect(breadcrumb.textContent).toBe('Garden');
	});

	it('gives up on a title that is missing', async () => {
		const { explorer, frontMatterTitle, handler } = await startIntegration(
			{ 'Garden/Garden.md': 'My garden' },
		);
		delete frontMatterTitle.titles['Garden/Garden.md'];
		frontMatterTitle.announce('Garden/Garden.md');
		await vi.advanceTimersByTimeAsync(100);

		handler.deleteEvent();
		frontMatterTitle.titles['Garden/Garden.md'] = 'Our garden';
		await settle();

		expect(getTitles(explorer)[0]).toBe('My garden');
	});
});

describe('updating a single folder', () => {
	it('shows its title in the file explorer', async () => {
		const { explorer, handler } = await startIntegration({ 'Garden/Garden.md': 'My garden' });
		explorer.getTitleEl('Garden').textContent = 'Garden';

		await handler.fmptUpdateFolderName(
			{ id: '', result: false, path: 'Garden', pathOnly: false }, false,
		);

		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
	});

	it('shows its title in the path above a note alone if asked to', async () => {
		const { explorer, handler } = await startIntegration({ 'Garden/Garden.md': 'My garden' });
		explorer.getTitleEl('Garden').textContent = 'Garden';
		const breadcrumb = createBreadcrumb('Garden');

		await handler.fmptUpdateFolderName(
			{ id: '', result: false, path: 'Garden', pathOnly: true, breadcrumb }, false,
		);

		expect(breadcrumb.textContent).toBe('My garden');
		expect(explorer.getTitleEl('Garden').textContent).toBe('Garden');
	});

	it('keeps its title while Front Matter Title has none', async () => {
		const { explorer, frontMatterTitle, handler } = await startIntegration(
			{ 'Garden/Garden.md': 'My garden' },
		);
		delete frontMatterTitle.titles['Garden/Garden.md'];

		await handler.fmptUpdateFolderName(
			{ id: '', result: false, path: 'Garden', pathOnly: false }, false,
		);

		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
	});

	it.each([
		['a folder without a title', 'Garden/Plants', 'Plants'],
		['a folder without a folder note', 'Tools', 'Tools'],
	])('keeps the name of %s', async (_, path, name) => {
		const { explorer, handler } = await startIntegration({ 'Tools/Rake.md': 'My rake' });

		await handler.fmptUpdateFolderName({ id: '', result: false, path, pathOnly: false }, false);

		expect(explorer.getTitleEl(path).textContent).toBe(name);
	});

	it('leaves the folder of a file alone', async () => {
		const { explorer, handler } = await startIntegration({ 'Garden/Garden.md': 'My garden' });
		explorer.getTitleEl('Garden').textContent = 'Garden';

		await handler.fmptUpdateFolderName(
			{ id: '', result: false, path: 'Garden/Garden.md', pathOnly: false }, false,
		);

		expect(explorer.getTitleEl('Garden').textContent).toBe('Garden');
	});
});

describe('asking for a title', () => {
	it('gives the title of a file, and of a folder by its folder note', async () => {
		const { handler, plugin, frontMatterTitle } = await startIntegration({ 'Tools/Rake.md': 'My rake' });
		// Not announced, so the handler has not kept it.
		frontMatterTitle.titles['Garden/Garden.md'] = 'My garden';
		const rake = plugin.app.vault.getFileByPath('Tools/Rake.md')!;

		expect(await handler.getNewFileName(rake)).toBe('My rake');
		expect(await handler.getNewFolderName(getFolder(plugin, 'Garden'))).toBe('My garden');
		expect(await handler.getNewFolderName(getFolder(plugin, 'Tools'))).toBeNull();
	});
});
