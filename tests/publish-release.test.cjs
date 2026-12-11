const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publishRelease } = require('../scripts/publish-release.cjs');

const version = '1.9.9';
const commit = 'a'.repeat(40);
const tag = `v${version}`;
const packageName = `gitlab-mr-checker-${version}-firefox`;
const chromeZip = `gitlab-mr-checker-${version}-chrome.zip`;
const assets = [`${packageName}.zip`, `${packageName}.xpi`, 'updates.json', chromeZip]
  .map((name, index) => ({ id: index + 10, name, state: 'uploaded', size: 12 }));
const files = assets.map(({ name }) => `target/${name}`);
const list = ['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/releases?per_page=100'];
const endpoint = 'repos/{owner}/{repo}/releases/123';
const read = ['api', endpoint];
const draft = { id: 123, tag_name: tag, draft: true, assets };
const draftWithoutChromeZip = { ...draft, assets: assets.filter(asset => asset.name !== chromeZip) };

function upload(name) {
  return ['api', '--method', 'POST', `https://uploads.github.com/${endpoint}/assets?name=${name}`,
    '--header', 'Content-Type: application/octet-stream', '--input', `target/${name}`];
}

function publish(latest) {
  return ['api', '--method', 'PATCH', endpoint, '--field', 'draft=false',
    '--raw-field', `target_commitish=${commit}`, '--raw-field', `make_latest=${latest}`];
}

function callsFor(pages, ...snapshots) {
  const calls = [];
  publishRelease({ version, commit, gh: args => {
    calls.push(args);
    if (args[1] === '--paginate') return JSON.stringify(pages);
    if (args[1] === endpoint) return JSON.stringify(snapshots.shift());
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
  const updates = assets.find(asset => asset.name === 'updates.json');
  const withoutUpdates = assets.filter(asset => asset !== updates);
  const incomplete = { ...draft, assets: [...withoutUpdates, { ...updates, state: 'starter', size: 0 }] };
  assert.deepEqual(callsFor([[incomplete, { tag_name: 'v1.10.0' }]], incomplete, { ...draft, assets: withoutUpdates }, draft), [
    list, read, ['api', '--method', 'DELETE', `repos/{owner}/{repo}/releases/assets/${updates.id}`],
    read, upload('updates.json'), read, publish(false),
  ]);
});

test('retry publishes a complete draft without uploading its assets again', () => {
  assert.deepEqual(callsFor([[draft]], draft), [list, read, publish(true)]);
});

test('retry preserves a complete published release even when there is a draft with the same tag', () => {
  const releases = [{ tag_name: tag, draft: true, assets: [] }, { tag_name: tag, draft: false, assets }];
  assert.deepEqual(callsFor([releases]), [list]);
});

test('retry uploads the missing Chrome ZIP before publishing the draft', () => {
  assert.deepEqual(callsFor([[draftWithoutChromeZip]], draftWithoutChromeZip, draft), [
    list, read, upload(chromeZip), read, publish(true),
  ]);
});

test('retry preserves a Chrome ZIP uploaded after the release list was read', () => {
  assert.deepEqual(callsFor([[draftWithoutChromeZip]], draft), [list, read, publish(true)]);
});

test('retry preserves a replacement uploaded after removing the incomplete Chrome ZIP', () => {
  const starter = { id: 20, name: chromeZip, state: 'starter', size: 0 };
  const incomplete = { ...draft, assets: [...draftWithoutChromeZip.assets, starter] };
  assert.deepEqual(callsFor([[incomplete]], incomplete, draft), [
    list, read, ['api', '--method', 'DELETE', `repos/{owner}/{repo}/releases/assets/${starter.id}`], read, publish(true),
  ]);
});

test('retry stops if the draft was published or retagged after the release list was read', () => {
  for (const changed of [{ ...draft, draft: false }, { ...draft, tag_name: 'v2.0.0' }]) {
    const calls = [];
    assert.throws(() => publishRelease({ version, commit, gh: args => {
      calls.push(args);
      return JSON.stringify(args[1] === '--paginate' ? [[draft]] : changed);
    } }), /zmieniło się podczas ponowienia/);
    assert.deepEqual(calls, [list, read]);
  }
});

test('retry reports a published release missing the Chrome ZIP without modifying it', () => {
  const release = { ...draftWithoutChromeZip, draft: false };
  const calls = [];
  assert.throws(() => publishRelease({ version, commit, gh: args => {
    calls.push(args);
    return JSON.stringify([[release]]);
  } }), /wymaga ręcznego uzupełnienia/);
  assert.deepEqual(calls, [list]);
});

test('a failed asset upload leaves the draft unpublished', () => {
  const calls = [];
  assert.throws(() => publishRelease({ version, commit, gh: args => {
    calls.push(args);
    if (args[1] === '--paginate') return JSON.stringify([[draftWithoutChromeZip]]);
    if (args[1] === endpoint) return JSON.stringify(draftWithoutChromeZip);
    throw new Error('upload failed');
  } }), /upload failed/);
  assert.deepEqual(calls, [list, read, upload(chromeZip)]);
});
