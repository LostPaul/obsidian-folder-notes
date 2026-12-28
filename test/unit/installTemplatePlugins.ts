import { vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';

export interface InstalledPlugins {
	/** Obsidian's own Templates plugin. It is always there, but the user can turn it off. */
	templates?: { enabled: boolean, folder?: string };
	templater?: { emptyFileTemplate?: string, folder?: string };
}

/** Puts stand-ins for the Templates plugin and for Templater into the app. */
export function installTemplatePlugins(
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
					templater: {
						write_template_to_file: writeTemplate,
						plugin: { settings: { templates_folder: templater.folder } },
					},
				},
			}
			: {},
		enabledPlugins: new Set(templater ? ['templater-obsidian'] : []),
	};
	Object.assign(plugin.app, { internalPlugins, plugins });
	return { insertTemplate, writeTemplate };
}
