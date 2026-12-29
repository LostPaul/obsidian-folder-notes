/** Says in the settings which rule counts if several cover the same folder. */
export const RULE_ORDER_HELP = 'If several entries of the list cover the same folder, the lowest one counts. '
	+ 'A folder always counts more than a pattern.';

interface PathRule {
	path: string;
	subFolders: boolean;
}

/** Whether an excluded or whitelisted folder covers a path. A pattern has no path, so it never does. */
export function coversPath(rule: PathRule, path: string): boolean {
	if (!path || !rule.path) return false;
	if (rule.path === path) return true;
	if (!rule.subFolders) return false;
	return rule.path === '/' || path.startsWith(`${rule.path}/`);
}

/** Sorts rules as the settings list them, so that the last one is the one that counts. */
export function sortByPosition<T extends { position: number }>(rules: T[]): T[] {
	return [...rules].sort((a, b) => a.position - b.position);
}
