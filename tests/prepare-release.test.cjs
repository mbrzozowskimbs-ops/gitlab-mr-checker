const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { prepareRelease, amoJwt } = require('../scripts/prepare-release.cjs');
const firefox = require('../browsers/firefox/manifest.json');

const options = {
  version: '1.6.0', addonId: 'checker@example.invalid',
  amoCredentials: { issuer: 'user:1:2', secret: 'amo-secret' },
  repository: 'example/checker', githubToken: 'test-token',
};
const assets = ['gitlab-mr-checker-1.6.0-firefox.zip', 'gitlab-mr-checker-1.6.0-firefox.xpi', 'updates.json']
  .map(name => ({ name }));

function fetchStub({ amo, github = () => assert.fail('no GitHub lookup expected') }) {
  const requests = [];
  return {
    requests,
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return url.startsWith('https://addons.mozilla.org/') ? amo() : github();
    },
  };
}

test('version missing in AMO requests publication with an authenticated lookup', async () => {
  const stub = fetchStub({ amo: () => new Response('', { status: 404 }) });
  assert.deepEqual(await prepareRelease({ ...options, fetchImpl: stub.fetchImpl }), { version: '1.6.0', state: 'new' });
  assert.match(stub.requests[0].url, /checker%40example\.invalid\/versions\/1\.6\.0\/$/);
  assert.match(stub.requests[0].init.headers.Authorization, /^JWT [\w-]+\.[\w-]+\.[\w-]+$/);
});

test('version in AMO with ZIP, XPI and updates.json in its GitHub Release is released', async () => {
  const stub = fetchStub({ amo: () => Response.json({}), github: () => Response.json({ assets }) });
  assert.deepEqual(await prepareRelease({ ...options, fetchImpl: stub.fetchImpl }), { version: '1.6.0', state: 'released' });
  assert.match(stub.requests[1].url, /example\/checker\/releases\/tags\/v1\.6\.0$/);
});

test('version in AMO without a finished GitHub Release needs completion, not resubmission', async () => {
  for (const github of [() => new Response('', { status: 404 }), () => Response.json({ assets: [] }),
    ...assets.map(missing => () => Response.json({ assets: assets.filter(asset => asset !== missing) }))]) {
    const stub = fetchStub({ amo: () => Response.json({}), github });
    assert.equal((await prepareRelease({ ...options, fetchImpl: stub.fetchImpl })).state, 'incomplete');
  }
});

test('Firefox update manifest points to the signed XPI for the packaged add-on ID and version', () => {
  const repository = 'mbrzozowskimbs-ops/gitlab-mr-checker';
  const { id, update_url: updateUrl } = firefox.browser_specific_settings.gecko;
  const { version } = firefox;
  assert.equal(updateUrl, `https://github.com/${repository}/releases/latest/download/updates.json`);
  const output = execFileSync(process.execPath, [require.resolve('../scripts/update-manifest.cjs')], {
    env: { ...process.env, GITHUB_REPOSITORY: repository },
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(output), {
    addons: {
      [id]: {
        updates: [{
          version,
          update_link: `https://github.com/${repository}/releases/download/v${version}/gitlab-mr-checker-${version}-firefox.xpi`,
        }],
      },
    },
  });
});

test('rejects malformed versions before any publication', async () => {
  await assert.rejects(prepareRelease({ ...options, version: '1.6' }), /X\.Y\.Z/);
});

test('requires AMO credentials', async () => {
  await assert.rejects(prepareRelease({ ...options, amoCredentials: undefined }), /AMO_JWT_SECRET/);
});

test('API failures are not mistaken for a missing version or release', async () => {
  const amoDown = fetchStub({ amo: () => new Response('', { status: 401 }) });
  await assert.rejects(prepareRelease({ ...options, fetchImpl: amoDown.fetchImpl }), /AMO.*401/);
  const githubDown = fetchStub({ amo: () => Response.json({}), github: () => new Response('', { status: 503 }) });
  await assert.rejects(prepareRelease({ ...options, fetchImpl: githubDown.fetchImpl }), /GitHub.*503/);
});

test('AMO JWT is signed with HS256 and expires within five minutes', () => {
  const token = amoJwt({ issuer: 'user:1:2', secret: 'amo-secret' }, () => 1_700_000_000_000);
  const [header, payload, signature] = token.split('.');
  assert.equal(signature, createHmac('sha256', 'amo-secret').update(`${header}.${payload}`).digest('base64url'));
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  assert.equal(claims.iss, 'user:1:2');
  assert.equal(claims.iat, 1_700_000_000);
  assert.ok(claims.exp - claims.iat <= 300);
  assert.ok(claims.jti);
});
