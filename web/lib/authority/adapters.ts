import type { AuthorityIntegration, ReportStatus, SubmissionMethod, SubmissionState } from '@/lib/types';

/**
 * AuthorityAdapter layer. Each adapter turns a routed report into a submission
 * outcome. Adapters that cannot transmit anything themselves (web portal, phone,
 * email) MUST return a user-action state — never a "submitted" state.
 * New integrations: implement AuthorityAdapter and register it in ADAPTERS.
 */

export interface SubmissionContext {
  integration: AuthorityIntegration;
  complaintText: string;
  report: {
    id: string;
    publicCode: string;
    title: string;
    description: string;
    categorySlug: string;
    latitude: number;
    longitude: number;
    address: string;
    reportUrl: string;
    mediaUrls: string[];
  };
  /** Reads a server env var by name (credential_env). Injected for testability. */
  getSecret: (envName: string) => string | undefined;
  fetchImpl?: typeof fetch;
}

export interface SubmissionOutcome {
  state: SubmissionState;
  method: SubmissionMethod;
  officialUrl: string | null;
  externalReference?: string | null;
  externalStatus?: string | null;
  response?: unknown;
  error?: string | null;
  submittedAt?: string | null;
}

export interface AuthorityAdapter {
  key: string;
  /** true if this adapter transmits the complaint itself */
  direct: boolean;
  submit(ctx: SubmissionContext): Promise<SubmissionOutcome>;
  /** Optional status sync for direct integrations */
  fetchStatus?(ctx: SubmissionContext, externalReference: string): Promise<{ externalStatus: string; mapped: ReportStatus | null } | null>;
}

const userAction = (method: SubmissionMethod) => ({
  key: method,
  direct: false,
  async submit(ctx: SubmissionContext): Promise<SubmissionOutcome> {
    return { state: 'awaiting_user_submission', method, officialUrl: ctx.integration.official_url };
  },
});

export const webPortalAdapter: AuthorityAdapter = userAction('web_portal');
export const phoneAdapter: AuthorityAdapter = userAction('phone');
export const mobileAppAdapter: AuthorityAdapter = userAction('mobile_app');

export const emailAdapter: AuthorityAdapter = {
  key: 'email',
  direct: false,
  async submit(ctx) {
    // CivicSense does not send email on the citizen's behalf; it prepares a mailto link.
    const to = ctx.integration.official_url?.replace(/^mailto:/, '') ?? '';
    const href = to
      ? `mailto:${to}?subject=${encodeURIComponent(`${ctx.report.title} (${ctx.report.publicCode})`)}&body=${encodeURIComponent(ctx.complaintText)}`
      : null;
    return { state: 'awaiting_user_submission', method: 'email', officialUrl: href };
  },
};

/**
 * Open311 GeoReport v2 (http://wiki.open311.org/GeoReport_v2). A real, standard
 * civic-issue API. Enabled per authority by adding an integration row with
 * adapter_key 'open311', api_endpoint, credential_env and config.service_codes.
 */
export const open311Adapter: AuthorityAdapter = {
  key: 'open311',
  direct: true,
  async submit(ctx) {
    const { integration, report } = ctx;
    const doFetch = ctx.fetchImpl ?? fetch;
    const config = integration.config ?? {};
    const serviceCodes = (config.service_codes ?? {}) as Record<string, string>;
    const serviceCode = serviceCodes[report.categorySlug] ?? serviceCodes.default;
    const apiKey = integration.credential_env ? ctx.getSecret(integration.credential_env) : undefined;

    if (!integration.api_endpoint || !serviceCode) {
      return { state: 'failed', method: 'open311', officialUrl: integration.official_url, error: 'Open311 integration is missing an endpoint or a service code for this category.' };
    }
    if (integration.requires_auth && !apiKey) {
      return { state: 'failed', method: 'open311', officialUrl: integration.official_url, error: 'Open311 credentials are not configured on the server.' };
    }

    const body = new URLSearchParams({
      service_code: serviceCode,
      lat: String(report.latitude),
      long: String(report.longitude),
      address_string: report.address.slice(0, 250),
      description: ctx.complaintText.slice(0, 4000),
    });
    if (apiKey) body.set('api_key', apiKey);
    if (typeof config.jurisdiction_id === 'string') body.set('jurisdiction_id', config.jurisdiction_id);
    if (report.mediaUrls[0]) body.set('media_url', report.mediaUrls[0]);

    try {
      const res = await doFetch(`${integration.api_endpoint.replace(/\/$/, '')}/requests.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(15000),
      });
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        return { state: 'failed', method: 'open311', officialUrl: integration.official_url, response: json, error: `Authority API responded with HTTP ${res.status}` };
      }
      const first = Array.isArray(json) ? (json[0] as Record<string, unknown> | undefined) : undefined;
      const id = typeof first?.service_request_id === 'string' || typeof first?.service_request_id === 'number' ? String(first.service_request_id) : null;
      const token = typeof first?.token === 'string' ? first.token : null;
      if (!id && !token) {
        return { state: 'failed', method: 'open311', officialUrl: integration.official_url, response: json, error: 'Authority API did not return a request id or token.' };
      }
      return {
        state: id ? 'reference_received' : 'submitted_api',
        method: 'open311',
        officialUrl: integration.official_url,
        externalReference: id,
        externalStatus: typeof first?.service_notice === 'string' ? first.service_notice : null,
        response: json,
        submittedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { state: 'failed', method: 'open311', officialUrl: integration.official_url, error: `Authority API unreachable: ${(err as Error).message}` };
    }
  },
  async fetchStatus(ctx, externalReference) {
    const { integration } = ctx;
    if (!integration.api_endpoint) return null;
    const doFetch = ctx.fetchImpl ?? fetch;
    const params = new URLSearchParams();
    const config = integration.config ?? {};
    if (typeof config.jurisdiction_id === 'string') params.set('jurisdiction_id', config.jurisdiction_id);
    const res = await doFetch(
      `${integration.api_endpoint.replace(/\/$/, '')}/requests/${encodeURIComponent(externalReference)}.json?${params}`,
      { signal: AbortSignal.timeout(15000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>[];
    const status = typeof json?.[0]?.status === 'string' ? (json[0].status as string) : null;
    if (!status) return null;
    const mapping = { open: 'acknowledged', closed: 'resolved', ...integration.status_mapping } as Record<string, ReportStatus>;
    return { externalStatus: status, mapped: mapping[status.toLowerCase()] ?? null };
  },
};

export const ADAPTERS: Record<string, AuthorityAdapter> = {
  web_portal: webPortalAdapter,
  phone: phoneAdapter,
  mobile_app: mobileAppAdapter,
  email: emailAdapter,
  open311: open311Adapter,
};

export function getAdapter(key: string): AuthorityAdapter | null {
  return ADAPTERS[key] ?? null;
}
