'use strict';

// Decides whether the source branch needs confirmation. A wrong non-empty branch name would
// silently disable protection, so every doubtful reading is reported as unknown (undefined).
const MRGuardBranches = (() => {
	// Events must be stopped synchronously, so until the list is loaded every branch is protected.
	let patterns = [allBranches];
	extensionApi.storage.local.get('sourceBranches')
		.then(({ sourceBranches }) => { patterns = storedBranchPatterns(sourceBranches); })
		.catch(() => {});

	// All readings must agree. Git forbids whitespace, "..", ":" and the other listed characters
	// in branch names; ":" also separates the project prefix GitLab may add for forks.
	function agreed(values) {
		const [branch] = values;
		if (typeof branch !== 'string' || !branch || values.some(value => value !== branch)) return undefined;
		return /[\s:~^?*[\\…]|\.\./.test(branch) ? undefined : branch;
	}

	function matches(branch) {
		return patterns.some(pattern => new RegExp(`^${pattern.split(/\*+/)
			.map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's').test(branch));
	}

	function needsCheck(branch) {
		return branch === undefined || matches(branch);
	}

	function warning(branch) {
		return branch === undefined && !patterns.includes(allBranches)
			? 'Nie udało się odczytać brancha źródłowego.' : undefined;
	}

	return { agreed, needsCheck, warning };
})();
