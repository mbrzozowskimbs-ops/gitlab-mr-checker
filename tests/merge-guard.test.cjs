const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');

const longLived = ['main', 'master', 'develop', 'release/*'];
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup({ selected = [], answer = false, action = true, path = '/g/p/-/merge_requests/42',
	stored, copied, linked = copied } = {}) {
	const branch = { copied, linked };
	const location = { pathname: path, href: `https://gitlab.example.com${path}` };
	let handler;
	const messages = [];
	const inputs = selected.map(kind => ({
		checked: true,
		matches: selector => selector.includes(kind === 'delete' ? '#remove-source-branch-input' : '[name="squash"]'),
		closest: () => null,
	}));
	const widget = { querySelectorAll: () => inputs };
	const control = {
		closest: () => widget,
		matches: () => false,
		querySelector: () => null,
		getAttribute: () => null,
		isConnected: true,
		click: () => { state.clicks++; handler({ ...event, target: { closest: () => control } }); },
	};
	const state = { clicks: 0 };
	const source = name => readFileSync(`${__dirname}/../src/${name}`, 'utf8');
	// Keep the real labels, but answer without rendering the dialog.
	vm.runInNewContext(`${source('settings.js')}\n${source('branches.js')}\n${source('dialog.js')}\nMRGuardUI.ask = ask;\n${source('merge-guard.js')}`, {
		document: { addEventListener: (name, fn) => { handler = fn; }, querySelector: selector => {
			if (selector !== 'a.ref-container') return widget;
			return branch.linked === undefined ? null
				: { getAttribute: () => `/g/p/-/tree/${encodeURIComponent(branch.linked)}?ref_type=heads` };
		}, querySelectorAll: () => branch.copied === undefined ? [] : [{ getAttribute: () => branch.copied }] },
		browser: { storage: { local: { get: () => stored instanceof Error
			? Promise.reject(stored) : Promise.resolve({ sourceBranches: stored }) } } },
		URL,
		location,
		ask: async config => { messages.push(JSON.stringify(config)); return answer; },
	});
	const event = {
		button: 0, target: { closest: () => action ? control : null },
		prevented: false, stopped: false,
		preventDefault() { this.prevented = true; },
		stopImmediatePropagation() { this.stopped = true; },
	};
	return { event, messages, dispatch: () => handler(event), widget, control, state, branch, location };
}

for (const selected of [['delete'], ['squash'], ['delete', 'squash']]) {
	test(`cancel stops merge: ${selected}`, () => {
		const app = setup({ selected });
		app.dispatch();
		assert.equal(app.event.prevented, true);
		assert.equal(app.event.stopped, true);
		assert.match(app.messages[0], /merge/);
		assert.equal(app.messages[0].includes('Usuń branch'), selected.includes('delete'));
		assert.equal(app.messages[0].includes('Scal commity'), selected.includes('squash'));
	});
}

test('OK replays merge exactly once without a second question', async () => {
	const app = setup({ selected: ['squash'], answer: true });
	app.dispatch();
	assert.equal(app.event.prevented, true);
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(app.state.clicks, 1);
	assert.equal(app.messages.length, 1);
});

test('unchecked options do not prompt', () => {
	const app = setup({ selected: ['delete', 'squash'] });
	app.widget.querySelectorAll().forEach(input => { input.checked = false; });
	app.dispatch();
	assert.equal(app.messages.length, 0);
});

test('unrecognized options produce an explicit fallback confirmation', () => {
	const app = setup();
	app.dispatch();
	assert.match(app.messages[0], /Nie udało się odczytać/);
	assert.equal(app.event.prevented, true);
});

test('unrelated controls are ignored', () => {
	const app = setup({ selected: ['squash'], action: false });
	app.dispatch();
	assert.equal(app.messages.length, 0);
});

test('merge-like controls outside MR pages are ignored', () => {
	const app = setup({ selected: ['squash'], path: '/g/p/-/issues/42' });
	app.dispatch();
	assert.equal(app.messages.length, 0);
});

test('disabled controls are ignored', () => {
	const app = setup({ selected: ['squash'] });
	app.control.matches = () => true;
	app.dispatch();
	assert.equal(app.messages.length, 0);
});

for (const label of ['Set to auto-merge', 'Auto-merge', 'Automatic merge',
	'Merge when pipeline succeeds', 'Merge when all merge checks pass', 'Scal automatycznie']) {
	test(`automatic merge bypasses confirmation: ${label}`, () => {
		const app = setup({ selected: ['delete', 'squash'] });
		app.control.textContent = label;
		app.dispatch();
		assert.equal(app.event.prevented, false);
		assert.equal(app.messages.length, 0);
	});
}

test('selected automatic merge checkbox bypasses confirmation', () => {
	const app = setup({ selected: ['delete', 'squash'] });
	app.widget.querySelector = () => ({ checked: true });
	app.dispatch();
	assert.equal(app.event.prevented, false);
	assert.equal(app.messages.length, 0);
});

test('Merge immediately remains protected even if automatic merge is selected', () => {
	const app = setup({ selected: ['squash'] });
	app.widget.querySelector = () => ({ checked: true });
	app.control.getAttribute = name => name === 'data-testid' ? 'merge-immediately-button' : null;
	app.dispatch();
	assert.equal(app.event.prevented, true);
	assert.equal(app.messages.length, 1);
});

test('a readable source outside the list merges without a question', async () => {
	// The second case has unreadable options.
	for (const selected of [['delete', 'squash'], []]) {
		const app = setup({ selected, stored: longLived, copied: 'feature/x#1' });
		await settle();
		app.dispatch();
		assert.equal(app.event.prevented, false);
		assert.equal(app.messages.length, 0);
	}
});

test('a listed source asks, names the branch and merges once', async () => {
	for (const copied of ['develop', 'main', 'release/1.2']) {
		const app = setup({ selected: ['delete'], answer: true, stored: longLived, copied });
		await settle();
		app.dispatch();
		await settle();
		assert.equal(app.messages.length, 1);
		assert.equal(JSON.parse(app.messages[0]).source, copied);
		assert.equal(JSON.parse(app.messages[0]).warning, undefined);
		assert.equal(app.state.clicks, 1);
	}
});

for (const [name, branch] of Object.entries({
	missing: {},
	'copy button only': { copied: 'feature/x', linked: undefined },
	contradictory: { copied: 'feature/x', linked: 'main' },
	'fork prefix': { copied: 'group/project:main' },
})) {
	test(`unknown source asks with a warning only for selected options: ${name}`, async () => {
		const app = setup({ selected: ['squash'], stored: longLived, ...branch });
		if (name === 'copy button only') app.branch.linked = undefined;
		await settle();
		app.dispatch();
		const message = JSON.parse(app.messages[0]);
		assert.equal(message.source, undefined);
		assert.match(message.warning, /Nie udało się odczytać brancha źródłowego/);

		app.widget.querySelectorAll().forEach(input => { input.checked = false; });
		app.dispatch();
		assert.equal(app.messages.length, 1);
	});
}

test('a header left from the previous MR is not trusted', async () => {
	const app = setup({ selected: ['squash'], stored: longLived, copied: 'feature/x' });
	await settle();
	app.location.pathname = '/g/p/-/merge_requests/43';
	app.dispatch();
	assert.match(app.messages[0], /Nie udało się odczytać brancha źródłowego/);
});

test('unknown source and unreadable options give both warnings', async () => {
	const app = setup({ stored: longLived });
	await settle();
	app.dispatch();
	assert.match(app.messages[0], /brancha źródłowego\. Nie udało się odczytać opcji merge/);
});

test('a list that is not loaded yet protects every branch', () => {
	const app = setup({ selected: ['squash'], stored: longLived, copied: 'feature/x' });
	app.dispatch();
	assert.equal(app.event.prevented, true);
});

test('changing the source while the dialog is open needs a new confirmation', async () => {
	const app = setup({ selected: ['squash'], answer: true, stored: longLived, copied: 'develop' });
	await settle();
	app.dispatch();
	app.branch.copied = app.branch.linked = 'main';
	await settle();
	assert.deepEqual(app.messages.map(message => JSON.parse(message).source), ['develop', 'main']);
});

test('auto-merge from a listed source is still skipped', async () => {
	const app = setup({ selected: ['squash'], stored: longLived, copied: 'develop' });
	await settle();
	app.control.textContent = 'Set to auto-merge';
	app.dispatch();
	assert.equal(app.messages.length, 0);
});

test('confirming a dropdown item replays the click on its inner button', async () => {
	const app = setup({ selected: ['squash'], answer: true });
	let clicks = 0;
	app.control.querySelector = () => ({ click: () => { clicks++; app.dispatch(); } });
	app.dispatch();
	await settle();
	assert.equal(clicks, 1);
	assert.equal(app.state.clicks, 0);
	assert.equal(app.messages.length, 1);
});
