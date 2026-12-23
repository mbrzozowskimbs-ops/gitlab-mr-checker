const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const longLived = ['main', 'master', 'develop', 'release/*'];
const settle = () => new Promise(resolve => setImmediate(resolve));

// `shown` is the branch in "From … into"; `submitted` the hidden field of the create form.
function setup(selected, answer = false, { stored, ...branch } = {}) {
	const handlers = {};
	const messages = [];
	const form = {
		matches: selector => selector === 'form',
		getAttribute: () => '/group/project/-/merge_requests',
		querySelector: selector => {
			const value = selector.startsWith('.branch-selector') ? branch.shown : branch.target;
			return value === undefined ? null : { textContent: value, value };
		},
		querySelectorAll: selector => selector.includes('source_branch]"')
			&& !selector.includes('checkbox') ? (branch.submitted === undefined ? [] : [{ value: branch.submitted }])
			: selected.map(name => ({ name, checked: true })),
	};
	const button = { form, type: 'submit' };
	button.isConnected = true;
	button.click = () => {
		const event = dispatch('click');
		if (!event.prevented) dispatch('submit');
	};
	form.isConnected = true;
	form.requestSubmit = () => dispatch('submit');
	const target = { closest: () => button };
	const source = name => readFileSync(`${__dirname}/../src/${name}`, 'utf8');
	// Keep the real labels, but answer without rendering the dialog.
	vm.runInNewContext(`${source('settings.js')}\n${source('branches.js')}\n${source('dialog.js')}\nMRGuardUI.ask = ask;\n${source('guard.js')}`, {
		document: { addEventListener: (name, handler) => { handlers[name] = handler; } },
		location: { href: 'https://gitlab.example.com/group/project/-/merge_requests/new' },
		browser: { storage: { local: { get: () => stored instanceof Error
			? Promise.reject(stored) : Promise.resolve({ sourceBranches: stored }) } } },
		URL,
		ask: async config => { messages.push(JSON.stringify(config)); return answer; },
	});
	function dispatch(type, eventTarget = type === 'submit' ? form : target) {
		const event = {
			target: eventTarget, button: 0, prevented: false, stopped: false,
			preventDefault() { this.prevented = true; },
			stopImmediatePropagation() { this.stopped = true; },
		};
		handlers[type](event);
		return event;
	}
	return { dispatch, messages, form, button, branch };
}

test('no selected options: save without a question', () => {
	const app = setup([]);
	assert.equal(app.dispatch('submit').prevented, false);
	assert.equal(app.messages.length, 0);
});

for (const selected of [
	['merge_request[force_remove_source_branch]'],
	['merge_request[squash]'],
	['merge_request[force_remove_source_branch]', 'merge_request[squash]'],
]) {
	test(`cancel blocks click and keyboard submit: ${selected}`, () => {
		for (const type of ['click', 'submit']) {
			const app = setup(selected);
			const event = app.dispatch(type);
			assert.equal(event.prevented, true);
			assert.equal(event.stopped, true);
			assert.equal(app.messages.length, 1);
		}
	});
}

test('confirmation replays click and submit without a second dialog', async () => {
	const app = setup(['merge_request[squash]'], true);
	assert.equal(app.dispatch('click').prevented, true);
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(app.messages.length, 1);
	app.dispatch('submit');
	assert.equal(app.messages.length, 2);
});

test('message includes both selected options', () => {
	const app = setup(['merge_request[force_remove_source_branch]', 'merge_request[squash]']);
	app.dispatch('submit');
	assert.match(app.messages[0], /Usuń branch źródłowy/);
	assert.match(app.messages[0], /Scal commity/);
});

test('unrelated forms are ignored', () => {
	const app = setup(['merge_request[squash]']);
	app.form.getAttribute = () => '/group/project/-/issues';
	assert.equal(app.dispatch('submit').prevented, false);
	assert.equal(app.messages.length, 0);
});

test('editing an existing MR is protected', () => {
	const app = setup(['merge_request[remove_source_branch]']);
	app.form.getAttribute = () => '/group/project/-/merge_requests/42';
	assert.equal(app.dispatch('submit').prevented, true);
});

test('a changed selection needs a new confirmation', async () => {
	const app = setup(['merge_request[squash]'], true);
	app.dispatch('click');
	app.form.querySelectorAll = selector => selector.includes('checkbox')
		? [{ name: 'merge_request[force_remove_source_branch]', checked: true }] : [];
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(app.messages.length, 2);
});

test('unchecked and unrelated checkboxes do not trigger a question', () => {
	const app = setup([]);
	app.form.querySelectorAll = () => [
		{ name: 'merge_request[squash]', checked: false },
		{ name: 'unrelated', checked: true },
	];
	assert.equal(app.dispatch('submit').prevented, false);
	assert.equal(app.messages.length, 0);
});

test('cross-origin actions are ignored', () => {
	const app = setup(['merge_request[squash]']);
	app.form.getAttribute = () => 'https://example.org/group/project/-/merge_requests';
	assert.equal(app.dispatch('submit').prevented, false);
	assert.equal(app.messages.length, 0);
});

const squash = ['merge_request[squash]'];

test('a readable source outside the list saves without a question', async () => {
	for (const branch of [{ shown: 'feature/x', submitted: 'feature/x' }, { shown: 'feature/x' }, { submitted: 'feature/x' }]) {
		const app = setup(squash, false, { stored: longLived, target: 'develop', ...branch });
		await settle();
		assert.equal(app.dispatch('click').prevented, false);
		assert.equal(app.dispatch('submit').prevented, false);
		assert.equal(app.messages.length, 0);
	}
});

test('a listed source asks and names the branch', async () => {
	for (const [shown, target] of [['develop', 'main'], ['main', 'develop'], ['release/1.2', 'main']]) {
		const app = setup(squash, false, { stored: longLived, shown, target });
		await settle();
		assert.equal(app.dispatch('submit').prevented, true);
		const message = JSON.parse(app.messages[0]);
		assert.equal(message.source, shown);
		assert.equal(message.warning, undefined);
	}
});

for (const [name, branch] of Object.entries({
	missing: {},
	empty: { shown: '', submitted: '' },
	contradictory: { shown: 'feature/x', submitted: 'main' },
	shortened: { shown: 'feature/lo…' },
	'fork prefix': { shown: 'group/project:main' },
	'target shown instead of source': { shown: 'feature/base', target: 'feature/base' },
})) {
	test(`unknown source asks with a warning only for selected options: ${name}`, async () => {
		const app = setup(squash, false, { stored: longLived, ...branch });
		await settle();
		assert.equal(app.dispatch('submit').prevented, true);
		const message = JSON.parse(app.messages[0]);
		assert.equal(message.source, undefined);
		assert.match(message.warning, /Nie udało się odczytać brancha źródłowego/);

		const unselected = setup([], false, { stored: longLived, ...branch });
		await settle();
		assert.equal(unselected.dispatch('submit').prevented, false);
	});
}

test('missing, damaged, unreadable and not yet loaded lists protect every branch', async () => {
	for (const stored of [undefined, 'main', [], [''], [1], new Error('storage')]) {
		const app = setup(squash, false, { stored, shown: 'feature/x' });
		await settle();
		assert.equal(app.dispatch('submit').prevented, true);
	}
	const loading = setup(squash, false, { stored: longLived, shown: 'feature/x' });
	assert.equal(loading.dispatch('submit').prevented, true);
});

test('the default list does not warn about an unknown source', () => {
	const app = setup(squash);
	app.dispatch('submit');
	assert.equal(JSON.parse(app.messages[0]).warning, undefined);
});

test('changing the source while the dialog is open needs a new confirmation', async () => {
	const app = setup(squash, true, { stored: longLived, shown: 'develop' });
	await settle();
	app.dispatch('click');
	app.branch.shown = 'main';
	await settle();
	assert.deepEqual(app.messages.map(message => JSON.parse(message).source), ['develop', 'main']);
});
