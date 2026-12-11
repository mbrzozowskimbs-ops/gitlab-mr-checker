const { execFileSync } = require('node:child_process');
const { assertFirefoxVersion, firefoxVersionPattern, releaseAssetNames, missingReleaseAssets } = require('./release.cjs');

function shouldMakeLatest(releases, version) {
  const newer = releases.some(({ draft, prerelease, tag_name: releaseTag }) => {
    const releaseVersion = releaseTag.slice(1);
    return !draft && !prerelease && releaseTag.startsWith('v') && firefoxVersionPattern.test(releaseVersion) &&
      releaseVersion.localeCompare(version, 'en', { numeric: true }) > 0;
  });
  return !newer;
}

function completeDraft({ id, tag, version, commit, latest, gh }) {
  const endpoint = `repos/{owner}/{repo}/releases/${id}`;
  const assetEndpoint = `https://uploads.github.com/${endpoint}/assets`;

  function readDraft() {
    const release = JSON.parse(gh(['api', endpoint]));
    if (release.id !== id || release.tag_name !== tag || release.draft !== true) {
      throw new Error(`Wydanie ${tag} zmieniło się podczas ponowienia. Sprawdź jego stan przed kolejną próbą.`);
    }
    return { assets: release.assets, missing: missingReleaseAssets(version, release.assets) };
  }

  let draft = readDraft();
  for (const name of draft.missing) {
    if (!draft.missing.includes(name)) continue;

    // Delete by asset ID so a concurrent upload under the same name is preserved.
    const incomplete = draft.assets.find(asset => asset.name === name);
    if (incomplete) {
      gh(['api', '--method', 'DELETE', `repos/{owner}/{repo}/releases/assets/${incomplete.id}`]);
      draft = readDraft();
      if (!draft.missing.includes(name)) continue;
    }

    gh(['api', '--method', 'POST', `${assetEndpoint}?name=${encodeURIComponent(name)}`,
      '--header', 'Content-Type: application/octet-stream', '--input', `target/${name}`]);
    draft = readDraft();
  }

  if (draft.missing.length) {
    throw new Error(`Szkic wydania ${tag} nadal ma brakujące lub niekompletne pliki.`);
  }
  gh(['api', '--method', 'PATCH', endpoint, '--field', 'draft=false',
    '--raw-field', `target_commitish=${commit}`, '--raw-field', `make_latest=${latest}`]);
}

function publishRelease({ version, commit, gh }) {
  assertFirefoxVersion(version);
  if (!commit) throw new Error('Ustaw GITHUB_SHA na commit wydania.');

  const tag = `v${version}`;
  const releases = JSON.parse(gh(['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/releases?per_page=100'])).flat();
  const matching = releases.filter(release => release.tag_name === tag);
  const existing = matching.find(release => !release.draft) ?? matching[0];

  if (!existing) {
    const files = releaseAssetNames(version).map(name => `target/${name}`);
    gh(['release', 'create', tag, ...files, '--target', commit, '--generate-notes', `--latest=${shouldMakeLatest(releases, version)}`]);
    return;
  }

  if (!existing.draft) {
    if (missingReleaseAssets(version, existing.assets).length) {
      throw new Error(`Opublikowane wydanie ${tag} wymaga ręcznego uzupełnienia według README.`);
    }
    return;
  }

  completeDraft({ id: existing.id, tag, version, commit, latest: shouldMakeLatest(releases, version), gh });
}

if (require.main === module) {
  function gh(args) {
    return execFileSync('gh', args, {
      encoding: 'utf8',
      stdio: args[0] === 'api' ? ['ignore', 'pipe', 'inherit'] : 'inherit',
      maxBuffer: 10 * 1024 * 1024,
    });
  }
  publishRelease({ version: process.env.VERSION, commit: process.env.GITHUB_SHA, gh });
}

module.exports = { publishRelease };
