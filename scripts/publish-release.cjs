const { execFileSync } = require('node:child_process');
const { assertFirefoxVersion, firefoxVersionPattern, missingFirefoxReleaseAssets } = require('./firefox-release.cjs');

function latestFlag(releases, version) {
  const newer = releases.some(({ draft, prerelease, tag_name: releaseTag }) => {
    const releaseVersion = releaseTag.slice(1);
    return !draft && !prerelease && releaseTag.startsWith('v') && firefoxVersionPattern.test(releaseVersion) &&
      releaseVersion.localeCompare(version, 'en', { numeric: true }) > 0;
  });
  return `--latest=${!newer}`;
}

function publishRelease({ version, commit, gh }) {
  assertFirefoxVersion(version);
  if (!commit) throw new Error('Ustaw GITHUB_SHA na commit wydania.');

  const tag = `v${version}`;
  const releases = JSON.parse(gh(['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/releases?per_page=100'])).flat();
  const matching = releases.filter(release => release.tag_name === tag);
  const existing = matching.find(release => !release.draft) ?? matching[0];
  const files = missingFirefoxReleaseAssets(version, existing ? existing.assets : []).map(name => `target/${name}`);

  if (!existing) {
    gh(['release', 'create', tag, ...files, '--target', commit, '--generate-notes', latestFlag(releases, version)]);
    return;
  }

  if (files.length) gh(['release', 'upload', tag, ...files, '--clobber']);
  if (existing.draft) gh(['release', 'edit', tag, '--target', commit, '--draft=false', latestFlag(releases, version)]);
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
