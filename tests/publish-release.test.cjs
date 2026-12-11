const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publishRelease } = require('../scripts/publish-release.cjs');

const version = '1.9.9';
const commit = 'a'.repeat(40);
const tag = `v${version}`;
const packageName = `gitlab-mr-checker-${version}-firefox`;
const chromeZip = `gitlab-mr-checker-${version}-chrome.zip`;
const assets = [`${packageName}.zip`, `${packageName}.xpi`, 'updates.json', chromeZip]
  .map(name => ({ name, state: 'uploaded', size: 12 }));
const files = assets.map(({ name }) => `target/${name}`);
const list = ['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/releases?per_page=100'];

function callsFor(pages) {
  const calls = [];
  publishRelease({ version, commit, gh: args => {
    calls.push(args);
    if (args[0] === 'api') return JSON.stringify(pages);
  } });
  return calls;
}

test('a new highest stable release becomes latest even when higher versions are drafts or prereleases', () => {
  const releases = [{ tag_name: 'v1.9.8' }, { tag_name: 'v2.0.0', draft: true },
    { tag_name: 'v2.1.0', prerelease: true }];
  assert.deepEqual(callsFor([releases]), [list,
    ['release', 'create', tag, ...files, '--target', commit, '--generate-notes', '--latest=true']]);
});

test('an older release cannot become latest when a higher stable release is on another page', () => {
  assert.deepEqual(callsFor([[{ tag_name: 'v1.9.8' }], [{ tag_name: 'v1.10.0' }]]), [list,
    ['release', 'create', tag, ...files, '--target', commit, '--generate-notes', '--latest=false']]);
});

test('retry replaces an unfinished asset and publishes the older draft without making it latest', () => {
  const releases = [{ tag_name: tag, draft: true, assets: assets.map(asset =>
    asset.name === 'updates.json' ? { ...asset, state: 'starter', size: 0 } : asset) },
    { tag_name: 'v1.10.0' }];
  assert.deepEqual(callsFor([releases]), [list,
    ['release', 'upload', tag, 'target/updates.json', '--clobber'],
    ['release', 'edit', tag, '--target', commit, '--draft=false', '--latest=false']]);
});

test('retry publishes a complete draft without uploading its assets again', () => {
  assert.deepEqual(callsFor([[{ tag_name: tag, draft: true, assets }]]), [list,
    ['release', 'edit', tag, '--target', commit, '--draft=false', '--latest=true']]);
});

test('retry preserves a complete published release even when there is a draft with the same tag', () => {
  const releases = [{ tag_name: tag, draft: true, assets: [] }, { tag_name: tag, draft: false, assets }];
  assert.deepEqual(callsFor([releases]), [list]);
});

test('retry uploads only the missing Chrome ZIP to an already published release', () => {
  const release = { tag_name: tag, assets: assets.filter(asset => asset.name !== chromeZip) };
  assert.deepEqual(callsFor([[release]]), [list,
    ['release', 'upload', tag, `target/${chromeZip}`, '--clobber']]);
});

test('a failed asset upload leaves the draft unpublished', () => {
  const calls = [];
  assert.throws(() => publishRelease({ version, commit, gh: args => {
    calls.push(args);
    if (args[0] === 'api') return JSON.stringify([[{ tag_name: tag, draft: true, assets: [] }]]);
    throw new Error('upload failed');
  } }), /upload failed/);
  assert.deepEqual(calls, [list, ['release', 'upload', tag, ...files, '--clobber']]);
});
