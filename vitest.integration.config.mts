import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		// All test files share one Obsidian window.
		fileParallelism: false,
		globalSetup: ['test/integration/globalSetup.ts'],
		hookTimeout: 180_000,
		include: ['test/integration/**/*.test.ts'],
		testTimeout: 60_000,
	},
});
