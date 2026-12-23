const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { manifestVersion, projectVersion } = require('../scripts/release.cjs');

const root = path.resolve(__dirname, '..');
const script = path.join(root, 'scripts/build.cjs');
const sharedFiles = ['guard.js', 'merge-guard.js', 'dialog.js', 'branches.js', 'settings.js', 'background.js', 'options.js', 'options.html', 'options.css', 'icons/icon-48.png'];

// Source manifests have no version; builds add the one from pom.xml.
function sourceManifest(browser, version) {
  const manifest = JSON.parse(readFileSync(path.join(root, `browsers/${browser}/manifest.json`)));
  assert.equal('version' in manifest, false);
  return { ...manifest, version };
}

// Every browser build ships unchanged shared code and leaves development files out.
function assertSharedAssets(output) {
  for (const file of sharedFiles) {
    assert.deepEqual(readFileSync(path.join(output, file)), readFileSync(path.join(root, 'src', file)));
  }
  for (const file of ['tests', 'docs', 'scripts', 'README.md']) {
    assert.equal(readdirSync(output).includes(file), false);
  }
}

test('Firefox build contains runtime assets and the browser manifest with the project version', () => {
  const env = { ...process.env };
  delete env.GITHUB_REPOSITORY;
  execFileSync(process.execPath, [script, 'firefox'], { cwd: root, env });
  const output = path.join(root, 'dist/firefox');
  const manifest = JSON.parse(readFileSync(path.join(output, 'manifest.json')));
  assert.deepEqual(manifest, sourceManifest('firefox', manifestVersion(projectVersion())));
  for (const file of manifest.background.scripts) readFileSync(path.join(output, file));
  readFileSync(path.join(output, manifest.options_ui.page));
  for (const file of Object.values(manifest.icons)) readFileSync(path.join(output, file));
  assert.equal(readdirSync(output).includes('service-worker.js'), false);
  assertSharedAssets(output);
});

test('Firefox fork build and update manifest use the same release repository and compatibility', () => {
  const repository = 'example/checker-fork';
  const env = { ...process.env, GITHUB_REPOSITORY: repository };
  execFileSync(process.execPath, [script, 'firefox'], { cwd: root, env });
  const packaged = JSON.parse(readFileSync(path.join(root, 'dist/firefox/manifest.json')));
  const { version } = packaged;
  const { id, update_url, strict_min_version } = packaged.browser_specific_settings.gecko;
  const releaseUrl = `https://github.com/${repository}/releases`;
  assert.equal(version, manifestVersion(projectVersion()));
  assert.equal(update_url, `${releaseUrl}/latest/download/updates.json`);

  const output = execFileSync(process.execPath, [require.resolve('../scripts/update-manifest.cjs')], {
    cwd: root, env, encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(output), {
    addons: {
      [id]: {
        updates: [{
          version,
          update_link: `${releaseUrl}/download/v${version}/gitlab-mr-checker-${version}-firefox.xpi`,
          applications: { gecko: { strict_min_version } },
        }],
      },
    },
  });
});

test('Chrome build contains shared assets, the MV3 manifest and its service worker', () => {
  execFileSync(process.execPath, [script, 'chrome'], { cwd: root });
  const output = path.join(root, 'dist/chrome');
  const manifest = JSON.parse(readFileSync(path.join(output, 'manifest.json')));
  assert.deepEqual(manifest, sourceManifest('chrome', manifestVersion(projectVersion())));
  assert.equal(manifest.manifest_version, 3);
  const worker = readFileSync(path.join(output, manifest.background.service_worker), 'utf8');
  const imported = worker.match(/importScripts\(([^)]*)\)/)[1].match(/'[^']+'/g).map(name => name.slice(1, -1));
  assert.deepEqual(imported, ['settings.js', 'background.js']);
  for (const file of imported) readFileSync(path.join(output, file));
  readFileSync(path.join(output, manifest.options_ui.page));
  for (const file of [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) {
    readFileSync(path.join(output, file));
  }
  assertSharedAssets(output);
});

test('the project version comes from pom.xml and must have the X.Y.Z or X.Y.Z-SNAPSHOT format', () => {
  const pom = version => `<project><modelVersion>4.0.0</modelVersion>
    <artifactId>gitlab-mr-checker</artifactId>
    ${version}
    <plugin><artifactId>other</artifactId><version>9.9.9</version></plugin></project>`;
  assert.equal(projectVersion(pom('<version>2.3.4</version>')), '2.3.4');
  assert.equal(projectVersion(pom('<version>2.3.4-SNAPSHOT</version>')), '2.3.4-SNAPSHOT');
  for (const invalid of ['<version>2.3.4-snapshot</version>', '<version>2.3.4-RC1</version>', '<version>2.3-SNAPSHOT</version>', '<version>2.3.4-SNAPSHOT-SNAPSHOT</version>',
    '<version>2.3</version>', '']) {
    assert.throws(() => projectVersion(pom(invalid)), /X\.Y\.Z/);
  }
});

test('manifests get the version without the development suffix', () => {
  assert.equal(manifestVersion('2.3.4-SNAPSHOT'), '2.3.4');
  assert.equal(manifestVersion('2.3.4'), '2.3.4');
});

test('unsupported targets fail with a clear usage message', () => {
  const result = spawnSync(process.execPath, [script, 'safari'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Użycie: .*firefox\|chrome/);
});
