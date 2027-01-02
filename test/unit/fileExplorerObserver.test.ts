import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'obsidian';
import { FrontMatterTitlePluginHandler } from '../../src/events/FrontMatterTitle';
import {
	registerFileExplorerObserver, unregisterFileExplorerObserver,
} from '../../src/events/MutationObserver';
import type FolderNotesPlugin from '../../src/main';
import { createFileExplorer, createFolderEl } from './createFileExplorer';
import { createPlugin } from './createPlugin';
import { enableFrontMatterTitle } from './enableFrontMatterTitle';

const files = { 'Garden/Garden.md': '', 'Garden/Plants/Plants.md': '', 'Tools/Rake.md': '' };

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	unregisterFileExplorerObserver();
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

function createObservingPlugin(...args: Parameters<typeof createPlugin>): {
	explorer: ReturnType<typeof createFileExplorer>;
	plugin: FolderNotesPlugin;
} {
	const plugin = createPlugin(...args);
	Object.assign(plugin.app.workspace, { getActiveFileView: () => null });
	const explorer = createFileExplorer(plugin);
	plugin.app.workspace.layoutReady = true;
	registerFileExplorerObserver(plugin);
	return { explorer, plugin };
}

/** Lets the observer see the changes, without the check of all titles that follows later. */
async function flush(): Promise<void> {
	await vi.advanceTimersByTimeAsync(0);
}

function getTitleEl(folderEl: HTMLElement): HTMLElement {
	return folderEl.querySelector<HTMLElement>('.nav-folder-title-content')!;
}

function hover(titleEl: HTMLElement, modifiers: MouseEventInit = {}): void {
	titleEl.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, ...modifiers }));
}

describe('the marks in the file explorer', () => {
	it('are set at startup', async () => {
		const { explorer } = createObservingPlugin(files);
		await flush();

		expect(explorer.getClasses('Garden')).toContain('has-folder-note');
		expect(explorer.getClasses('Tools')).not.toContain('has-folder-note');
	});

	it('are set for a folder that appears when its parent is expanded', async () => {
		const { explorer } = createObservingPlugin(files);
		await flush();
		// Obsidian creates new elements for the children.
		explorer.containerEl.querySelector('[data-path="Garden/Plants"]')!.parentElement!.remove();

		const plantsEl = createFolderEl('Garden/Plants');
		explorer.getTitleEl('Garden').closest('.nav-folder')!.append(plantsEl);
		await flush();

		expect([...plantsEl.firstElementChild!.classList]).toContain('has-folder-note');
	});

	it('are set for a folder that gets its path only after it was added', async () => {
		const { explorer } = createObservingPlugin(files);
		await flush();
		const gardenEl = createFolderEl('Garden');
		gardenEl.firstElementChild!.removeAttribute('data-path');
		explorer.containerEl.replaceChildren(gardenEl);
		await flush();

		gardenEl.firstElementChild!.setAttribute('data-path', 'Garden');
		await vi.advanceTimersByTimeAsync(100);

		expect([...gardenEl.firstElementChild!.classList]).toContain('has-folder-note');
	});

	it('are not set for such a folder once the plugin is turned off', async () => {
		const { explorer } = createObservingPlugin(files);
		await flush();
		const gardenEl = createFolderEl('Garden');
		gardenEl.firstElementChild!.removeAttribute('data-path');
		explorer.containerEl.replaceChildren(gardenEl);
		await flush();

		unregisterFileExplorerObserver();
		gardenEl.firstElementChild!.setAttribute('data-path', 'Garden');
		await vi.advanceTimersByTimeAsync(100);

		expect([...gardenEl.firstElementChild!.classList]).not.toContain('has-folder-note');
	});

	it('are set at startup also if the first folders have no path yet', async () => {
		const plugin = createPlugin(files);
		Object.assign(plugin.app.workspace, { getActiveFileView: () => null });
		const explorer = createFileExplorer(plugin);
		const gardenEl = createFolderEl('Garden');
		gardenEl.firstElementChild!.removeAttribute('data-path');
		explorer.containerEl.prepend(createDiv('nav-folder-title-content'), gardenEl);
		plugin.app.workspace.layoutReady = true;
		registerFileExplorerObserver(plugin);
		await flush();
		expect(explorer.getClasses('Garden/Plants')).toContain('has-folder-note');

		gardenEl.firstElementChild!.setAttribute('data-path', 'Garden');
		plugin.app.workspace.trigger('layout-change');
		await flush();

		expect([...gardenEl.firstElementChild!.classList]).toContain('has-folder-note');
	});

	it('are set if the open view has no header', async () => {
		const { plugin } = createObservingPlugin(files);
		await flush();
		Object.assign(plugin.app.workspace, {
			getActiveFileView: () => ({ containerEl: createDiv(), file: null }),
		});

		const reopened = createFileExplorer(plugin);
		plugin.app.workspace.trigger('layout-change');
		await flush();

		expect(reopened.getClasses('Garden')).toContain('has-folder-note');
	});

	it('are set again if Obsidian replaces the title of a folder', async () => {
		const { explorer } = createObservingPlugin(files);
		await flush();
		const selfEl = explorer.getTitleEl('Garden').parentElement!;

		selfEl.classList.remove('has-folder-note');
		selfEl.append(createSpan('icon'));
		await flush();

		expect([...selfEl.classList]).toContain('has-folder-note');
	});

	it('are set in a file explorer that is opened again', async () => {
		const { plugin } = createObservingPlugin(files);
		await flush();

		const reopened = createFileExplorer(plugin);
		plugin.app.workspace.trigger('layout-change');
		await flush();

		expect(reopened.getClasses('Garden')).toContain('has-folder-note');
	});
});

describe('hovering over a folder', () => {
	function watchPreviews(plugin: FolderNotesPlugin): string[] {
		const previews: string[] = [];
		plugin.app.workspace.on('hover-link' as 'quit', ((link: { sourcePath: string }) => {
			previews.push(link.sourcePath);
		}) as never);
		return previews;
	}

	it('previews its folder note if Ctrl is held', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);

		hover(explorer.getTitleEl('Garden'), { ctrlKey: true });

		expect(previews).toEqual(['Garden/Garden.md']);
		expect(plugin.hoverLinkTriggered).toBe(true);
	});

	it('remembers the folder without Ctrl, until the pointer leaves', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);
		const titleEl = explorer.getTitleEl('Garden');

		hover(titleEl);
		expect(previews).toEqual([]);
		expect(plugin.hoveredElement).toBe(titleEl);

		titleEl.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
		expect(plugin.hoveredElement).toBeNull();
		expect(plugin.mouseEvent).toBeNull();
		expect(plugin.hoverLinkTriggered).toBe(false);
	});

	it('previews nothing for a folder without a folder note', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);

		hover(explorer.getTitleEl('Tools'), { ctrlKey: true });

		expect(previews).toEqual([]);
	});

	it('previews the folder note from a folder overview inside a note too, once per hover', async () => {
		const { plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);

		const overviewEl = document.body.createDiv();
		const gardenEl = overviewEl.appendChild(createFolderEl('Garden'));
		await flush();
		hover(getTitleEl(gardenEl), { ctrlKey: true });
		expect(previews).toEqual(['Garden/Garden.md']);

		plugin.app.workspace.trigger('layout-change');
		await flush();
		hover(getTitleEl(gardenEl), { ctrlKey: true });
		expect(previews).toEqual(['Garden/Garden.md', 'Garden/Garden.md']);
	});

	it('previews the folder note once the pointer leaves an icon for the name', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);
		const titleEl = explorer.getTitleEl('Garden');
		const iconEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		titleEl.prepend(iconEl);

		iconEl.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, ctrlKey: true }));
		expect(previews).toEqual([]);

		hover(titleEl, { ctrlKey: true });
		expect(previews).toEqual(['Garden/Garden.md']);
	});

	it('works for a name that Obsidian replaces', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		await flush();
		const previews = watchPreviews(plugin);

		const titleEl = createDiv({ cls: 'nav-folder-title-content', text: 'Garden' });
		explorer.getTitleEl('Garden').replaceWith(titleEl);
		await flush();
		hover(titleEl, { ctrlKey: true });

		expect(previews).toEqual(['Garden/Garden.md']);
	});

	it('works for an element that Obsidian took out and put back', async () => {
		const { explorer, plugin } = createObservingPlugin(files);
		const folderEl = explorer.getTitleEl('Garden').closest('.nav-folder')!;
		// Out again before the plugin was done with it.
		folderEl.remove();
		await flush();
		const previews = watchPreviews(plugin);

		explorer.containerEl.append(folderEl);
		await flush();
		hover(explorer.getTitleEl('Garden'), { ctrlKey: true });

		expect(previews).toEqual(['Garden/Garden.md']);
	});

	it('does nothing on a phone where folder notes do not open on a tap', async () => {
		vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
		const { explorer, plugin } = createObservingPlugin(files, { disableOpenFolderNoteOnClick: true });
		await flush();

		hover(explorer.getTitleEl('Garden'));

		expect(plugin.hoveredElement).toBeNull();
	});
});

describe('the titles of Front Matter Title', () => {
	async function createTitledPlugin(): Promise<{
		explorer: ReturnType<typeof createFileExplorer>;
		plugin: FolderNotesPlugin;
		titles: Record<string, string>;
	}> {
		const { explorer, plugin } = createObservingPlugin(files);
		const { titles } = enableFrontMatterTitle(plugin, {
			'Garden/Garden.md': 'My garden', 'Garden/Plants/Plants.md': 'My plants',
		});
		plugin.fmtpHandler = new FrontMatterTitlePluginHandler(plugin);
		await vi.advanceTimersByTimeAsync(1000);
		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
		return { explorer, plugin, titles };
	}

	it.each([
		['the text', (titleEl: HTMLElement): void => {
			(titleEl.firstChild as Text).data = 'Garden';
		}],
		['the element that holds the text', (titleEl: HTMLElement): void => {
			titleEl.textContent = 'Garden';
		}],
	])('come back if Obsidian rewrites %s', async (_, rewrite) => {
		const { explorer } = await createTitledPlugin();

		rewrite(explorer.getTitleEl('Garden'));
		await flush();

		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
	});

	it('do not overwrite the folder name while it is being renamed in the file explorer', async () => {
		const { explorer } = await createTitledPlugin();
		const titleEl = explorer.getTitleEl('Garden');

		// Obsidian shows the actual folder name and makes it editable to start a rename.
		titleEl.textContent = 'Garden';
		titleEl.setAttribute('contenteditable', 'true');
		await flush();
		expect(titleEl.textContent).toBe('Garden');

		(titleEl.firstChild as Text).data = 'Gardens';
		await vi.advanceTimersByTimeAsync(1000);
		expect(titleEl.textContent).toBe('Gardens');

		// Cancelling the rename ends editing and shows the original folder name.
		titleEl.removeAttribute('contenteditable');
		titleEl.textContent = 'Garden';
		await flush();
		expect(titleEl.textContent).toBe('My garden');
	});

	it('come back in a file explorer that was opened again', async () => {
		const { plugin } = await createTitledPlugin();
		const reopened = createFileExplorer(plugin);
		plugin.app.workspace.trigger('layout-change');
		await flush();
		expect(reopened.getTitleEl('Garden').textContent).toBe('My garden');

		(reopened.getTitleEl('Garden').firstChild as Text).data = 'Garden';
		await flush();

		expect(reopened.getTitleEl('Garden').textContent).toBe('My garden');
	});

	it('are shown for a folder that appears later', async () => {
		const { explorer } = await createTitledPlugin();
		const oldTitleEl = explorer.getTitleEl('Garden/Plants');

		oldTitleEl.replaceWith(createDiv({ cls: 'nav-folder-title-content', text: 'Plants' }));
		await flush();

		expect(explorer.getTitleEl('Garden/Plants').textContent).toBe('My plants');
	});

	it('come back later if Front Matter Title had none at first', async () => {
		const { explorer, titles } = await createTitledPlugin();
		delete titles['Garden/Garden.md'];
		explorer.getTitleEl('Garden').textContent = 'Garden';
		await flush();
		expect(explorer.getTitleEl('Garden').textContent).toBe('Garden');

		titles['Garden/Garden.md'] = 'My garden';
		// A second change, which must not cancel the check for good.
		explorer.getTitleEl('Tools').textContent = 'Tools';
		await vi.advanceTimersByTimeAsync(1000);

		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
	});

	it('come back also if one folder has no path', async () => {
		const { explorer, plugin, titles } = await createTitledPlugin();
		const brokenEl = createFolderEl('Broken');
		brokenEl.firstElementChild!.removeAttribute('data-path');
		explorer.containerEl.prepend(brokenEl);
		delete titles['Garden/Garden.md'];
		explorer.getTitleEl('Garden').textContent = 'Garden';
		await flush();

		titles['Garden/Garden.md'] = 'My garden';
		const update = vi.spyOn(plugin.fmtpHandler!, 'fmptUpdateFolderName');
		await vi.advanceTimersByTimeAsync(1000);

		expect(explorer.getTitleEl('Garden').textContent).toBe('My garden');
		expect(new Set(update.mock.calls.map(([data]) => (data as { path: string }).path)))
			.toEqual(new Set(['Garden', 'Garden/Plants', 'Tools']));
	});

	it.each([
		['after a change in a folder overview inside a note', (_, overviewEl): void => {
			overviewEl.querySelector('.nav-folder-title')!.append(createSpan('icon'));
		}],
		['once the file explorer is gone', (explorerEl): void => {
			explorerEl.querySelector('.nav-folder-title')!.append(createSpan('icon'));
			explorerEl.remove();
		}],
	] as [string, (explorerEl: HTMLElement, overviewEl: HTMLElement) => void][])(
		'are not checked in the whole file explorer %s', async (_, change) => {
			const { explorer, plugin } = await createTitledPlugin();
			const overviewEl = document.body.createDiv();
			overviewEl.append(createFolderEl('Garden'));
			await vi.advanceTimersByTimeAsync(1000);

			change(explorer.containerEl, overviewEl);
			await flush();
			const update = vi.spyOn(plugin.fmtpHandler!, 'fmptUpdateFolderName');
			await vi.advanceTimersByTimeAsync(1000);

			expect(update).not.toHaveBeenCalled();
		},
	);

	it.each([
		['the plugin is unloaded', (): void => unregisterFileExplorerObserver()],
		['the setting is turned off', (plugin: FolderNotesPlugin): void => {
			plugin.settings.frontMatterTitle.enabled = false;
		}],
	])('do not come back once %s', async (_, stop) => {
		const { explorer, plugin, titles } = await createTitledPlugin();
		delete titles['Garden/Garden.md'];
		explorer.getTitleEl('Garden').textContent = 'Garden';
		await flush();
		titles['Garden/Garden.md'] = 'My garden';

		stop(plugin);
		await vi.advanceTimersByTimeAsync(1000);

		expect(explorer.getTitleEl('Garden').textContent).toBe('Garden');
	});
});
