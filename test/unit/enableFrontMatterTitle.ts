import type { ApiInterface, DeferInterface } from 'front-matter-plugin-api-provider';
import { TFolder } from 'obsidian';
import type FolderNotesPlugin from '../../src/main';
import { DEFAULT_SETTINGS } from '../../src/settings/SettingsTab';

export interface FrontMatterTitle {
	/** Announces that the title of a file has changed, as the Front Matter Title plugin does. */
	announce(path: string): void;
	/** Whether the plugin still listens to these announcements. */
	hasListeners(): boolean;
	/** The titles of the files, by path. A test can change them. */
	titles: Record<string, string>;
}

type Listener = Parameters<NonNullable<ReturnType<ApiInterface['getEventDispatcher']>>['addListener']>[0];

/**
 * Turns the integration on and makes the Front Matter Title plugin available.
 * `defer` replaces parts of its startup, which is over by default.
 */
export function enableFrontMatterTitle(
	plugin: FolderNotesPlugin,
	titles: Record<string, string>,
	defer: Partial<DeferInterface> = {},
): FrontMatterTitle {
	plugin.settings.frontMatterTitle = {
		...DEFAULT_SETTINGS.frontMatterTitle, enabled: true, explorer: true, path: true,
	};
	for (const folder of plugin.app.vault.getAllLoadedFiles()) {
		// The plugin's own property. The in-memory vault throws on a property that was never set.
		if (folder instanceof TFolder) folder.newName = null;
	}
	const listeners = new Set<Listener>();
	const api: Pick<ApiInterface, 'getEventDispatcher' | 'getResolverFactory'> = {
		getEventDispatcher: (): ReturnType<ApiInterface['getEventDispatcher']> => ({
			addListener: (listener) => {
				listeners.add(listener as Listener);
				return listener as never;
			},
			dispatch: () => undefined,
			removeListener: (ref) => {
				listeners.delete(ref as never);
			},
		}),
		getResolverFactory: (): ReturnType<ApiInterface['getResolverFactory']> => ({
			createResolver: () => ({ resolve: (path) => titles[path] ?? null }),
		}),
	};
	const titlePlugin = {
		getDefer: (): Partial<DeferInterface> => ({
			getApi: () => api as ApiInterface,
			isFeaturesReady: () => true,
			isPluginReady: () => true,
			...defer,
		}),
	};
	Object.assign(plugin.app, { plugins: { getPlugin: (): typeof titlePlugin => titlePlugin } });

	return {
		announce: (path) => listeners.forEach((listener) => {
			listener.cb({ data: { id: '', result: true, path } } as never);
		}),
		hasListeners: () => listeners.size > 0,
		titles,
	};
}
