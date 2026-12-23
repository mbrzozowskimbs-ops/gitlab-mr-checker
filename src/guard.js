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

	// The create form submits the source branch; the edit form only shows it as "From … into".
	function sourceBranch(form) {
		const shown = form.querySelector('.branch-selector code')?.textContent.trim();
		const submitted = [...form.querySelectorAll('input[name="merge_request[source_branch]"]')].map(input => input.value);
		const target = form.querySelector('input[name="merge_request[target_branch]"]')?.value;
		// If GitLab stops showing the source, the first name may be the target.
		if (!submitted.length && shown === target) return undefined;
		return MRGuardBranches.agreed(shown === undefined ? submitted : [shown, ...submitted]);
	}

	function signatureOf(form, options = selectedOptions(form), source = sourceBranch(form)) {
		return JSON.stringify([formAction(form).href, options, source ?? null]);
	}

	// `button` is set only when the check comes from a click.
	function check(event, form, button) {
		if (!form?.matches('form')) return;
		const action = formAction(form);
		if (action.origin !== new URL(location.href).origin
			|| !/\/merge_requests(?:\/\d+)?\/?$/.test(action.pathname)) return;

		const options = selectedOptions(form);
		if (!options.length) return;
		const source = sourceBranch(form);
		if (!MRGuardBranches.needsCheck(source)) return;
		const signature = signatureOf(form, options, source);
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
		MRGuardUI.ask({
			title: 'Zapisać MR z tymi opcjami?', options, source, confirmLabel: 'Zapisz MR',
			warning: MRGuardBranches.warning(source),
		}).then(confirmed => {
			if (!confirmed || !form.isConnected || page !== location.href) return;
			if (signature !== signatureOf(form)) {
				// Recheck changed settings or source branch rather than approving a stale selection.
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
