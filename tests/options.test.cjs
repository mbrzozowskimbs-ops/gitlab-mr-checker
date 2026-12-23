const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = name => readFileSync(`${__dirname}/../src/${name}`, 'utf8');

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
