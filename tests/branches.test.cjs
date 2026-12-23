const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

async function needsCheck(patterns, branch) {
	const context = vm.createContext({
		branch, browser: { storage: { local: { get: async () => ({ sourceBranches: patterns }) } } },
	});
	// One script, because top-level constants are shared between content scripts too.
	for (const name of ['settings.js', 'branches.js']) {
		vm.runInContext(readFileSync(`${__dirname}/../src/${name}`, 'utf8'), context);
	}
	await new Promise(resolve => setImmediate(resolve));
	return vm.runInContext('MRGuardBranches.needsCheck(branch)', context);
}

for (const [pattern, branch, expected] of [
	['*', 'feature/x', true],
	['main', 'main', true],
	['main', 'Main', false],
	['main', 'main2', false],
	['main', 'x/main', false],
	['release/*', 'release/1.2', true],
	['release/*', 'release/1/2', true],
	['release/*', 'release', false],
	['*/hotfix-*', 'team/a/hotfix-1', true],
	['release/1.2', 'release/1x2', false],
	['v(1)+{a}|$', 'v(1)+{a}|$', true],
	['main', undefined, true],
	['main master develop', 'feature/x', true],
]) {
	test(`pattern ${pattern} and branch ${branch}: ${expected ? 'check' : 'skip'}`, async () => {
		assert.equal(await needsCheck([pattern], branch), expected);
	});
}
