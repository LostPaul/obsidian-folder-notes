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

interface ListedRule {
	position: number;
	hideInSettings: boolean;
}

/**
 * Moves a rule up (a negative offset) or down in the list that the settings show. A rule that they don't show keeps its
 * place. All rules are numbered again, because their positions can have gaps, or be the same for two of them.
 */
export function moveRule<T extends ListedRule>(rules: T[], rule: T, offset: number): void {
	const sorted = sortByPosition(rules);
	const shown = sorted.filter((listedRule) => !listedRule.hideInSettings);
	const oldIndex = shown.indexOf(rule);
	// The first rule can't go further up. `splice()` itself stops at the end.
	const newIndex = Math.max(oldIndex + offset, 0);
	const places = shown.map((listedRule) => sorted.indexOf(listedRule));
	shown.splice(oldIndex, 1);
	shown.splice(newIndex, 0, rule);
	shown.forEach((listedRule, index) => { sorted[places[index]] = listedRule; });
	sorted.forEach((listedRule, position) => { listedRule.position = position; });
	rules.sort((a, b) => a.position - b.position);
}
