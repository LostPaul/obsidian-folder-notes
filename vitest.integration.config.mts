import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environmentOptions: {
			obsidianTransport: {
				isObsidianAppVisible: false,
				// A CI runner has no Obsidian installed, so the app is downloaded there.
				obsidianInstallerVersion: process.env.CI ? 'public-latest' : undefined,
				// The installed version, unless OBSIDIAN_VERSION names another one, which is then downloaded.
				obsidianVersion: process.env.OBSIDIAN_VERSION || undefined,
				// The Obsidian that is downloaded on a Linux CI runner can't use Chromium's sandbox.
				shouldDisableSandbox: Boolean(process.env.CI),
				type: 'obsidian-cdp',
			},
		},
		expect: { poll: { interval: 100, timeout: 10_000 } },
		// All test files share one Obsidian window.
		fileParallelism: false,
		globalSetup: ['test/integration/globalSetup.ts'],
		hookTimeout: 180_000,
		include: ['test/integration/**/*.test.ts'],
		testTimeout: 60_000,
	},
});
