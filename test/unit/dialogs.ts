import { vi } from 'vitest';
import { Modal } from 'obsidian';
import { ToggleComponent } from 'obsidian-test-mocks/obsidian';

/**
 * Shows dialogs in the document until something closes them, as Obsidian does. The ones of
 * obsidian-test-mocks close at once, and their toggles don't react to a click.
 */
export function showDialogs(): void {
	document.body.empty();
	vi.spyOn(Modal.prototype, 'open').mockImplementation(function (this: Modal) {
		document.body.append(this.containerEl);
		this.onOpen();
		// Obsidian does this after onOpen(), whatever onOpen() focused.
		this.modalEl.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
	});
	vi.spyOn(Modal.prototype, 'close').mockImplementation(function (this: Modal) {
		this.containerEl.remove();
		this.onClose();
	});
	vi.spyOn(ToggleComponent.prototype, 'constructor3__').mockImplementation(function (this: ToggleComponent) {
		this.toggleEl.addClass('checkbox-container');
		this.toggleEl.addEventListener('click', () => this.onClick());
	});
}

/** The dialog that is open now, if there is one. */
export function getDialog(): HTMLElement | null {
	return document.querySelector<HTMLElement>('.modal');
}

export function getTexts(selector: string): (string | null)[] {
	return getDialog()!.findAll(selector).map((el) => el.textContent);
}

export function clickButton(text: string): void {
	getDialog()!.findAll('button').find((buttonEl) => buttonEl.textContent === text)!.click();
}

/** The text of the button that Enter presses now. */
export function getFocusedButton(): string | null | undefined {
	return document.activeElement?.matches('button') ? document.activeElement.textContent : undefined;
}

export function type(inputEl: HTMLInputElement, text: string): void {
	inputEl.value = text;
	inputEl.dispatchEvent(new Event('input'));
}

export function pressKey(selector: string, key: string): void {
	getDialog()!.find(selector).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}
