import { afterEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { ExcludedFolder } from '../../src/ExcludeFolders/ExcludeFolder';
import { FolderSuggest } from '../../src/suggesters/FolderSuggester';
import { TemplateSuggest } from '../../src/suggesters/TemplateSuggester';
import { createPlugin } from './createPlugin';
import { installTemplatePlugins, type InstalledPlugins } from './installTemplatePlugins';

afterEach(() => {
	vi.restoreAllMocks();
});

interface Suggester<T> {
	getSuggestions(text: string): T[];
	renderSuggestion(suggestion: T, el: HTMLElement): void;
}

/** What the suggester shows for a text, sorted. */
function getShown<T>(suggest: Suggester<T>, text: string): (string | null)[] {
	return suggest.getSuggestions(text).map((suggestion) => {
		const el = createDiv();
		suggest.renderSuggestion(suggestion, el);
		return el.textContent;
	}).sort();
}

describe('FolderSuggest', () => {
	function createSuggest(whitelist: boolean): FolderSuggest {
		const plugin = createPlugin({ 'Garden/Shed/': '', 'Garden/Garden.md': '', 'Yard/': '' });
		plugin.settings.excludeFolders = [new ExcludedFolder('Garden', 0, undefined, plugin)];
		return new FolderSuggest(createEl('input'), plugin, whitelist);
	}

	it.each([
		['', ['/', 'Garden/Shed', 'Yard']],
		['GARD', ['Garden/Shed']],
		['x', []],
	])('shows the folders that match "%s" and are not excluded yet', (text, expected) => {
		expect(getShown(createSuggest(false), text)).toEqual(expected);
	});

	it('shows excluded folders too when a folder is whitelisted', () => {
		expect(getShown(createSuggest(true), 'gard')).toEqual(['Garden', 'Garden/Shed']);
	});

	it('finds a folder behind more than a hundred files', async () => {
		const FILE_COUNT = 150;
		const notes = Array.from({ length: FILE_COUNT }, (_, i): [string, string] => [`Note ${i}.md`, '']);
		const plugin = createPlugin(Object.fromEntries(notes));
		await plugin.app.vault.createFolder('Zoo');

		expect(getShown(new FolderSuggest(createEl('input'), plugin, false), 'zoo')).toEqual(['Zoo']);
	});

	it('puts the chosen folder into the field and closes', () => {
		const suggest = createSuggest(false);
		const onInput = vi.fn();
		suggest.inputEl.addEventListener('input', onInput);
		const close = vi.spyOn(suggest, 'close');

		suggest.selectSuggestion(suggest.getSuggestions('shed')[0]);

		expect(suggest.inputEl.value).toBe('Garden/Shed');
		expect(onInput).toHaveBeenCalledOnce();
		expect(close).toHaveBeenCalledOnce();
	});
});

describe('TemplateSuggest', () => {
	const FILES = {
		'Loose.md': '', 'Templates/Note.md': '', 'Templates/Work/Report.md': '', 'Other/Note.md': '',
	};

	function createSuggest(
		installed?: InstalledPlugins,
	): { plugin: FolderNotesPlugin, suggest: TemplateSuggest } {
		const plugin = createPlugin(FILES);
		installTemplatePlugins(plugin, installed);
		return { plugin, suggest: new TemplateSuggest(createEl('input'), plugin) };
	}

	it.each([
		['without a template plugin', {}],
		['with a templates folder of spaces', { templates: { enabled: true, folder: ' ' } }],
	])('shows the paths of all files %s', (_, installed) => {
		const { suggest } = createSuggest(installed);

		expect(getShown(suggest, '')).toEqual(Object.keys(FILES).sort());
		expect(getShown(suggest, 'NOTE')).toEqual(['Other/Note.md', 'Templates/Note.md']);
	});

	it.each([
		['the Templates plugin', { templates: { enabled: true, folder: 'Templates' } }],
		['Templater', { templater: { folder: 'Templates' } }],
		['Templater, if both are on', {
			templates: { enabled: true, folder: 'Other' }, templater: { folder: 'Templates' },
		}],
	])('shows the names of the files in the templates folder of %s', (_, installed) => {
		const { suggest } = createSuggest(installed);

		expect(getShown(suggest, '')).toEqual(['Note.md', 'Report.md']);
		expect(getShown(suggest, 'REPORT')).toEqual(['Report.md']);
	});

	it('shows nothing if the folder of the Templates plugin does not exist', () => {
		const { suggest } = createSuggest({ templates: { enabled: true, folder: 'Gone' } });

		expect(getShown(suggest, '')).toEqual([]);
	});

	it('says that Templater has no templates folder yet', () => {
		const { suggest } = createSuggest({ templater: { folder: 'Gone' } });

		expect(getShown(suggest, '')).toEqual([
			'You need to set the Templates folder in the Templater settings first.',
		]);
	});

	it('changes nothing when the hint about Templater is chosen', async () => {
		const { plugin, suggest } = createSuggest({ templater: { folder: 'Gone' } });
		plugin.settings.templatePath = 'Templates/Note.md';
		suggest.inputEl.value = 'No';
		const close = vi.spyOn(suggest, 'close');

		suggest.selectSuggestion(suggest.getSuggestions('No')[0]);

		expect(suggest.inputEl.value).toBe('No');
		expect(plugin.settings.templatePath).toBe('Templates/Note.md');
		expect(await plugin.loadData()).toEqual({});
		expect(close).toHaveBeenCalledOnce();
	});

	it('saves the chosen template, and shows its name in the field', async () => {
		const { plugin, suggest } = createSuggest();
		const onInput = vi.fn();
		suggest.inputEl.addEventListener('input', onInput);
		const close = vi.spyOn(suggest, 'close');

		suggest.selectSuggestion(suggest.getSuggestions('report')[0]);
		await vi.waitFor(async () =>
			expect(await plugin.loadData()).toMatchObject({ templatePath: 'Templates/Work/Report.md' }));

		expect(suggest.inputEl.value).toBe('Report');
		expect(onInput).toHaveBeenCalledOnce();
		expect(close).toHaveBeenCalledOnce();
	});
});
