const { cpSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { firefoxUpdateManifestUrl } = require('./firefox-release.cjs');

const root = path.resolve(__dirname, '..');
const targets = ['firefox', 'chrome'];
const target = process.argv[2];

if (process.argv.length !== 3 || !targets.includes(target)) {
  console.error(`Użycie: node scripts/build.cjs <${targets.join('|')}>`);
  process.exit(1);
}

const output = path.join(root, 'dist', target);
const browserSource = path.join(root, 'browsers', target);
const repository = process.env.GITHUB_REPOSITORY;
const updateUrl = target === 'firefox' && repository !== undefined ? firefoxUpdateManifestUrl(repository) : undefined;
const manifestToGenerate = updateUrl && path.join(browserSource, 'manifest.json');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync(path.join(root, 'src'), output, { recursive: true });
// Browser-specific files (manifest, Chrome service worker) override shared ones; notes stay out.
cpSync(browserSource, output, {
  recursive: true,
  filter: source => source !== manifestToGenerate && path.basename(source) !== 'README.md',
});
if (manifestToGenerate) {
  const manifest = require(manifestToGenerate);
  manifest.browser_specific_settings.gecko.update_url = updateUrl;
  writeFileSync(path.join(output, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
}
console.log(`Gotowe rozszerzenie: ${output}`);
