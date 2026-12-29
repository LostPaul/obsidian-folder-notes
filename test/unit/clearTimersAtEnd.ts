import { afterAll } from 'vitest';

// The plugin retries some work a moment later, for example until a new file is in the file explorer.
// A retry that is still waiting when the tests of a file are done would run without `window` and fail the run.
const timers = new Set<number>();
const { setTimeout: originalSetTimeout } = window;
window.setTimeout = ((...args: Parameters<typeof originalSetTimeout>): number => {
	const timer = originalSetTimeout(...args);
	timers.add(timer);
	return timer;
}) as typeof window.setTimeout;

afterAll(() => {
	timers.forEach((timer) => window.clearTimeout(timer));
});
