import { Notice } from 'obsidian';

const MAX_SHOWN = 10;

/** Shows a notice that names the files or folders for which something failed. It stays until it is clicked. */
export function showFailedPaths(message: string, paths: string[]): void {
	const hidden = paths.length - MAX_SHOWN;
	const lines = paths.slice(0, MAX_SHOWN);
	if (hidden > 0) lines.push(`and ${hidden} more (see the developer console)`);
	new Notice(`${message}:\n${lines.join('\n')}`, 0);
}
