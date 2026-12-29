import type FolderNotesPlugin from '../main';

// Only the folder intentionally created by this API call should bypass
// auto-creation. Never change or save the user's global preference.
const suppressedPathsByPlugin = new WeakMap<FolderNotesPlugin, Set<string>>();

export function isFolderNoteAutoCreateSuppressed(plugin: FolderNotesPlugin, path: string): boolean {
	return suppressedPathsByPlugin.get(plugin)?.has(path) ?? false;
}

export async function withFolderNoteAutoCreateSuppressed(
	plugin: FolderNotesPlugin,
	path: string,
	run: () => Promise<void>,
	onAlreadySuppressed: () => never = () => {
		throw new Error(`The folder is already being created: ${path}`);
	},
): Promise<void> {
	let paths = suppressedPathsByPlugin.get(plugin);
	if (!paths) {
		paths = new Set();
		suppressedPathsByPlugin.set(plugin, paths);
	}

	if (paths.has(path)) onAlreadySuppressed();

	paths.add(path);
	try {
		await run();
	} finally {
		paths.delete(path);
		if (paths.size === 0) suppressedPathsByPlugin.delete(plugin);
	}
}
