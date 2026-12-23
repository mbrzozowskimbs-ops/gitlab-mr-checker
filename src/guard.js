(() => {
	'use strict';

	const labels = new Map([
		['merge_request[force_remove_source_branch]', MRGuardUI.labels.removeBranch],
		['merge_request[remove_source_branch]', MRGuardUI.labels.removeBranch],
		['merge_request[squash]', MRGuardUI.labels.squash],
	]);
	const approvedClicks = new WeakMap();
	const replaying = new WeakSet();

	function selectedOptions(form) {
		return [...new Set([...form.querySelectorAll('input[type="checkbox"]')]
			.filter(input => input.checked && labels.has(input.name))
			.map(input => labels.get(input.name)))];
	}

	function formAction(form) {
		return new URL(form.getAttribute('action') || location.href, location.href);
	}

	function signatureOf(form, options = selectedOptions(form)) {
		return JSON.stringify([formAction(form).href, options]);
	}

	// `button` is set only when the check comes from a click.
	function check(event, form, button) {
		if (!form?.matches('form')) return;
		const action = formAction(form);
		if (action.origin !== new URL(location.href).origin
			|| !/\/merge_requests(?:\/\d+)?\/?$/.test(action.pathname)) return;

		const options = selectedOptions(form);
		if (!options.length) return;
		const signature = signatureOf(form, options);
		// A submit button generates click, then submit in the same browser task.
		// Consume approval once; the replay's finally block also clears unused approval.
		if (!button && approvedClicks.get(form) === signature) {
			approvedClicks.delete(form);
			return;
		}
		approvedClicks.delete(form);
		event.preventDefault();
		event.stopImmediatePropagation();
		const page = location.href;
		const submitter = event.submitter;
		MRGuardUI.ask({ title: 'Zapisać MR z tymi opcjami?', options, confirmLabel: 'Zapisz MR' }).then(confirmed => {
			if (!confirmed || !form.isConnected || page !== location.href) return;
			if (signature !== signatureOf(form)) {
				// Recheck changed settings rather than approving a stale selection.
				if (button?.isConnected) button.click();
				else form.requestSubmit(submitter || undefined);
				return;
			}
			approvedClicks.set(form, signature);
			try {
				if (button?.isConnected) {
					replaying.add(button);
					button.click();
				} else if (!button) form.requestSubmit(submitter || undefined);
			} finally {
				if (button) replaying.delete(button);
				approvedClicks.delete(form);
			}
		});
	}

	// Delegation also handles forms inserted later by GitLab navigation.
	document.addEventListener('click', event => {
		if (event.button !== 0) return;
		const button = event.target.closest?.('button, input[type="submit"], input[type="image"]');
		if (!button || !['submit', 'image'].includes(button.type)) return;
		if (replaying.has(button)) { replaying.delete(button); return; }
		check(event, button.form, button);
	}, true);
	document.addEventListener('submit', event => check(event, event.target), true);
})();
