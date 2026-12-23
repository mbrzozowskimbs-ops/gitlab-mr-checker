'use strict';

// Firefox exposes promise-based `browser`; Chrome MV3 returns promises from `chrome`.
const extensionApi = globalThis.browser ?? globalThis.chrome;

function gitlabOrigin(value) {
	let url;
	try {
		url = new URL(value.trim());
	} catch {
		throw new Error('Wpisz pełny adres, np. https://gitlab.example.com');
	}
	if (url.protocol !== 'https:' || url.username || url.password || url.port
		|| url.pathname !== '/' || url.search || url.hash || url.hostname.includes('*')) {
		throw new Error('Podaj wyłącznie adres HTTPS serwera, bez loginu, portu, ścieżki i parametrów.');
	}
	return url.origin;
}

const allBranches = '*';
// Never part of a readable branch name. Git forbids all of these except "…", which marks a shortened name.
const impossibleInBranch = /[\s:~^?[\\…]|\.\.|^\/|\/$|\/\//;

// A pattern that can never match would silently disable protection. Git allows "," and ";",
// but here they almost certainly separate several names typed in one line.
function validPattern(pattern) {
	return typeof pattern === 'string' && pattern !== '' && !impossibleInBranch.test(pattern) && !/[,;]/.test(pattern);
}

function branchPatterns(text) {
	const patterns = [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))];
	if (!patterns.length) throw new Error('Podaj co najmniej jeden branch źródłowy. * oznacza wszystkie branche.');
	const invalid = patterns.find(pattern => !validPattern(pattern));
	if (invalid !== undefined) {
		throw new Error(`Nieprawidłowy wzorzec brancha: „${invalid}”. Wpisz każdy branch w osobnej linii, bez spacji, przecinków i znaków niedozwolonych w nazwie brancha.`);
	}
	return patterns;
}

// Missing or damaged settings protect every branch.
function storedBranchPatterns(value) {
	return Array.isArray(value) && value.length && value.every(validPattern) ? value : [allBranches];
}
