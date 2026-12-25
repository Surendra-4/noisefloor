import 'server-only';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/**
 * Guards for URLs that users supply (Slack and webhook alert channels), so the server cannot be
 * pointed at itself, the cloud metadata service or a private network.
 *
 * Residual risk: DNS rebinding. The hostname is resolved here and again by `fetch` when it
 * connects; a hostile DNS server can answer with a public address for the check and a private one
 * for the connection. Closing that needs the connection pinned to the checked address, which
 * Node's built-in `fetch` cannot do without the undici package. Re-validating at send time
 * narrows the window but does not close it.
 */

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT (includes Alibaba's metadata address)
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (includes the AWS/GCP/Azure metadata address)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments (includes Oracle's metadata address)
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
] as const) {
  blockedV4.addSubnet(net, prefix, 'ipv4');
}

// IPv6 is checked by allowlist: only global unicast (2000::/3) can be public. That rejects loopback,
// unspecified, unique-local, link-local, multicast, IPv4-mapped (::ffff:0:0/96) and NAT64
// (64:ff9b::/96) addresses without listing them, so an embedded private IPv4 cannot slip through.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
for (const [net, prefix] of [
  ['2001::', 23], // IETF protocol assignments, including Teredo, which embeds an IPv4 address
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, which embeds an IPv4 address
  ['3fff::', 20], // documentation
] as const) {
  blockedV6.addSubnet(net, prefix, 'ipv6');
}

/** A refused URL or a failed request to one. The message is written for the user and never includes the response body. */
export class OutboundError extends Error {
  override name = 'OutboundError';
}

export function isPublicIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
  return false;
}

/** Throws `OutboundError` unless `raw` is an https URL on port 443, without credentials, whose host resolves only to public addresses. */
export async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new OutboundError('Enter a full URL starting with https://.');
  }
  if (url.protocol !== 'https:') throw new OutboundError('The URL must start with https://.');
  if (url.username || url.password) throw new OutboundError('The URL must not contain a username or password.');
  // Parsing drops an explicit :443, so any port left is another one, likely an internal service.
  if (url.port) throw new OutboundError('The URL must use the standard HTTPS port (443).');

  // WHATWG URL parsing already normalises decimal, hex and octal IPv4 forms to dotted quads.
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  const addresses = isIP(host) ? [host] : await resolve(host);
  if (addresses.length === 0 || !addresses.every(isPublicIp)) {
    throw new OutboundError('The URL must point to a public internet address.');
  }
  return url;
}

async function resolve(host: string): Promise<string[]> {
  try {
    return (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
  } catch {
    // The resolver's own error (ENOTFOUND, EAI_AGAIN) means nothing to a user entering a URL.
    throw new OutboundError(`Could not resolve ${host}.`);
  }
}

const TIMEOUT_MS = 10_000;

/**
 * POSTs to a user-supplied URL and returns the status. Re-validates the URL at send time, never
 * follows redirects, times out after 10 s and never reads the response body (nothing needs it, and
 * an unread body cannot exhaust memory). Throws `OutboundError` if the request cannot be made.
 */
export async function postToPublicUrl(
  raw: string,
  init: { headers: Record<string, string>; body: string },
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const url = await assertPublicHttpsUrl(raw);
  let res: Response;
  try {
    res = await fetchImpl(url, { method: 'POST', ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    // Only network-level failures land here; the user gets the gist, the cause stays attached for logs.
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    throw new OutboundError(timedOut ? 'The endpoint did not answer within 10 seconds.' : 'Could not connect to the endpoint.', { cause: err });
  }
  await res.body?.cancel();
  if (res.status >= 300 && res.status < 400) {
    throw new OutboundError(`The endpoint answered with a redirect (HTTP ${res.status}); redirects are not followed.`);
  }
  return res.status;
}
