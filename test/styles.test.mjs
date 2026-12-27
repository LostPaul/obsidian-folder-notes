import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const stylesheet = await readFile(new URL('../styles.css', import.meta.url), 'utf8')

function declarationsFor(selector) {
	const start = stylesheet.indexOf(`${selector} {`)
	assert.notEqual(start, -1, `Missing stylesheet rule for ${selector}`)
	const end = stylesheet.indexOf('}', start)
	assert.notEqual(end, -1, `Unterminated stylesheet rule for ${selector}`)
	return stylesheet.slice(start + selector.length + 1, end)
}

// iOS/iPadOS WebKit before 26.2 drops the text-decoration shorthand when it
// contains a color or thickness, which removed the folder note underline.
test('folder note underlines use longhand text-decoration properties', () => {
	const rules = [
		['.folder-note-underline .has-folder-note .nav-folder-title-content', '2px'],
		['.folder-note-underline-path .has-folder-note.view-header-breadcrumb', '1px'],
	]

	for (const [selector, thickness] of rules) {
		const declarations = declarationsFor(selector)
		assert.match(declarations, /(?:^|\n)\s*text-decoration-line:\s*underline;/)
		assert.match(declarations, /(?:^|\n)\s*text-decoration-color:\s*var\(--text-faint\);/)
		assert.match(declarations, new RegExp(`(?:^|\\n)\\s*text-decoration-thickness:\\s*${thickness};`))
		assert.doesNotMatch(declarations, /(?:^|\n)\s*text-decoration\s*:/)
	}
})
