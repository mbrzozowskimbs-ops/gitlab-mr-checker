'use strict';

const input = document.querySelector('#origin');
const branches = document.querySelector('#branches');
const status = document.querySelector('#status');
const button = document.querySelector('button');

document.querySelector('#version').textContent = `Wersja ${extensionApi.runtime.getManifest().version} · `;

extensionApi.storage.local.get(['origin', 'sourceBranches']).then(({ origin, sourceBranches }) => {
	if (origin && !input.value) input.value = origin;
	if (!branches.value) branches.value = storedBranchPatterns(sourceBranches).join('\n');
}).catch(() => { status.textContent = 'Nie udało się odczytać ustawień.'; });

document.querySelector('#settings').addEventListener('submit', async event => {
	event.preventDefault();
	button.disabled = true;
	try {
		const origin = gitlabOrigin(input.value);
		const sourceBranches = branchPatterns(branches.value);
		// Must be called before any await: browsers require a user gesture.
		const granted = await extensionApi.permissions.request({ origins: [`${origin}/*`] });
		if (!granted) {
			status.textContent = 'Nie przyznano dostępu. Ustawienia nie zostały zmienione.';
			return;
		}
		const previous = await extensionApi.storage.local.get('origin');
		await extensionApi.storage.local.set({ origin, sourceBranches });
		const result = await extensionApi.runtime.sendMessage({ type: 'configure' });
		if (!result?.active) throw new Error('Nie udało się włączyć ochrony. Spróbuj zapisać ponownie.');
		if (previous.origin && previous.origin !== origin) {
			await extensionApi.permissions.remove({ origins: [`${previous.origin}/*`] });
		}
		input.value = origin;
		branches.value = sourceBranches.join('\n');
		status.textContent = 'Zapisano lokalnie. Odśwież wszystkie otwarte karty GitLaba.';
	} catch (error) {
		status.textContent = error.message || 'Nie udało się zapisać ustawień. Spróbuj ponownie.';
	} finally {
		button.disabled = false;
	}
});
