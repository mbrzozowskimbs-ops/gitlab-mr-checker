const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

const source = name => readFileSync(`${__dirname}/../src/${name}`, 'utf8');

async function setup(stored = {}) {
	const nodes = Object.fromEntries(['#origin', '#branches', '#version', '#status', 'button', '#settings']
		.map(selector => [selector, { value: '', textContent: '', addEventListener(type, fn) { this.submit = fn; } }]));
	const state = { stored, requested: 0 };
	const context = vm.createContext({
		URL, document: { querySelector: selector => nodes[selector] },
		browser: {
			storage: { local: { get: async () => state.stored, set: async value => { state.stored = value; } } },
			permissions: { request: async () => { state.requested++; return true; }, remove: async () => {} },
			runtime: { getManifest: () => ({ version: '2.3.4' }), sendMessage: async () => ({ active: true }) },
		},
	});
	for (const name of ['settings.js', 'options.js']) {
		vm.runInContext(source(name), context);
	}
	await new Promise(resolve => setImmediate(resolve));
	return { nodes, state, save: () => nodes['#settings'].submit({ preventDefault() {} }) };
}

test('an installation without a list shows * and saves edited patterns', async () => {
	const { nodes, state, save } = await setup({ origin: 'https://gitlab.example.com' });
	assert.equal(nodes['#branches'].value, '*');
	nodes['#branches'].value = ' main\n\nrelease/* ';
	await save();
	assert.deepEqual(Array.from(state.stored.sourceBranches), ['main', 'release/*']);
	assert.equal(nodes['#branches'].value, 'main\nrelease/*');
	assert.match(nodes['#status'].textContent, /Zapisano/);
});

test('several branches in one line are rejected before asking for permission', async () => {
	const { nodes, state, save } = await setup({ origin: 'https://gitlab.example.com', sourceBranches: ['main'] });
	nodes['#branches'].value = 'main, develop, release/*';
	await save();
	assert.equal(state.requested, 0);
	assert.deepEqual(state.stored.sourceBranches, ['main']);
	assert.match(nodes['#status'].textContent, /„main, develop, release\/\*”/);
});

test('an empty list is rejected before asking for permission', async () => {
	const { nodes, state, save } = await setup({ origin: 'https://gitlab.example.com', sourceBranches: ['main'] });
	nodes['#branches'].value = ' \n ';
	await save();
	assert.equal(state.requested, 0);
	assert.deepEqual(state.stored.sourceBranches, ['main']);
	assert.match(nodes['#status'].textContent, /co najmniej jeden/);
});

for (const browser of ['browser', 'chrome']) {
	test(`settings page shows the manifest version before a server is configured: ${browser}`, () => {
		// Only elements present in options.html can be found.
		const elements = new Map([...source('options.html').matchAll(/\bid="([^"]+)"/g)]
			.map(([, id]) => [`#${id}`, { textContent: '', value: '', addEventListener() {} }]));
		elements.set('button', {});
		vm.runInNewContext(`${source('settings.js')}\n${source('options.js')}`, {
			URL,
			document: { querySelector: selector => elements.get(selector) ?? null },
			[browser]: {
				runtime: { getManifest: () => ({ version: '2.3.4' }) },
				storage: { local: { get: async () => ({}) } },
			},
		});
		assert.match(elements.get('#version').textContent, /^Wersja 2\.3\.4\b/);
		assert.equal(elements.get('#origin').value, '');
	});
}
