import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateId } from '../../src/functions/generateId';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fillWith(value: number): (bytes: Uint8Array) => Uint8Array {
	return (bytes) => bytes.fill(value);
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('generateId', () => {
	it('uses the UUID of the platform', () => {
		vi.stubGlobal('crypto', { randomUUID: () => 'the-platform-uuid' });

		expect(generateId()).toBe('the-platform-uuid');
	});

	it.each([
		['is missing', undefined],
		['throws', (): never => { throw new Error('Not in a secure context'); }],
	])('builds a UUID from random bytes if randomUUID %s', (_, randomUUID) => {
		vi.stubGlobal('crypto', { randomUUID, getRandomValues: fillWith(0xff) });
		expect(generateId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');

		vi.stubGlobal('crypto', { randomUUID, getRandomValues: fillWith(0x01) });
		expect(generateId()).toBe('01010101-0101-4101-8101-010101010101');
	});

	it.each([
		['there is no crypto', undefined],
		['crypto has no random values', {}],
	])('still builds different UUIDs if %s', (_, crypto) => {
		vi.stubGlobal('crypto', crypto);

		const ids = Array.from({ length: 50 }, generateId);

		for (const id of ids) expect(id).toMatch(UUID_V4);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('uses the whole range of a byte without crypto', () => {
		vi.stubGlobal('crypto', undefined);
		vi.spyOn(Math, 'random').mockReturnValue(0.999);

		expect(generateId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
	});
});
