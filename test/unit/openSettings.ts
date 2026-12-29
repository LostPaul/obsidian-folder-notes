import type { Setting, SettingDefinitionItem, SettingGroupItem } from 'obsidian';
import { PluginSettingTab, SearchComponent } from 'obsidian-test-mocks/obsidian';
import { vi } from 'vitest';
import type FolderNotesPlugin from '../../src/main';
import { SettingsTab } from '../../src/settings/SettingsTab';
import { showDialogs, type } from './dialogs';

/** Obsidian draws the settings itself since 1.13. Below that, the plugin does. */
export type SettingsVersion = '1.13' | 'below 1.13';

export interface SettingsPage {
	settingsTab: SettingsTab;
	/** The names of the settings that can be seen now. */
	getNames(): string[];
	/** The names of the headings that can be seen now, from the settings of Obsidian 1.13. */
	getHeadings(): string[];
	getRow(name: string): HTMLElement;
	getInput(name: string): HTMLInputElement;
	/** The value and the text of each option of a dropdown. */
	getOptions(name: string): Record<string, string>;
	getDropdown(name: string): HTMLSelectElement;
	isOn(name: string): boolean;
	/** Clicks the toggle, or the button if there is a text for it. */
	click(name: string, buttonText?: string): Promise<void>;
	type(name: string, text: string): Promise<void>;
	choose(name: string, value: string): Promise<void>;
	slide(name: string, value: number): Promise<void>;
}

// A change saves the settings, and the rest runs after that.
export const settle = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

/** Draws the control of a setting, which obsidian-test-mocks leaves to Obsidian. */
function renderControl(settingsTab: SettingsTab, item: SettingGroupItem): SettingGroupItem {
	if (!('control' in item) || !item.control) return item;
	const { control } = item;
	const value = settingsTab.getControlValue(control.key);
	const onChange = (newValue: unknown): Promise<void> => settingsTab.setControlValue(control.key, newValue);
	const render = (setting: Setting): void => {
		switch (control.type) {
			case 'toggle':
				setting.addToggle((toggle) => toggle.setValue(value as boolean).onChange(onChange));
				break;
			case 'dropdown':
				setting.addDropdown((dropdown) => dropdown
					.addOptions(control.options as Record<string, string>)
					.setValue(value as string)
					.onChange(onChange));
				break;
			case 'slider':
				setting.addSlider((slider) => slider
					.setLimits(control.min, control.max, control.step)
					.setValue(value as number)
					.onChange(onChange));
				break;
			case 'text':
			case 'folder':
				setting.addText((text) => text.setValue(value as string).onChange(onChange));
				break;
			default:
				throw new Error(`A test needs to draw the control ${control.type} first.`);
		}
	};
	return { name: item.name, desc: item.desc, visible: item.visible, render } as SettingGroupItem;
}

/** Puts the groups of all pages below each other. */
function flattenPages(settingsTab: SettingsTab, items: SettingDefinitionItem[]): SettingDefinitionItem[] {
	return items.flatMap((item) => {
		if (!('type' in item)) throw new Error(`${item.name} is outside of a group.`);
		if (item.type === 'page') return flattenPages(settingsTab, item.items ?? []);
		const children = (item.items ?? []) as SettingDefinitionItem[];
		const isPage = (child: SettingDefinitionItem): boolean => 'type' in child && child.type === 'page';
		const rows = children
			.filter((child) => !isPage(child))
			.map((row) => renderControl(settingsTab, row as SettingGroupItem));
		return [
			...rows.length || item.type === 'list' ? [{ ...item, items: rows } as SettingDefinitionItem] : [],
			...flattenPages(settingsTab, children.filter(isPage)),
		];
	});
}

/** Creates the settings, without showing them. */
export function createSettingsTab(plugin: FolderNotesPlugin): SettingsTab {
	const settingsTab = new SettingsTab(plugin.app, plugin);
	// Obsidian sets the first one. The in-memory settings throw on a property that was never set.
	Object.assign(settingsTab, { plugin, showFolderNameInTabTitleSetting: undefined });
	plugin.settingsTab = settingsTab;
	const plugins = Object.keys(plugin.app).includes('plugins') ? plugin.app.plugins : {};
	Object.assign(plugin.app, { plugins: { getPlugin: () => null, ...plugins } });
	return settingsTab;
}

/**
 * Shows the settings and draws them again when the plugin asks for it. In 1.13 this shows all pages at once,
 * and below 1.13 the page `tab`. `requireApiVersion()` of the test has to fit the version.
 */
export function openSettings(plugin: FolderNotesPlugin, version: SettingsVersion, tab = 'general'): SettingsPage {
	showDialogs();
	// The search field of obsidian-test-mocks doesn't have this property of the real one.
	vi.spyOn(SearchComponent.prototype, 'constructor4__').mockImplementation(function (
		this: SearchComponent, containerEl,
	) {
		Object.assign(this, { containerEl });
	});
	const settingsTab = createSettingsTab(plugin);
	const { containerEl } = settingsTab;
	document.body.append(containerEl);
	if (version === '1.13') {
		vi.spyOn(settingsTab, 'update').mockImplementation(() => {
			settingsTab.settingItems = flattenPages(settingsTab, settingsTab.getSettingDefinitions());
			PluginSettingTab.fromOriginalType2__(settingsTab).renderTab();
		});
		settingsTab.update();
	} else {
		plugin.settings.settingsTab = tab;
		settingsTab.display();
	}

	const isVisible = (el: HTMLElement): boolean => !el.closest('[style*="display: none"]');
	const getName = (rowEl: HTMLElement): string => rowEl.find('.setting-item-name').textContent;
	const getRows = (): HTMLElement[] => containerEl.findAll('.setting-item')
		.filter((rowEl) => isVisible(rowEl) && !rowEl.hasClass('setting-item-heading'));
	const getRow = (name: string): HTMLElement => {
		const row = getRows().find((rowEl) => getName(rowEl) === name);
		if (!row) throw new Error(`There is no setting "${name}".`);
		return row;
	};
	const getInput = (name: string): HTMLInputElement => getRow(name).find('input') as HTMLInputElement;
	const getDropdown = (name: string): HTMLSelectElement => getRow(name).find('select') as HTMLSelectElement;
	return {
		settingsTab,
		getNames: () => getRows().map(getName),
		getHeadings: () => containerEl.findAll('.setting-item-heading').filter(isVisible).map(getName),
		getRow,
		getInput,
		getDropdown,
		getOptions: (name) => Object.fromEntries(
			[...getDropdown(name).options].map(({ value, text }) => [value, text]),
		),
		isOn: (name) => getRow(name).find('.checkbox-container').hasClass('is-enabled'),
		click: (name, buttonText): Promise<void> => {
			const row = getRow(name);
			const el = buttonText === undefined
				? row.find('.checkbox-container')
				: row.findAll('button, .clickable-icon').find((buttonEl) =>
					buttonText === buttonEl.textContent || buttonText === buttonEl.getAttribute('aria-label'));
			el!.click();
			return settle();
		},
		type: (name, text): Promise<void> => {
			type(getInput(name), text);
			return settle();
		},
		choose: (name, value): Promise<void> => {
			const selectEl = getDropdown(name);
			selectEl.value = value;
			selectEl.dispatchEvent(new Event('change'));
			return settle();
		},
		slide: (name, value): Promise<void> => {
			const sliderEl = getInput(name);
			sliderEl.value = String(value);
			sliderEl.dispatchEvent(new Event('input'));
			sliderEl.dispatchEvent(new Event('change'));
			return settle();
		},
	};
}
