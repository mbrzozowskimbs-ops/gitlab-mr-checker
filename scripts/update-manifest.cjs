const firefox = require('../browsers/firefox/manifest.json');

const { version } = firefox;
const { id } = firefox.browser_specific_settings.gecko;
const repository = process.env.GITHUB_REPOSITORY;

if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Wersja Firefox musi mieć format X.Y.Z.');
if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '')) {
  throw new Error('Ustaw GITHUB_REPOSITORY w formacie właściciel/repozytorium.');
}

const updateLink = `https://github.com/${repository}/releases/download/v${version}/gitlab-mr-checker-${version}-firefox.xpi`;
const manifest = {
  addons: {
    [id]: {
      updates: [{ version, update_link: updateLink }],
    },
  },
};

process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
