import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import dns, { type LookupAddress, type LookupOptions } from 'node:dns';
import { once, EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { config } from '../../config/index.js';
import { WebhookDeliveryModel } from '../../database/models.js';
import { WebhookService } from './webhook.service.js';

const webhook = new WebhookService();
const endpoint = {
  url: 'https://merchant.test/webhook',
  secret: 'fixture-webhook-secret',
  environment: 'SANDBOX'
};
const publicV4 = { address: '93.184.216.34', family: 4 };
const publicV6 = { address: '2606:4700:4700::1111', family: 6 };

async function inspectLookup(
  t: TestContext,
  options: LookupOptions,
  addresses: LookupAddress[],
  dnsError: NodeJS.ErrnoException | null = null
) {
  t.mock.method(WebhookDeliveryModel, 'create', async () => ({}));
  const resolver = t.mock.method(dns, 'lookup', (
    hostname: string,
    resolverOptions: dns.LookupAllOptions,
    callback: (error: NodeJS.ErrnoException | null, results: LookupAddress[]) => void
  ) => {
    assert.equal(hostname, 'merchant.test');
    assert.equal(resolverOptions.all, true);
    assert.equal(resolverOptions.family, 0);
    callback(dnsError, addresses);
  });

  let observed: { error: NodeJS.ErrnoException | null; address?: string | LookupAddress[]; family?: number } | undefined;
  t.mock.method(https, 'request', (requestOptions: RequestOptions) => {
    const request = new EventEmitter();
    return Object.assign(request, {
      write: () => undefined,
      end: () => {
        assert.ok(requestOptions.lookup);
        requestOptions.lookup('merchant.test', options, (error, address, family) => {
          observed = { error, address, family };
          request.emit('error', error ?? new Error('No network calls in lookup contract tests'));
        });
      }
    });
  });

  const result = await webhook.deliverToEndpoint(endpoint, 'lookup-contract', 'payment.success', {});
  assert.ok(observed);
  assert.equal(resolver.mock.callCount(), 1);
  return { ...observed, result };
}

test('Node can request both validated IPv4 and IPv6 addresses in resolver order', async (t) => {
  const lookup = await inspectLookup(t, { all: true }, [publicV6, publicV4]);
  assert.equal(lookup.error, null);
  assert.deepEqual(lookup.address, [publicV6, publicV4]);
});

test('default and explicit single-address lookups return an address and its family', async (t) => {
  await t.test('default lookup options', async (subtest) => {
    const lookup = await inspectLookup(subtest, {}, [publicV6, publicV4]);
    assert.equal(lookup.error, null);
    assert.equal(lookup.address, publicV6.address);
    assert.equal(lookup.family, 6);
  });
  await t.test('IPv4 single-address lookup', async (subtest) => {
    const lookup = await inspectLookup(subtest, { all: false, family: 4 }, [publicV6, publicV4]);
    assert.equal(lookup.error, null);
    assert.equal(lookup.address, publicV4.address);
    assert.equal(lookup.family, 4);
  });
  await t.test('IPv6 array lookup', async (subtest) => {
    const lookup = await inspectLookup(subtest, { all: true, family: 'IPv6' }, [publicV4, publicV6]);
    assert.equal(lookup.error, null);
    assert.deepEqual(lookup.address, [publicV6]);
  });
});

test('an empty answer, unavailable family, or DNS failure supplies no usable address', async (t) => {
  await t.test('empty resolver result', async (subtest) => {
    const lookup = await inspectLookup(subtest, { all: true }, []);
    assert.match(lookup.error?.message ?? '', /DNS_RESOLUTION_FAILED/);
    assert.deepEqual(lookup.address, []);
  });
  await t.test('no matching address family', async (subtest) => {
    const lookup = await inspectLookup(subtest, { family: 6 }, [publicV4]);
    assert.match(lookup.error?.message ?? '', /DNS_RESOLUTION_FAILED/);
    assert.equal(lookup.address, '');
  });
  await t.test('resolver error', async (subtest) => {
    const dnsError = Object.assign(new Error('getaddrinfo ENOTFOUND merchant.test'), { code: 'ENOTFOUND' });
    const lookup = await inspectLookup(subtest, {}, [], dnsError);
    assert.equal(lookup.error, dnsError);
    assert.equal(lookup.address, '');
  });
});

test('a blocked address anywhere in the DNS answer rejects the entire delivery', async (t) => {
  const cases = [
    { name: 'private IPv4', address: '10.0.0.8', family: 4, production: true },
    { name: 'reserved IPv6', address: '::1', family: 6, production: true },
    { name: 'cloud metadata IPv4', address: '169.254.169.254', family: 4, production: false },
    { name: 'mapped cloud metadata', address: '::ffff:169.254.169.254', family: 6, production: false }
  ];
  for (const { name, address, family, production } of cases) {
    await t.test(name, async (subtest) => {
      const previousMode = config.NODE_ENV;
      config.NODE_ENV = production ? 'production' : 'test';
      subtest.after(() => { config.NODE_ENV = previousMode; });
      const lookup = await inspectLookup(subtest, { all: true, family: 4 }, [publicV4, {address, family}]);
      assert.match(lookup.error?.message ?? '', /SSRF_BLOCKED/);
      assert.deepEqual(lookup.address, []);
      assert.equal(lookup.result.statusCode, 400);
    });
  }
});

const gitForWindowsOpenSsl = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git', 'usr', 'bin', 'openssl.exe');
const openssl = process.env.NEXVRAPAY_TEST_OPENSSL ||
  (process.platform === 'win32' && existsSync(gitForWindowsOpenSsl) ? gitForWindowsOpenSsl : 'openssl');

test('the real Node HTTPS client delivers signed bytes, records a retry, and rejects redirects', async (t) => {
  const { error } = spawnSync(openssl, ['version']);
  if (error && 'code' in error && error.code === 'ENOENT') {
    t.skip('OpenSSL is needed to generate the disposable HTTPS test certificate');
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), 'nexvrapay-webhook-tls-'));
  const keyPath = join(directory, 'key.pem');
  const certPath = join(directory, 'cert.pem');
  t.after(() => {
    assert.equal(resolve(directory, '..'), resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  });
  const cert = spawnSync(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
    '-subj', '/CN=merchant.test', '-addext', 'subjectAltName=DNS:merchant.test',
    '-keyout', keyPath, '-out', certPath
  ]);
  assert.equal(cert.status, 0, cert.stderr?.toString());
  const ca = readFileSync(certPath);
  const arrivals: Array<{ raw: string; signature?: string; attempt?: string }> = [];
  const server = https.createServer({ key: readFileSync(keyPath), cert: ca }, (req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/webhook' }).end();
      return;
    }
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => { raw += chunk; });
    req.on('end', () => {
      arrivals.push({
        raw,
        signature: req.headers['x-nexvrapay-signature'] as string,
        attempt: req.headers['x-nexvrapay-delivery-attempt'] as string
      });
      const retryRequested = req.url === '/retry' && req.headers['x-nexvrapay-delivery-attempt'] === '1';
      res.writeHead(retryRequested ? 503 : 204).end();
    });
  });
  t.after(() => new Promise<void>((done) => server.close(() => done())));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const previousMode = config.NODE_ENV;
  config.NODE_ENV = 'test';
  t.after(() => { config.NODE_ENV = previousMode; });
  const deliveries: Array<{ eventId: string; attempts: number; status: string; statusCode?: number; nextRetryAt?: Date }> = [];
  t.mock.method(WebhookDeliveryModel, 'create', async (delivery: typeof deliveries[number]) => {
    deliveries.push(delivery);
    return {};
  });
  let hostnameLookups = 0;
  t.mock.method(dns, 'lookup', (
    hostname: string,
    options: dns.LookupAllOptions,
    callback: (err: null, results: LookupAddress[]) => void
  ) => {
    assert.equal(hostname, 'merchant.test');
    assert.equal(options.all, true);
    hostnameLookups++;
    callback(null, [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }]);
  });

  const request = https.request;
  let arrayLookups = 0;
  t.mock.method(https, 'request', (options: RequestOptions, callback: (res: IncomingMessage) => void): ClientRequest => {
    const lookup = options.lookup;
    assert.ok(lookup);
    return request({
      ...options,
      ca,
      agent: false,
      lookup: (host, dnsOptions, done) => {
        if (dnsOptions.all === true) arrayLookups++;
        lookup(host, dnsOptions, done);
      }
    }, callback);
  });
  const baseUrl = `https://merchant.test:${address.port}`;
  const result = await webhook.deliverToEndpoint({ ...endpoint, url: `${baseUrl}/webhook` }, 'success-event', 'payment.success', { note: 'नमस्ते' });
  assert.equal(result.statusCode, 204, result.errorMessage);
  assert.equal(arrivals.length, 1);
  const arrival = arrivals[0]!;
  assert.equal(webhook.verifySignature(arrival.raw, arrival.signature ?? '', endpoint.secret).valid, true);
  assert.equal(arrival.attempt, '1');
  assert.equal(JSON.parse(arrival.raw).data.note, 'नमस्ते');

  const retryEndpoint = { ...endpoint, url: `${baseUrl}/retry` };
  const first = await webhook.deliverToEndpoint(retryEndpoint, 'retry-event', 'payment.review_required', {});
  assert.equal(first.statusCode, 503);
  const failedDelivery = deliveries.find(({ eventId }) => eventId === 'retry-event');
  assert.equal(failedDelivery?.status, 'FAILED');
  assert.ok(failedDelivery?.nextRetryAt && failedDelivery.nextRetryAt > new Date());
  const retry = await webhook.deliverToEndpoint(retryEndpoint, 'retry-event', 'payment.review_required', {}, 2);
  assert.equal(retry.statusCode, 204);
  assert.ok(deliveries.some((delivery) => delivery.eventId === 'retry-event' &&
    delivery.attempts === 2 && delivery.status === 'SUCCESS' && delivery.nextRetryAt === undefined));
  assert.equal(arrivals[2]?.attempt, '2');

  const redirect = await webhook.deliverToEndpoint({ ...endpoint, url: `${baseUrl}/redirect` }, 'redirect-event', 'payment.success', {});
  assert.equal(redirect.success, false);
  assert.equal(redirect.statusCode, 302);
  assert.match(redirect.errorMessage ?? '', /Redirect rejected/);
  assert.equal(arrivals.length, 3);
  assert.equal(arrayLookups, 4);
  assert.equal(hostnameLookups, 4);
});
