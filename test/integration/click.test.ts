import type { Modifier } from 'obsidian';
import { describe, expect, it } from 'vitest';
import {
	applyTheme, changeSettings, click, clickCollapseIcon, clickFolder, createFiles, getActiveFile,
	getExplorerItem, getOpenFiles, getPaths, openFile, resetObsidianForEachTest, waitForNothing,
} from './obsidian';

resetObsidianForEachTest();

async function isCollapsed(folderPath: string): Promise<boolean | undefined> {
	return (await getExplorerItem(folderPath))?.isCollapsed;
}

describe('clicking a folder in the file explorer', () => {
	it('opens its folder note and leaves the folder collapsed', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await clickFolder('Garden');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
		await waitForNothing();
		expect(await isCollapsed('Garden')).toBe(true);
	});

	it('expands a folder without a folder note', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		await clickFolder('Garden');

		await expect.poll(() => isCollapsed('Garden')).toBe(false);
		expect(await getActiveFile()).toBeNull();
	});

	it('expands a folder with a folder note at its collapse icon', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await clickCollapseIcon('Garden');

		await expect.poll(() => isCollapsed('Garden')).toBe(false);
		expect(await getActiveFile()).toBeNull();
	});

	it('creates the folder note on Ctrl/Cmd + click', async () => {
		await createFiles({ 'Garden/Plants.md': '' });

		await clickFolder('Garden', ['Mod']);

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('creates the folder note on Alt + click if the settings say so', async () => {
		await changeSettings({ altKey: true, ctrlKey: false });
		await createFiles({ 'Garden/Plants.md': '' });

		await clickFolder('Garden', ['Alt']);

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('opens the folder note in a new tab on Ctrl/Cmd + click', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Plants.md': '' });
		await openFile('Plants.md');

		await clickFolder('Garden', ['Mod']);

		await expect.poll(getOpenFiles).toEqual(['Garden/Garden.md', 'Plants.md']);
	});

	it.each([
		{ modifier: 'Mod', name: 'Ctrl/Cmd', settings: { openByClick: false, openWithCtrl: true } },
		{ modifier: 'Alt', name: 'Alt', settings: { openByClick: false, openWithAlt: true } },
	] as const)('opens the folder note only on $name + click if the settings say so', async ({ modifier, settings }) => {
		await changeSettings(settings);
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });

		await clickFolder('Garden');
		await expect.poll(() => isCollapsed('Garden')).toBe(false);
		expect(await getActiveFile()).toBeNull();

		await clickFolder('Garden', [modifier]);
		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});
});

describe('clicking a folder in the path above a note', () => {
	const clickInPath = (text: string, modifiers: Modifier[] = []): Promise<void> =>
		click({ selector: '.mod-root .view-header-breadcrumb', text }, { modifiers });

	it('opens its folder note', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile('Garden/Plants.md');

		await clickInPath('Garden');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('opens its folder note if the theme shows the path in capital letters', async () => {
		await applyTheme('.view-header-breadcrumb { text-transform: uppercase; }');
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile('Garden/Plants.md');

		await clickInPath('Garden');

		await expect.poll(getActiveFile).toBe('Garden/Garden.md');
	});

	it('creates the folder note on Ctrl/Cmd + click', async () => {
		await createFiles({ 'Garden/Beds/Plants.md': '' });
		await openFile('Garden/Beds/Plants.md');

		await clickInPath('Beds', ['Mod']);

		await expect.poll(getActiveFile).toBe('Garden/Beds/Beds.md');
	});

	it('leaves a folder without a folder note to Obsidian', async () => {
		await createFiles({ 'Garden/Beds/Plants.md': '' });
		await openFile('Garden/Beds/Plants.md');

		await clickInPath('Beds');

		// Obsidian shows the folder in the file explorer.
		await expect.poll(() => getExplorerItem('Garden/Beds')).not.toBeNull();
		expect(await getActiveFile()).toBe('Garden/Beds/Plants.md');
		expect(await getPaths()).toEqual(['Garden/', 'Garden/Beds/', 'Garden/Beds/Plants.md']);
	});
});
