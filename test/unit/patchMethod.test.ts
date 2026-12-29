import { Component } from 'obsidian';
import { describe, expect, it } from 'vitest';
import { patchMethod } from '../../src/functions/patchMethod';

class Greeter {
	name = 'Ann';

	greet(greeting: string): string {
		return `${greeting}, ${this.name}`;
	}
}

/** Makes the method shout until the returned component is unloaded. */
function shout(target: Greeter): Component {
	const component = new Component();
	component.load();
	patchMethod(component, target, 'greet', (original) => function (this: Greeter, greeting): string {
		return original.call(this, greeting).toUpperCase();
	});
	return component;
}

describe('patchMethod', () => {
	it('replaces an inherited method until the component is unloaded', () => {
		const greeter = new Greeter();

		const component = shout(greeter);
		expect(greeter.greet('Hi')).toBe('HI, ANN');
		component.unload();

		expect(greeter.greet('Hi')).toBe('Hi, Ann');
		expect(Object.keys(greeter)).toEqual(['name']);
	});

	it('replaces a method of the object itself until the component is unloaded', () => {
		const greet = (greeting: string): string => greeting;
		const greeter = Object.assign(new Greeter(), { greet });

		const component = shout(greeter);
		expect(greeter.greet('Hi')).toBe('HI');
		component.unload();

		expect(greeter.greet).toBe(greet);
	});

	it('leaves the wrapper of another plugin in place, and steps out of it', () => {
		const greeter = new Greeter();
		const component = shout(greeter);
		const { greet } = greeter;
		greeter.greet = function (greeting): string {
			return `${greet.call(this, greeting)}!`;
		};
		expect(greeter.greet('Hi')).toBe('HI, ANN!');

		component.unload();

		expect(greeter.greet('Hi')).toBe('Hi, Ann!');
	});
});
