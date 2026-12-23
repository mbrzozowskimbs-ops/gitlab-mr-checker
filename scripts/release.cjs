const { readFileSync } = require('node:fs');
const path = require('node:path');

const firefoxVersionPattern = /^\d+\.\d+\.\d+$/;
const snapshotSuffix = /-SNAPSHOT$/;
const updateManifestName = 'updates.json';

function assertFirefoxVersion(version) {
  if (snapshotSuffix.test(version)) {
    throw new Error(`Wersja ${version} jest robocza. Przed wydaniem usuń -SNAPSHOT z pom.xml.`);
  }
  if (!firefoxVersionPattern.test(version)) throw new Error('Wersja musi mieć format X.Y.Z.');
}

// Browsers accept only numbers in manifests, so a development version loses its suffix there.
function manifestVersion(version) {
  return version.replace(snapshotSuffix, '');
}

// pom.xml is the only place that stores the version; builds copy it into the manifests.
function projectVersion(pom = readFileSync(path.resolve(__dirname, '../pom.xml'), 'utf8')) {
  const version = pom.match(/<artifactId>gitlab-mr-checker<\/artifactId>\s*<version>([^<]+)<\/version>/)?.[1];
  if (!firefoxVersionPattern.test(manifestVersion(version ?? ''))) {
    throw new Error('Wersja w pom.xml musi mieć format X.Y.Z lub X.Y.Z-SNAPSHOT.');
  }
  return version;
}

function archiveNames(version) {
  const packageName = `gitlab-mr-checker-${version}`;
  return {
    firefoxZip: `${packageName}-firefox.zip`,
    firefoxXpi: `${packageName}-firefox.xpi`,
    chromeZip: `${packageName}-chrome.zip`,
  };
}

function releaseAssetNames(version) {
  const { firefoxZip, firefoxXpi, chromeZip } = archiveNames(version);
  return [firefoxZip, firefoxXpi, updateManifestName, chromeZip];
}

function missingReleaseAssets(version, assets) {
  const uploaded = new Set(assets.filter(asset => asset.state === 'uploaded' && asset.size > 0).map(asset => asset.name));
  return releaseAssetNames(version).filter(name => !uploaded.has(name));
}

function firefoxReleaseUrl(repository) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '')) {
    throw new Error('Ustaw GITHUB_REPOSITORY w formacie właściciel/repozytorium.');
  }
  return `https://github.com/${repository}/releases`;
}

function firefoxUpdateManifestUrl(repository) {
  return `${firefoxReleaseUrl(repository)}/latest/download/${updateManifestName}`;
}

function firefoxUpdateXpiUrl(repository, version) {
  return `${firefoxReleaseUrl(repository)}/download/v${version}/${archiveNames(version).firefoxXpi}`;
}

module.exports = {
  assertFirefoxVersion, firefoxVersionPattern, manifestVersion, projectVersion, archiveNames, releaseAssetNames, missingReleaseAssets,
  firefoxUpdateManifestUrl, firefoxUpdateXpiUrl,
};
