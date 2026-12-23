const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const context = vm.createContext({ URL });
vm.runInContext(readFileSync(`${__dirname}/../src/settings.js`, 'utf8'), context);

test('normalizes an HTTPS address without exposing project paths', () => {
	assert.equal(vm.runInContext("gitlabOrigin(' https://GitLab.example.com/ ')", context),
		'https://gitlab.example.com');
});

for (const value of ['http://example.com', 'https://user:secret@example.com',
	'https://example.com/project', 'https://example.com/?token=x', 'https://example.com/#x',
	'https://example.com:8443', '*://*/*', '', 'file:///tmp']) {
	test(`rejects invalid or excessive address: ${value}`, () => {
		context.value = value;
		assert.throws(() => vm.runInContext('gitlabOrigin(value)', context));
	});
}

test('branch list ignores blank lines, surrounding spaces and duplicates', () => {
	context.value = ' main \r\n\n  release/*\nmain\n';
	assert.deepEqual(Array.from(vm.runInContext('branchPatterns(value)', context)), ['main', 'release/*']);
});

test('an empty branch list is rejected', () => {
	context.value = ' \n\n ';
	assert.throws(() => vm.runInContext('branchPatterns(value)', context), /co najmniej jeden/);
});

for (const line of ['main master develop', 'main, develop, release/*', 'main,develop', 'main;develop',
	'group/project:main', 'release/?', 'release/[12]', 'a..b', 'feature/lo…', '/main', 'release/', 'a//b']) {
	test(`a pattern that cannot match a branch is rejected and named: ${line}`, () => {
		context.value = `main\n${line}`;
		assert.throws(() => vm.runInContext('branchPatterns(value)', context),
			error => error.message.includes(`„${line}”`) && error.message.includes('osobnej linii'));
		context.value = ['main', line];
		assert.deepEqual(Array.from(vm.runInContext('storedBranchPatterns(value)', context)), ['*']);
	});
}

test('valid patterns are accepted when saving and loading', () => {
	context.value = ['*', 'main', 'release/*', '*/hotfix-*', 'release/1.2', 'v(1)+x$', 'żółw_#1'];
	assert.deepEqual(Array.from(vm.runInContext("branchPatterns(value.join('\\n'))", context)), context.value);
	assert.deepEqual(Array.from(vm.runInContext('storedBranchPatterns(value)', context)), context.value);
});
