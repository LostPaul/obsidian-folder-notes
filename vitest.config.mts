import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		// The obsidian package only contains types, so there is nothing to load at run time.
		alias: { obsidian: 'obsidian-test-mocks/obsidian' },
	},
	test: {
		coverage: {
			// The folder overview is a repository of its own.
			exclude: ['src/obsidian-folder-overview/**'],
			include: ['src/**/*.ts'],
			reporter: ['text', 'html'],
			// `npm run test:coverage` fails when the tests leave out a line.
			thresholds: { lines: 100 },
		},
		environment: 'jsdom',
		include: ['test/unit/**/*.test.ts'],
		setupFiles: ['obsidian-test-mocks/vitest-setup', 'test/unit/clearTimersAtEnd.ts'],
	},
});
