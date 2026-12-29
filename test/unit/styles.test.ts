import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const stylesheet = readFileSync('styles.css', 'utf8');

function declarationsFor(selector: string): string[] {
	const start = stylesheet.indexOf(`${selector} {`);
	expect(start, `Missing stylesheet rule for ${selector}`).not.toBe(-1);
	const end = stylesheet.indexOf('}', start);
	expect(end, `Unterminated stylesheet rule for ${selector}`).not.toBe(-1);
	return stylesheet.slice(start + `${selector} {`.length, end).split('\n').map((line) => line.trim());
}

describe('styles.css', () => {
	// iOS/iPadOS WebKit before 26.2 drops the text-decoration shorthand when it
	// contains a color or thickness, which removed the folder note underline (#383).
	it.each([
		['.folder-note-underline .has-folder-note .nav-folder-title-content', '2px'],
		['.folder-note-underline-path .has-folder-note.view-header-breadcrumb', '1px'],
	])('uses longhand text-decoration properties for %s', (selector, thickness) => {
		const declarations = declarationsFor(selector);

		expect(declarations).toContain('text-decoration-line: underline;');
		expect(declarations).toContain('text-decoration-color: var(--text-faint);');
		expect(declarations).toContain(`text-decoration-thickness: ${thickness};`);
		expect(declarations.filter((line) => /^text-decoration\s*:/.test(line))).toEqual([]);
	});
});
