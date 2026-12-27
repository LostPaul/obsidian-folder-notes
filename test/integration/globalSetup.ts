import { copyFileSync, mkdirSync } from 'node:fs';
import {
	setup as startObsidian, teardown,
} from 'obsidian-integration-testing/vitest-global-setup-plugin';

const BUILD_FOLDER = 'dist/build';

export async function setup(...args: Parameters<typeof startObsidian>): Promise<void> {
	// obsidian-integration-testing installs the plugin from this folder.
	mkdirSync(BUILD_FOLDER, { recursive: true });
	for (const file of ['main.js', 'manifest.json', 'styles.css']) {
		copyFileSync(file, `${BUILD_FOLDER}/${file}`);
	}
	await startObsidian(...args);
}

export { teardown };
