import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		// The obsidian package only contains types, so there is nothing to load at run time.
		alias: { obsidian: 'obsidian-test-mocks/obsidian' },
	},
	test: {
		environment: 'jsdom',
		include: ['test/unit/**/*.test.ts'],
		setupFiles: ['obsidian-test-mocks/vitest-setup'],
	},
});
