import { describe, expect, it, vi } from 'vitest';
import { Setting } from 'obsidian';
import { ListComponent } from '../../src/functions/ListComponent';

function createList(values?: string[], defaultValues?: string[]): {
	list: ListComponent;
	settingEl: HTMLElement;
	/** The names that the list shows. */
	getNames(): string[];
	clickRemove(index: number): void;
	clickReset(): void;
} {
	const { settingEl } = new Setting(createDiv());
	const list = new ListComponent(settingEl, values, defaultValues);
	const getItems = (): HTMLElement[] => settingEl.findAll('.setting-hotkey');
	return {
		list,
		settingEl,
		getNames: () => getItems().map((item) => item.innerText),
		clickRemove: (index) => getItems()[index].find('.ofn-list-item-remove').click(),
		clickReset: () => settingEl.find('.setting-restore-hotkey-button').click(),
	};
}

describe('ListComponent', () => {
	it('shows its values next to the setting, with md spelled out', () => {
		const { settingEl, getNames } = createList(['md', 'canvas']);

		expect(getNames()).toEqual(['markdown', 'canvas']);
		expect(settingEl.find('.setting-item-control').findAll('.setting-hotkey')).toHaveLength(2);
	});

	it('draws an icon in the remove buttons and in the reset button', () => {
		const { settingEl } = createList(['md', 'canvas']);

		expect(settingEl.findAll('.ofn-list-item-remove svg.lucide-x')).toHaveLength(2);
		expect(settingEl.findAll('.setting-restore-hotkey-button svg.lucide-rotate-ccw')).toHaveLength(1);
	});

	it('is empty without values, and works in an element that is not a setting', () => {
		const containerEl = createDiv();

		expect(new ListComponent(containerEl).values).toEqual([]);

		expect(containerEl.findAll('.setting-command-hotkeys')).toHaveLength(1);
		expect(containerEl.findAll('.setting-hotkey')).toEqual([]);
	});

	it('adds a value and reports it', async () => {
		const { list, getNames } = createList(['md']);
		const onAdd = vi.fn();
		const onUpdate = vi.fn();
		list.on('add', onAdd);
		list.on('update', onUpdate);

		await list.addValue('base');

		expect(getNames()).toEqual(['markdown', 'base']);
		expect(onAdd).toHaveBeenCalledExactlyOnceWith('base');
		expect(onUpdate).toHaveBeenCalledExactlyOnceWith(['md', 'base']);
	});

	it('removes a value with its button and reports it', () => {
		const { list, getNames, clickRemove } = createList(['md', 'canvas', 'base']);
		const onRemove = vi.fn();
		const onUpdate = vi.fn();
		list.on('remove', onRemove);
		list.on('update', onUpdate);

		clickRemove(1);

		expect(getNames()).toEqual(['markdown', 'base']);
		expect(onRemove).toHaveBeenCalledExactlyOnceWith('canvas');
		expect(onUpdate).toHaveBeenCalledExactlyOnceWith(['md', 'base']);
	});

	it('goes back to the default values with the reset button', () => {
		const { list, getNames, clickReset } = createList(['base'], ['md', 'canvas']);
		const onUpdate = vi.fn();
		list.on('update', onUpdate);

		clickReset();

		expect(getNames()).toEqual(['markdown', 'canvas']);
		expect(onUpdate).toHaveBeenCalledExactlyOnceWith(['md', 'canvas']);
	});

	it('goes back to the default values again after a value was added', async () => {
		const { list, getNames, clickReset } = createList(['base'], ['md', 'canvas']);
		clickReset();
		await list.addValue('base');

		clickReset();

		expect(getNames()).toEqual(['markdown', 'canvas']);
		expect(list.values).toEqual(['md', 'canvas']);
	});

	it('stops reporting to a listener that was taken off', async () => {
		const { list } = createList();
		const onUpdate = vi.fn();
		list.on('update', onUpdate);

		list.off('update', onUpdate);
		await list.addValue('md');

		expect(onUpdate).not.toHaveBeenCalled();
	});
});
