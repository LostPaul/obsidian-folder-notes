import { describe, expect, it } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { createFiles, openFile, resetObsidianForEachTest, setPluginEnabled, vaultPath } from './obsidian';

resetObsidianForEachTest();

/** Counts the plugins that were turned off by `reloadPlugin` and are still in memory. */
async function countOldPlugins(): Promise<number> {
	return evalInObsidian({
		vaultPath,
		callback: async () => {
			const { debugger: chromeDebugger } = window.electron.remote.getCurrentWebContents();
			chromeDebugger.attach('1.3');
			try {
				await chromeDebugger.sendCommand('HeapProfiler.collectGarbage');
			} finally {
				chromeDebugger.detach();
			}
			const { oldPlugins = [] } = window as { oldPlugins?: WeakRef<object>[] };
			return oldPlugins.filter((plugin) => plugin.deref()).length;
		},
	});
}

async function reloadPlugin(): Promise<void> {
	await evalInObsidian({
		vaultPath,
		callback: ({ app }) => {
			const testWindow = window as { oldPlugins?: WeakRef<object>[] };
			testWindow.oldPlugins ??= [];
			testWindow.oldPlugins.push(new WeakRef(app.plugins.plugins['folder-notes'] as object));
		},
	});
	await setPluginEnabled(false);
	await setPluginEnabled(true);
}

describe('turning the plugin off and on again', () => {
	it('leaves no old plugin in memory while a note stays open', async () => {
		await createFiles({ 'Garden/Garden.md': '', 'Garden/Plants.md': '' });
		await openFile('Garden/Plants.md');
		// The plugin has found the path above the note.
		await expect.poll(() => evalInObsidian({
			vaultPath,
			callback: () => document.querySelectorAll('.mod-root .view-header-breadcrumb.has-folder-note').length,
		})).toBe(1);

		await reloadPlugin();
		await reloadPlugin();

		await expect.poll(countOldPlugins).toBe(0);
	});
});
