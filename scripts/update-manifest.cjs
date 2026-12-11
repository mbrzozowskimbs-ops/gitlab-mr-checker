const firefox = require('../browsers/firefox/manifest.json');
const { assertFirefoxVersion, firefoxUpdateXpiUrl } = require('./firefox-release.cjs');

const { version } = firefox;
const { id, strict_min_version } = firefox.browser_specific_settings.gecko;

assertFirefoxVersion(version);
const manifest = {
  addons: {
    [id]: {
      updates: [{
        version,
        update_link: firefoxUpdateXpiUrl(process.env.GITHUB_REPOSITORY, version),
        applications: { gecko: { strict_min_version } },
      }],
    },
  },
};

process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
