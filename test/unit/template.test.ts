import type { TFile } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { applyTemplate, getTemplatePlugins } from '../../src/template';
import { createPlugin } from './createPlugin';

const TEMPLATE = 'Templates/Folder note.md';
const FILES = { 'Garden/Garden.md': '', [TEMPLATE]: '# Folder' };

interface InstalledPlugins {
	/** Obsidian's own Templates plugin. It is always there, but the user can turn it off. */
	templates?: { enabled: boolean, folder?: string };
	templater?: { emptyFileTemplate?: string, folder?: string };
}

function installTemplatePlugins(
	plugin: FolderNotesPlugin,
	{ templates = { enabled: false }, templater }: InstalledPlugins = {},
): {
	insertTemplate: ReturnType<typeof vi.fn>;
	writeTemplate: ReturnType<typeof vi.fn>;
} {
	const insertTemplate = vi.fn().mockResolvedValue(undefined);
	const writeTemplate = vi.fn().mockResolvedValue(undefined);
	const internalPlugins = {
		plugins: {
			templates: {
				enabled: templates.enabled,
				instance: { options: { folder: templates.folder }, insertTemplate },
			},
		},
	};
	const plugins = {
		plugins: templater
			? {
				'templater-obsidian': {
					settings: {
						empty_file_template: templater.emptyFileTemplate,
						template_folder: templater.folder,
					},
					templater: { write_template_to_file: writeTemplate },
				},
			}
			: {},
		enabledPlugins: new Set(templater ? ['templater-obsidian'] : []),
	};
	Object.assign(plugin.app, { internalPlugins, plugins });
	return { insertTemplate, writeTemplate };
}

function getFile(plugin: FolderNotesPlugin, path: string): TFile {
	return plugin.app.vault.getFileByPath(path)!;
}

function readNote(plugin: FolderNotesPlugin): Promise<string> {
	return plugin.app.vault.read(getFile(plugin, 'Garden/Garden.md'));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('applyTemplate', () => {
	it('copies the template into an empty note without a template plugin', async () => {
		const plugin = createPlugin(FILES);
		installTemplatePlugins(plugin);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, TEMPLATE);

		expect(await readNote(plugin)).toBe('# Folder');
	});

	it('never overwrites a note that has text already', async () => {
		const plugin = createPlugin({ ...FILES, 'Garden/Garden.md': 'My plants' });
		const { insertTemplate, writeTemplate } = installTemplatePlugins(
			plugin, { templates: { enabled: true }, templater: {} },
		);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, TEMPLATE);

		expect(await readNote(plugin)).toBe('My plants');
		expect(insertTemplate).not.toHaveBeenCalled();
		expect(writeTemplate).not.toHaveBeenCalled();
	});

	it.each([
		['no template is set', undefined],
		['the template was deleted', 'Templates/Deleted.md'],
		['the path is a folder', 'Templates'],
	])('leaves the note empty if %s', async (_reason, templatePath) => {
		const plugin = createPlugin(FILES);
		installTemplatePlugins(plugin);
		const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, templatePath);

		expect(await readNote(plugin)).toBe('');
		expect(consoleError).not.toHaveBeenCalled();
	});

	it('does not copy an Excalidraw drawing into a text note', async () => {
		const drawing = '==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this activeDocument. ⚠==';
		const plugin = createPlugin({ ...FILES, [TEMPLATE]: drawing });
		installTemplatePlugins(plugin);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, TEMPLATE);

		expect(await readNote(plugin)).toBe('');
	});

	it('lets Templater fill the note, also if the Templates plugin is on', async () => {
		const plugin = createPlugin(FILES);
		const { insertTemplate, writeTemplate } = installTemplatePlugins(
			plugin, { templates: { enabled: true }, templater: {} },
		);
		const note = getFile(plugin, 'Garden/Garden.md');

		await applyTemplate(plugin, note, null, TEMPLATE);

		expect(writeTemplate).toHaveBeenCalledExactlyOnceWith(getFile(plugin, TEMPLATE), note);
		expect(insertTemplate).not.toHaveBeenCalled();
		// The template commands are still to be run, so the raw text must not be copied.
		expect(await readNote(plugin)).toBe('');
	});

	it('opens the note before the Templates plugin inserts into the active one', async () => {
		const plugin = createPlugin(FILES);
		const { insertTemplate } = installTemplatePlugins(plugin, { templates: { enabled: true } });
		const leaf = plugin.app.workspace.getLeaf(true);
		let activePath: string | undefined;
		insertTemplate.mockImplementation(async () => {
			activePath = (leaf.view as unknown as { file?: TFile }).file?.path;
		});

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), leaf, TEMPLATE);

		expect(insertTemplate).toHaveBeenCalledExactlyOnceWith(getFile(plugin, TEMPLATE));
		expect(activePath).toBe('Garden/Garden.md');
	});

	it('reports a note that cannot be read, and does not touch it', async () => {
		const plugin = createPlugin(FILES);
		const { writeTemplate } = installTemplatePlugins(plugin, { templater: {} });
		const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
		const error = new Error('The file is locked');
		// Only the note fails, so the template could still be applied.
		vi.spyOn(plugin.app.vault, 'read').mockRejectedValueOnce(error);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, TEMPLATE);

		expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Garden/Garden.md'), error);
		expect(writeTemplate).not.toHaveBeenCalled();
	});

	it('reports a template that fails', async () => {
		const plugin = createPlugin(FILES);
		const { writeTemplate } = installTemplatePlugins(plugin, { templater: {} });
		const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
		const error = new Error('Template syntax error');
		writeTemplate.mockRejectedValue(error);

		await applyTemplate(plugin, getFile(plugin, 'Garden/Garden.md'), null, TEMPLATE);

		expect(consoleError).toHaveBeenCalledExactlyOnceWith(error);
	});
});

describe('getTemplatePlugins', () => {
	it.each<[string, InstalledPlugins, string | undefined]>([
		['the Templates plugin', { templates: { enabled: true, folder: 'Core' } }, 'Core'],
		['Templater', { templater: { folder: 'Templater' } }, 'Templater'],
		[
			'Templater, if the Templates plugin is off',
			{ templates: { enabled: false, folder: 'Core' }, templater: { folder: 'Templater' } },
			'Templater',
		],
		['neither', {}, undefined],
	])('takes the template folder from %s', (_source, installed, folder) => {
		const plugin = createPlugin();
		installTemplatePlugins(plugin, installed);

		expect(getTemplatePlugins(plugin.app).templateFolder).toBe(folder);
	});

	it('tells which plugins are on', () => {
		const plugin = createPlugin();

		installTemplatePlugins(plugin);
		expect(getTemplatePlugins(plugin.app)).toMatchObject({
			templatesEnabled: false, templaterEnabled: false, templaterPlugin: null,
		});

		installTemplatePlugins(plugin, {
			templates: { enabled: true }, templater: { emptyFileTemplate: 'Templates/Empty.md' },
		});
		expect(getTemplatePlugins(plugin.app)).toMatchObject({
			templatesEnabled: true,
			templaterEnabled: true,
			templaterEmptyFileTemplate: 'Templates/Empty.md',
		});
	});
});
