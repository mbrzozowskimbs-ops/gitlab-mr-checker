const firefox = require('../browsers/firefox/manifest.json');
const { firefoxUpdateXpiUrl, manifestVersion, projectVersion } = require('./release.cjs');

const version = manifestVersion(projectVersion());
const { id, strict_min_version } = firefox.browser_specific_settings.gecko;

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
