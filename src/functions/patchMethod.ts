import type { Component } from 'obsidian';

/**
 * Replaces a method of an object that belongs to Obsidian, until the component is unloaded.
 * If another plugin has wrapped the method since then, its wrapper stays, and gets the original again.
 */
export function patchMethod<
	Name extends string,
	Target extends Record<Name, (...args: never[]) => unknown>,
>(
	component: Component,
	target: Target,
	name: Name,
	createMethod: (original: Target[Name]) => Target[Name],
): void {
	const isOwn = Object.prototype.hasOwnProperty.call(target, name);
	const { [name]: original } = target;
	let method = createMethod(original);
	const patched = function (this: unknown, ...args: Parameters<Target[Name]>): unknown {
		return method.apply(this, args);
	} as Target[Name];
	target[name] = patched;

	component.register(() => {
		method = original;
		if (target[name] !== patched) return;
		if (isOwn) {
			target[name] = original;
		} else {
			// The method is inherited.
			delete (target as Partial<Target>)[name];
		}
	});
}
