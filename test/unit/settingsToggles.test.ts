import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FolderNotesSettings } from '../../src/settings/SettingsTab';
import { createPlugin } from './createPlugin';
import { openSettings, type SettingsVersion } from './openSettings';

const { requireApiVersion } = vi.hoisted(() => ({ requireApiVersion: vi.fn() }));
vi.mock('obsidian', async (importOriginal) => ({
	...await importOriginal<object>(), requireApiVersion,
}));

interface Toggle {
	name: string;
	/** The setting that is saved. With a `!` the toggle shows the opposite of it. */
	key: string;
	/** The class of the page while the toggle is on, or off if there is a `!`. */
	cls?: string;
}

/** The toggles on each page of the settings below 1.13. Obsidian 1.13 has the same ones, on other pages. */
const TOGGLES: Record<string, Toggle[]> = {
	general: [
		{ name: 'Display folder name in tab title', key: 'tabManagerEnabled' },
		{ name: 'Delete folder notes when deleting the folder', key: 'syncDelete' },
		{ name: 'Move folder notes when moving the folder', key: 'syncMove' },
		{ name: 'Confirm folder note deletion', key: 'showDeleteConfirmation' },
		{ name: 'Open folder note in a new tab by default', key: 'openInNewTab' },
		{ name: 'Focus existing tab instead of creating a new one', key: 'focusExistingTab' },
		{ name: 'Sync folder name', key: 'syncFolderName' },
		{ name: 'Auto-create on folder creation', key: 'autoCreate' },
		{ name: 'Auto-open after creation', key: 'autoCreateFocusFiles' },
		{ name: 'Auto-create for attachment folders', key: 'autoCreateForAttachmentFolder' },
		{ name: 'Auto-create when creating notes', key: 'autoCreateForFiles' },
	],
	file_explorer: [
		{ name: 'Hide folder note', key: 'hideFolderNote', cls: 'hide-folder-note' },
		{ name: 'Disable click-to-open folder note on mobile', key: 'disableOpenFolderNoteOnClick' },
		{
			name: 'Open folder notes by only clicking directly on the folder name',
			key: '!stopWhitespaceCollapsing', cls: '!fn-whitespace-stop-collapsing',
		},
		{ name: 'Disable folder collapsing', key: '!enableCollapsing' },
		{ name: 'Use submenus', key: 'useSubmenus' },
		{
			name: 'Highlight folder in the file explorer',
			key: 'highlightFolder', cls: '!disable-folder-highlight',
		},
		{ name: 'Hide collapse icon', key: 'hideCollapsingIcon', cls: 'fn-hide-collapse-icon' },
		{
			name: 'Hide collapse icon for every empty folder',
			key: 'hideCollapsingIconForEmptyFolders', cls: 'fn-hide-empty-collapse-icon',
		},
		{
			name: 'Hide collapse icon also when only the attachment folder is in the same folder',
			key: 'ignoreAttachmentFolder', cls: 'fn-ignore-attachment-folder',
		},
		{ name: 'Underline the name of folder notes', key: 'underlineFolder', cls: 'folder-note-underline' },
		{ name: 'Bold the name of folder notes', key: 'boldName', cls: 'folder-note-bold' },
		{ name: 'Cursive the name of folder notes', key: 'cursiveName', cls: 'folder-note-cursive' },
	],
	path: [
		{ name: 'Open folder note through path', key: 'openFolderNoteOnClickInPath' },
		{ name: 'Open sidebar when opening a folder note through path (mobile only)', key: 'openSidebar.mobile' },
		{ name: 'Open sidebar when opening a folder note through path (desktop only)', key: 'openSidebar.desktop' },
		{
			name: 'Underline folders in the path',
			key: 'underlineFolderInPath', cls: 'folder-note-underline-path',
		},
		{ name: 'Bold folders in the path', key: 'boldNameInPath', cls: 'folder-note-bold-path' },
		{
			name: 'Cursive the name of folder notes in the path',
			key: 'cursiveNameInPath', cls: 'folder-note-cursive-path',
		},
		{
			name: 'Hide folder note name in the path',
			key: 'hideFolderNoteNameInPath', cls: 'folder-note-hide-name-path',
		},
	],
};

const TOGGLES_BELOW_1_13: Toggle[] = [
	{ name: 'Persist tab after restart', key: 'persistentSettingsTab.afterRestart' },
	{ name: 'Persist tab during session only', key: 'persistentSettingsTab.afterChangingTab' },
];

/** Below 1.13 the folder overview draws these itself. */
const OVERVIEW_TOGGLES: Toggle[] = [
	{ name: 'Auto sync', key: 'defaultOverview.autoSync' },
	{ name: 'Show the title', key: 'defaultOverview.showTitle' },
	{ name: 'Disable file tag', key: 'defaultOverview.disableFileTag' },
	{ name: 'Show folder notes', key: 'defaultOverview.showFolderNotes' },
	{
		name: 'Show folder names of folders that appear empty in the folder overview',
		key: 'defaultOverview.showEmptyFolders',
	},
	{
		name: 'Only show empty folders which are on the first level of the folder overview',
		key: 'defaultOverview.onlyIncludeSubfolders',
	},
	{ name: 'Use actual links', key: 'defaultOverview.useActualLinks' },
	{ name: 'Use wikilinks', key: 'defaultOverview.useWikilinks' },
	{ name: 'Hide folder overview', key: 'defaultOverview.hideFolderOverview' },
];

const EXPLORER_STYLE_TOGGLES: Toggle[] = [
	{ name: 'Allow drag and drop', key: 'defaultOverview.allowDragAndDrop' },
	{ name: 'Disable collapse icon for folder notes', key: 'defaultOverview.disableCollapseIcon' },
	{ name: 'Store collapsed condition', key: 'defaultOverview.storeFolderCondition' },
	{ name: 'Collapse all in the tree by default', key: 'defaultOverview.alwaysCollapse' },
	{ name: 'Hide link list', key: 'defaultOverview.hideLinkList' },
	{ name: 'Front Matter Title Plugin integration', key: 'defaultOverview.fmtpIntegration' },
];

type OverviewSettings = Partial<FolderNotesSettings['defaultOverview']>;

/** Turns everything on that makes other settings appear. */
function createPluginWithAllSettings(overview: OverviewSettings = {}): ReturnType<typeof createPlugin> {
	const plugin = createPlugin({}, {
		folderNoteName: 'index', storageLocation: 'parentFolder', openInNewTab: true, autoCreate: true, hideCollapsingIcon: true,
	});
	Object.assign(plugin.settings.defaultOverview, {
		includeTypes: ['folder', 'pdf'], showTitle: true, showEmptyFolders: true, useActualLinks: true, hideLinkList: false, ...overview,
	});
	Object.assign(plugin.app, { plugins: { getPlugin: () => ({}) } });
	return plugin;
}

function getValue(settings: unknown, key: string): unknown {
	const value = key.replace('!', '').split('.')
		.reduce<unknown>((obj, part) => (obj as Record<string, unknown>)[part], settings);
	return key.startsWith('!') ? !value : value;
}

async function testToggle(
	version: SettingsVersion, tab: string, { name, key, cls }: Toggle, overview?: OverviewSettings,
): Promise<void> {
	requireApiVersion.mockReturnValue(version === '1.13');
	const plugin = createPluginWithAllSettings(overview);
	const before = getValue(plugin.settings, key);

	for (const expected of [!before, before]) {
		// The settings are opened again each time, so they have to show what was saved.
		const page = openSettings(plugin, version, tab);
		expect(page.isOn(name)).toBe(!expected);

		await page.click(name);

		expect(page.isOn(name)).toBe(expected);
		expect(getValue(plugin.settings, key)).toBe(expected);
		expect(getValue(await plugin.loadData(), key)).toBe(expected);
		if (cls) {
			const isSet = document.body.hasClass(cls.replace('!', ''));
			expect(isSet).toBe(expected !== cls.startsWith('!'));
			// The plugin sets the same classes when it starts.
			const doc = document.implementation.createHTMLDocument();
			plugin.addSettingCssClasses(doc);
			expect(doc.body.hasClass(cls.replace('!', ''))).toBe(isSet);
		}
	}
}

afterEach(() => {
	vi.restoreAllMocks();
	document.body.className = '';
	document.body.replaceChildren();
});

describe.each<SettingsVersion>(['1.13', 'below 1.13'])('the settings in Obsidian %s', (version) => {
	const toggles = Object.entries(TOGGLES)
		.flatMap(([tab, items]) => items.map((toggle) => [toggle.name, tab, toggle] as const));

	it.each(toggles)('turn "%s" on and off', async (_, tab, toggle) => {
		await testToggle(version, tab, toggle);
	});
});

describe('the settings below 1.13', () => {
	it.each(TOGGLES_BELOW_1_13)('turn "$name" on and off', async (toggle) => {
		await testToggle('below 1.13', 'general', toggle);
	});
});

describe('the default settings of an overview in Obsidian 1.13', () => {
	it.each(OVERVIEW_TOGGLES)('turn "$name" on and off', async (toggle) => {
		await testToggle('1.13', '', toggle);
	});

	it.each(EXPLORER_STYLE_TOGGLES)('turn "$name" on and off, with the explorer style', async (toggle) => {
		await testToggle('1.13', '', toggle, { style: 'explorer' });
	});
});
