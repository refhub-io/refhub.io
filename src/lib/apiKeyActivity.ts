// One API key's recent requests (#271), from the API's request log: GET /api/v1/audit with
// key_id (refhub-io/.netlify 3.1.0), the signed-in user's own log narrowed to that key.
import { getBackendApiBaseUrl } from '@/lib/apiKeys';

/** How many of a key's requests the panel shows. */
export const API_KEY_ACTIVITY_LIMIT = 20;

export interface ApiKeyActivityEntry {
  id: string;
  method: string;
  /** The path after /api/v1, e.g. /vaults/…/items. */
  path: string;
  status: number;
  durationMs: number | null;
  createdAt: string;
}

export interface ApiKeyActivityPage {
  entries: ApiKeyActivityEntry[];
  /** Every request the key has made that the log still holds. */
  total: number;
}

interface AuditRow {
  id: string;
  method: string;
  path: string;
  response_status: number;
  duration_ms: number | null;
  created_at: string;
}

export async function fetchApiKeyActivity(accessToken: string, keyId: string, limit = API_KEY_ACTIVITY_LIMIT): Promise<ApiKeyActivityPage> {
  const params = new URLSearchParams({ key_id: keyId, per_page: String(limit) });
  const response = await fetch(`${getBackendApiBaseUrl()}/audit?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `Could not load the key's recent requests (${response.status})`);
  }
  const rows: AuditRow[] = Array.isArray(payload?.data) ? payload.data : [];
  return {
    entries: rows.map((row) => ({
      id: row.id,
      method: row.method,
      path: row.path.replace(/^\/api\/v1(?=\/|$)/, '') || '/',
      status: row.response_status,
      durationMs: row.duration_ms,
      createdAt: row.created_at,
    })),
    total: typeof payload?.meta?.total === 'number' ? payload.meta.total : rows.length,
  };
}
