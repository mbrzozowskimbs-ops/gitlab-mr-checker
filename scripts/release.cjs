const firefoxVersionPattern = /^\d+\.\d+\.\d+$/;
const updateManifestName = 'updates.json';

function assertFirefoxVersion(version) {
  if (!firefoxVersionPattern.test(version)) throw new Error('Wersja Firefox musi mieć format X.Y.Z.');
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
  assertFirefoxVersion, firefoxVersionPattern, archiveNames, releaseAssetNames, missingReleaseAssets,
  firefoxUpdateManifestUrl, firefoxUpdateXpiUrl,
};
