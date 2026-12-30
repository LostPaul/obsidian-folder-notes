import { describe, expect, it } from 'vitest';
import { evalInObsidian } from 'obsidian-integration-testing';
import { createFiles, resetObsidianForEachTest, vaultPath } from './obsidian';

resetObsidianForEachTest();

describe('the folder overview', () => {
	it('lists the notes of the folder', async () => {
		await createFiles({
			'Garden/Garden.md': '```folder-overview\nfolderPath: ""\n```\n',
			'Garden/Plants.md': '',
			'Garden/Tools.md': '',
			'Yard/Other.md': '',
		});

		const text = await evalInObsidian({
			vaultPath,
			callback: async ({ app, lib }) => {
				const leaf = app.workspace.getLeaf(true);
				await leaf.setViewState({
					type: 'markdown', state: { file: 'Garden/Garden.md', mode: 'preview' },
				});
				const getText = (): string => leaf.view.containerEl
					.querySelector('.block-language-folder-overview')?.textContent ?? '';
				await lib.waitUntil({
					message: 'the overview did not list the notes',
					predicate: () => getText().includes('Plants'),
				});
				return getText();
			},
		});

		expect(text).toContain('Tools');
		expect(text).not.toContain('Other');
	});
});
