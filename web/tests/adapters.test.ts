import { describe, expect, it, vi } from 'vitest';
import { emailAdapter, open311Adapter, phoneAdapter, webPortalAdapter, type SubmissionContext } from '@/lib/authority/adapters';
import type { AuthorityIntegration } from '@/lib/types';

function integration(p: Partial<AuthorityIntegration> = {}): AuthorityIntegration {
  return {
    id: 'i1', authority_id: 'a1', adapter_key: 'web_portal', method: 'web_portal', label: 'Portal',
    official_url: 'https://portal.example.gov.in/', api_endpoint: null, requires_auth: false, auth_type: null,
    required_fields: [], status_mapping: {}, supports_status_sync: false, config: {}, is_enabled: true, priority: 10, notes: '', ...p,
  };
}
function ctx(i: AuthorityIntegration, fetchImpl?: typeof fetch): SubmissionContext {
  return {
    integration: i, complaintText: 'Subject: Pothole',
    report: { id: 'r1', publicCode: 'CS-26-001001', title: 'Pothole', description: 'Deep pothole', categorySlug: 'pothole', latitude: 19.1, longitude: 72.8, address: 'Andheri', reportUrl: 'https://x/issues/r1', mediaUrls: ['https://x/img.jpg'] },
    getSecret: (n) => (n === 'OPEN311_KEY' ? 'secret-key' : undefined),
    fetchImpl,
  };
}

describe('user-action adapters never claim submission', () => {
  it.each([webPortalAdapter, phoneAdapter])('$key returns awaiting_user_submission', async (adapter) => {
    const out = await adapter.submit(ctx(integration()));
    expect(out.state).toBe('awaiting_user_submission');
    expect(out.externalReference ?? null).toBeNull();
    expect(adapter.direct).toBe(false);
  });
  it('email adapter prepares a mailto link only', async () => {
    const out = await emailAdapter.submit(ctx(integration({ official_url: 'mailto:grievance@example.gov.in', method: 'email' })));
    expect(out.state).toBe('awaiting_user_submission');
    expect(out.officialUrl).toMatch(/^mailto:grievance@example\.gov\.in\?subject=/);
  });
});

describe('Open311 adapter', () => {
  const o311 = integration({ adapter_key: 'open311', method: 'open311', api_endpoint: 'https://open311.example.gov.in/v2', requires_auth: true, credential_env: 'OPEN311_KEY', config: { service_codes: { pothole: 'PTH' }, jurisdiction_id: 'city.example' } });

  it('records the service_request_id returned by the authority', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('service_code')).toBe('PTH');
      expect(body.get('api_key')).toBe('secret-key');
      expect(body.get('jurisdiction_id')).toBe('city.example');
      return new Response(JSON.stringify([{ service_request_id: '638344', service_notice: 'Received' }]), { status: 201 });
    }) as unknown as typeof fetch;
    const out = await open311Adapter.submit(ctx(o311, fetchImpl));
    expect(out.state).toBe('reference_received');
    expect(out.externalReference).toBe('638344');
  });

  it('marks a token-only response as submitted (no fabricated id)', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify([{ token: 'abc123' }]), { status: 201 })) as unknown as typeof fetch;
    const out = await open311Adapter.submit(ctx(o311, fetchImpl));
    expect(out.state).toBe('submitted_api');
    expect(out.externalReference).toBeNull();
  });

  it('fails honestly on HTTP errors', async () => {
    const fetchImpl = (async () => new Response('{"error":"bad"}', { status: 400 })) as unknown as typeof fetch;
    const out = await open311Adapter.submit(ctx(o311, fetchImpl));
    expect(out.state).toBe('failed');
    expect(out.error).toMatch(/HTTP 400/);
  });

  it('fails without credentials instead of calling the API', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const out = await open311Adapter.submit({ ...ctx(o311, fetchImpl), getSecret: () => undefined });
    expect(out.state).toBe('failed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails when no service code is mapped for the category', async () => {
    const out = await open311Adapter.submit(ctx({ ...o311, config: { service_codes: {} } }));
    expect(out.state).toBe('failed');
  });

  it('maps external statuses through the integration mapping', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify([{ status: 'closed' }]), { status: 200 })) as unknown as typeof fetch;
    const s = await open311Adapter.fetchStatus!(ctx(o311, fetchImpl), '638344');
    expect(s).toEqual({ externalStatus: 'closed', mapped: 'resolved' });
  });
});
