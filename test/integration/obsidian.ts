import type * as NodeFs from 'node:fs';
import type { FileSystemAdapter, Modifier, WorkspaceLeaf } from 'obsidian';
import { afterEach, beforeEach } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import type FolderNotesPlugin from '../../src/main';
import type { FolderNotesSettings } from '../../src/settings/SettingsTab';

/*
 * What the tests do in Obsidian and see there. The callbacks run inside Obsidian, so they can't use anything from
 * this file except `input`. They also run in the oldest Obsidian that the plugin supports, so they can only use
 * what that version has.
 */

export const vaultPath = getTemporaryVault().path;

interface Target {
	/** Of all elements that match and can be seen, the last one is taken: the top dialog or menu. */
	selector: string;
	/** The whole text of the element. */
	text?: string;
	/** The name of the setting that the element is in. */
	setting?: string;
}

interface ClickOptions {
	button?: 'left' | 'right';
	modifiers?: Modifier[];
}

/** Starts each test of the file with an empty vault and with the plugin as it is after its installation. */
export function resetObsidianForEachTest(): void {
	beforeEach(async () => {
		await evalInObsidian({
			vaultPath,
			callback: ({ app }) => {
				// The menus of the operating system can't be clicked, and its trash is not for tests.
				app.vault.setConfig('nativeMenus', false);
				app.vault.setConfig('trashOption', 'local');
				app.vault.setConfig('showViewHeader', true);
				app.workspace.leftSplit.expand();
			},
		});
	});

	afterEach(async () => {
		await evalInObsidian({
			vaultPath,
			callback: async ({ app }) => {
				const leaves: WorkspaceLeaf[] = [];
				app.workspace.iterateRootLeaves((leaf) => { leaves.push(leaf); });
				leaves.forEach((leaf) => leaf.detach());
				app.setting.close();
				document.querySelectorAll<HTMLElement>('.modal-bg, .notice').forEach((element) => element.click());
				document.querySelectorAll('.test-theme').forEach((element) => element.remove());

				await app.plugins.disablePlugin('folder-notes');
				for (const file of [...app.vault.getRoot().children]) await app.vault.delete(file, true);
				const { adapter, configDir } = app.vault;
				const settingsPath = `${configDir}/plugins/folder-notes/data.json`;
				if (await adapter.exists(settingsPath)) await adapter.remove(settingsPath);
				await app.plugins.enablePlugin('folder-notes');
			},
		});
	});
}

/** Creates the files and their folders. A path that ends with a slash is an empty folder. */
export async function createFiles(files: Record<string, string>): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { files },
		callback: async ({ app, files: contents }) => {
			for (const [path, content] of Object.entries(contents)) {
				const folderPath = path.slice(0, Math.max(path.lastIndexOf('/'), 0));
				if (folderPath && !app.vault.getAbstractFileByPath(folderPath)) {
					await app.vault.createFolder(folderPath);
				}
				if (!path.endsWith('/')) await app.vault.create(path, content);
			}
		},
	});
}

/** Creates the files and their folders on disk, as another program does. */
export async function createFilesOnDisk(files: Record<string, string>): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { files },
		callback: ({ app, files: contents }) => {
			const fs = window.require('fs') as typeof NodeFs;
			for (const [path, content] of Object.entries(contents)) {
				const fullPath = (app.vault.adapter as FileSystemAdapter).getFullPath(path);
				fs.mkdirSync(fullPath.replace(/[\\/][^\\/]*$/, ''), { recursive: true });
				fs.writeFileSync(fullPath, content);
			}
		},
	});
}

/** The texts of the notices that are shown. */
export async function getNotices(): Promise<string[]> {
	return evalInObsidian({
		vaultPath,
		callback: () => Array.from(document.querySelectorAll('.notice'), (notice) => notice.textContent ?? ''),
	});
}

/** The paths of all files and folders. The path of a folder ends with a slash. */
export async function getPaths(): Promise<string[]> {
	return evalInObsidian({
		vaultPath,
		callback: ({ app }) => app.vault.getAllLoadedFiles()
			.filter((file) => file !== app.vault.getRoot())
			.map((file) => 'children' in file ? `${file.path}/` : file.path)
			.sort(),
	});
}

/** Changes how Obsidian looks until the end of the test, as a theme does. */
export async function applyTheme(css: string): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { css },
		callback: ({ css: text }) => {
			document.head.createEl('style', { cls: 'test-theme', text });
		},
	});
}

export async function renameFile(path: string, newPath: string): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { path, newPath },
		callback: async ({ app, path: from, newPath: to }) => {
			await app.fileManager.renameFile(app.vault.getAbstractFileByPath(from)!, to);
		},
	});
}

export async function openFile(path: string): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { path },
		callback: async ({ app, path: linktext }) => {
			await app.workspace.openLinkText(linktext, '', false);
		},
	});
}

export async function getActiveFile(): Promise<string | null> {
	return evalInObsidian({
		vaultPath,
		callback: ({ app }) => app.workspace.getActiveFile()?.path ?? null,
	});
}

/** The files that are open in the tabs. */
export async function getOpenFiles(): Promise<string[]> {
	return evalInObsidian({
		vaultPath,
		callback: ({ app }) => {
			const paths: string[] = [];
			app.workspace.iterateRootLeaves((leaf) => {
				const { file } = leaf.getViewState().state ?? {};
				if (file) paths.push(file as string);
			});
			return paths.sort();
		},
	});
}

/** Changes settings the short way. How a user changes them is the subject of settings.test.ts. */
export async function changeSettings(settings: Partial<FolderNotesSettings>): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { settings },
		callback: async ({ app, settings: changes }) => {
			const plugin = app.plugins.getPlugin('folder-notes') as unknown as FolderNotesPlugin;
			Object.assign(plugin.settings, changes);
			plugin.addSettingCssClasses();
			await plugin.saveSettings(true);
		},
	});
}

export async function click(target: Target, { button = 'left', modifiers = [] }: ClickOptions = {}): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { ...target, button, modifiers },
		callback: async ({ lib, selector, text, setting, button: mouseButton, modifiers: keys }) => {
			const PAINT_MS = 500;
			const getSettingName = (element: HTMLElement): string | null | undefined =>
				element.closest('.setting-item')?.querySelector('.setting-item-name')?.textContent;
			const findElement = (): HTMLElement | undefined =>
				Array.from(activeDocument.querySelectorAll<HTMLElement>(selector)).filter((element) =>
					element.offsetHeight > 0
					&& (text === undefined || element.textContent === text)
					&& (setting === undefined || getSettingName(element) === setting)).pop();
			let element: HTMLElement | undefined;
			let foundAt = 0;
			await lib.waitUntil({
				message: `there is no ${[selector, text, setting].filter(Boolean).join(' ')}`,
				// Chromium drops a click on an element that it hasn't painted yet.
				predicate: () => {
					const found = findElement();
					if (found !== element) {
						element = found;
						foundAt = Date.now();
					}
					return element !== undefined && Date.now() - foundAt >= PAINT_MS;
				},
			});
			if (!element) return;
			element.scrollIntoView({ block: 'nearest' });
			await lib.clickElement({ element, button: mouseButton, modifiers: keys });
		},
	});
}

export async function clickButton(text: string): Promise<void> {
	await click({ selector: '.modal button', text });
}

export async function pressKey(key: string, modifiers: Modifier[] = []): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { key, modifiers },
		callback: ({ lib, key: name, modifiers: keys }) => lib.pressKey({ key: name, modifiers: keys }),
	});
}

/** Waits until a field has the focus, and replaces its text. */
export async function typeInField(text: string): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { text },
		callback: async ({ lib, text: typedText }) => {
			// Obsidian makes a new folder first and starts to edit its name a moment later.
			await lib.waitUntil({
				message: 'no field has the focus',
				predicate: () => {
					const element = activeDocument.activeElement as HTMLElement | null;
					if (!element) return false;
					return element.instanceOf(HTMLInputElement) || element.isContentEditable;
				},
			});
			const field = activeDocument.activeElement;
			// The name of a new folder is no input, and is selected already.
			if (field?.instanceOf(HTMLInputElement)) field.select();
			return lib.commitComposition({ text: typedText });
		},
	});
}

export async function selectAllInEditor(): Promise<void> {
	await evalInObsidian({
		vaultPath,
		callback: ({ app }) => {
			const { editor } = app.workspace.activeEditor!;
			editor!.setSelection({ line: 0, ch: 0 }, { line: editor!.lastLine(), ch: Infinity });
		},
	});
}

export async function getEditorText(): Promise<string | undefined> {
	return evalInObsidian({
		vaultPath,
		callback: ({ app }) => app.workspace.activeEditor?.editor?.getValue(),
	});
}

/** Waits long enough to see that nothing happens. */
export async function waitForNothing(): Promise<void> {
	const SETTLE_MS = 500;
	await new Promise((resolve) => { setTimeout(resolve, SETTLE_MS); });
}

export async function clickFolder(folderPath: string, modifiers: Modifier[] = []): Promise<void> {
	await click({ selector: `.nav-folder-title[data-path="${folderPath}"] .nav-folder-title-content` }, { modifiers });
}

export async function clickCollapseIcon(folderPath: string): Promise<void> {
	await click({ selector: `.nav-folder-title[data-path="${folderPath}"] .collapse-icon` });
}

/** Right-clicks the file or folder in the file explorer and chooses the items, one in the menu of the other. */
export async function chooseInMenu(path: string, ...titles: string[]): Promise<void> {
	await click({ selector: `.nav-files-container [data-path="${path}"]` }, { button: 'right' });
	for (const text of titles) await click({ selector: '.menu .menu-item-title', text });
}

/** Opens the settings of the plugin on the page, which was a tab before Obsidian 1.13. */
export async function openSettings(page: string, oldTab = page): Promise<void> {
	const hasTabs = await evalInObsidian({
		vaultPath,
		callback: async ({ lib }) => {
			await lib.openSettingsTab({ tabId: 'folder-notes' });
			return activeDocument.querySelector('.fn-settings-tab') !== null;
		},
	});
	if (hasTabs) {
		await click({ selector: '.fn-settings-tab-name', text: oldTab });
	} else {
		await click({ selector: '.setting-item-name', text: page });
	}
}

export async function closeSettings(): Promise<void> {
	await evalInObsidian({ vaultPath, callback: ({ app }) => app.setting.close() });
}

/** Chooses the option of a dropdown. Its list is outside of the page and can't be clicked, so this goes by keys. */
export async function chooseOption(setting: string, option: string): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { setting, option },
		callback: async ({ lib, setting: name, option: text }) => {
			const PAINT_MS = 500;
			// The settings are drawn again after a change, so look for the dropdown each time.
			const findDropdown = (): HTMLSelectElement | undefined =>
				Array.from(activeDocument.querySelectorAll('select')).find((select) =>
					select.closest('.setting-item')?.querySelector('.setting-item-name')?.textContent === name);
			await lib.waitUntil({
				message: `there is no dropdown ${name}`,
				predicate: () => findDropdown() !== undefined,
			});
			await new Promise((resolve) => { window.setTimeout(resolve, PAINT_MS); });
			await lib.waitUntil({
				intervalInMilliseconds: PAINT_MS,
				message: `${text} was not chosen`,
				predicate: async () => {
					if (findDropdown()?.selectedOptions[0].text === text) return true;
					findDropdown()?.focus();
					// The first letter goes to the next option that starts with it. An arrow key doesn't always arrive:
					// in Obsidian 1.4.10 the file explorer takes it if it was active before the settings.
					await lib.pressKey({ key: text[0] });
					return false;
				},
			});
		},
	});
}

/** Opens the dialog of a setting, which below Obsidian 1.13 has a button for it. */
export async function openSettingDialog(setting: string): Promise<void> {
	await click({ selector: '.setting-item-name, .setting-item button', setting });
}

/** The settings as they are in the data.json of the plugin. */
export async function getSavedSettings(): Promise<FolderNotesSettings> {
	return evalInObsidian({
		vaultPath,
		callback: ({ app }) => app.plugins.getPlugin('folder-notes')!.loadData() as Promise<FolderNotesSettings>,
	});
}

export async function setPluginEnabled(isEnabled: boolean): Promise<void> {
	await evalInObsidian({
		vaultPath,
		input: { isEnabled },
		callback: async ({ app, isEnabled: shouldEnable }) => {
			if (shouldEnable) await app.plugins.enablePlugin('folder-notes');
			else await app.plugins.disablePlugin('folder-notes');
		},
	});
}

/** Whether the app has the core plugin. Bases came after the oldest version that this plugin supports. */
export async function hasCorePlugin(id: string): Promise<boolean> {
	return evalInObsidian({
		vaultPath,
		input: { id },
		callback: ({ app, id: pluginId }) => pluginId in app.internalPlugins.plugins,
	});
}

/** Runs the command from the command palette. */
export async function runCommand(name: string): Promise<void> {
	await pressKey('p', ['Mod']);
	await evalInObsidian({
		vaultPath,
		callback: ({ lib }) => lib.waitUntil({
			message: 'the command palette did not open',
			predicate: () => activeDocument.activeElement?.hasClass('prompt-input') ?? false,
		}),
	});
	await typeInField(`Folder notes: ${name}`);
	await click({ selector: '.suggestion-item.is-selected' });
}

interface ExplorerItem {
	isCollapsed: boolean;
	isUnderlined: boolean;
}

/** What the file explorer shows for a file or folder, or null if it doesn't show it. */
export async function getExplorerItem(path: string): Promise<ExplorerItem | null> {
	return evalInObsidian({
		vaultPath,
		input: { path },
		callback: ({ path: itemPath }) => {
			const title = document.querySelector<HTMLElement>(`.nav-files-container [data-path="${itemPath}"]`);
			if (!title?.offsetHeight) return null;
			const name = title.querySelector('.nav-folder-title-content, .nav-file-title-content')!;
			return {
				isCollapsed: title.parentElement!.hasClass('is-collapsed'),
				isUnderlined: getComputedStyle(name).textDecorationLine === 'underline',
			};
		},
	});
}

