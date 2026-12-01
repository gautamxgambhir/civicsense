import { Agent, setGlobalDispatcher } from 'undici';
import dns from 'dns';
import type { LookupFunction } from 'net';

/**
 * Some Indian ISPs hijack DNS for *.supabase.co (NXDOMAIN even via 8.8.8.8 on
 * port 53). This installs a global fetch dispatcher that resolves only the
 * configured host suffixes through DNS-over-HTTPS; everything else uses the
 * system resolver. TLS still validates against the real hostname.
 */
const DOH_ENDPOINT = 'https://cloudflare-dns.com/dns-query';
const cache = new Map<string, { addresses: string[]; expires: number }>();
const plainAgent = new Agent();

async function resolveViaDoh(hostname: string): Promise<string[]> {
  const hit = cache.get(hostname);
  if (hit && hit.expires > Date.now()) return hit.addresses;
  const res = await fetch(`${DOH_ENDPOINT}?name=${encodeURIComponent(hostname)}&type=A`, {
    headers: { accept: 'application/dns-json' },
    // @ts-expect-error undici-specific option on Node fetch
    dispatcher: plainAgent,
  });
  if (!res.ok) throw new Error(`DoH lookup failed with HTTP ${res.status}`);
  const json = (await res.json()) as { Answer?: { type: number; data: string; TTL: number }[] };
  const answers = (json.Answer ?? []).filter((a) => a.type === 1);
  if (answers.length === 0) throw new Error(`DoH: no A records for ${hostname}`);
  const ttl = Math.max(30, Math.min(...answers.map((a) => a.TTL))) * 1000;
  const addresses = answers.map((a) => a.data);
  cache.set(hostname, { addresses, expires: Date.now() + ttl });
  return addresses;
}

export function installDohDispatcher(suffixes: string[]) {
  const lookup: LookupFunction = (hostname, options, callback) => {
    const useDoh = suffixes.some((s) => hostname === s || hostname.endsWith(`.${s}`) || hostname.endsWith(s));
    if (!useDoh) {
      dns.lookup(hostname, options, callback);
      return;
    }
    resolveViaDoh(hostname)
      .then((addresses) => {
        if ((options as { all?: boolean }).all) {
          (callback as unknown as (e: null, a: { address: string; family: number }[]) => void)(
            null,
            addresses.map((address) => ({ address, family: 4 }))
          );
        } else {
          callback(null, addresses[0], 4);
        }
      })
      .catch((err: Error) => callback(err as NodeJS.ErrnoException, '', 4));
  };
  setGlobalDispatcher(new Agent({ connect: { lookup } }));
}
