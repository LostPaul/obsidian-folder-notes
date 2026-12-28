import { expect, it, vi } from 'vitest';
import { CustomEventEmitter } from '../../src/events/EventEmitter';

it('calls the listeners of an event with its data until they are removed', () => {
	const emitter = new CustomEventEmitter();
	const first = vi.fn();
	const second = vi.fn();
	const other = vi.fn();
	emitter.on('update', first);
	emitter.on('update', second);
	emitter.on('remove', other);

	emitter.emit('update', ['Garden']);
	emitter.off('update', first);
	emitter.emit('update', ['Yard']);

	expect(first.mock.calls).toEqual([[['Garden']]]);
	expect(second.mock.calls).toEqual([[['Garden']], [['Yard']]]);
	expect(other).not.toHaveBeenCalled();
});

it('accepts an event that nobody listens to', () => {
	const emitter = new CustomEventEmitter();

	expect(() => {
		emitter.off('update', vi.fn());
		emitter.emit('update');
	}).not.toThrow();
});
