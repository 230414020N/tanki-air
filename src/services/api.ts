import type {
  ActivityEvent,
  AuthStatusResponse,
  CommandCode,
  CommandRecord,
  PublicSystemConfig,
  SettingsPayload,
  SettingsUpdateRequest,
  TelemetrySnapshot,
  TestConnectionResponse,
} from '../../shared/types.ts';

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with HTTP ${res.status}`;
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export const api = {
  getPublicConfig(): Promise<PublicSystemConfig> {
    return requestJson<PublicSystemConfig>('/api/public-config');
  },

  getTelemetry(results = 120): Promise<TelemetrySnapshot> {
    return requestJson<TelemetrySnapshot>(`/api/telemetry?results=${results}`);
  },

  getActivity(): Promise<{ events: ActivityEvent[] }> {
    return requestJson<{ events: ActivityEvent[] }>('/api/activity');
  },

  getAuthStatus(token: string | null): Promise<AuthStatusResponse> {
    return requestJson<AuthStatusResponse>('/api/auth/status', {}, token);
  },

  setupAdminPassword(password: string): Promise<{ token: string; expiresAt: string }> {
    return requestJson<{ token: string; expiresAt: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  login(password: string): Promise<{ token: string; expiresAt: string }> {
    return requestJson<{ token: string; expiresAt: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logout(token: string | null): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      '/api/auth/logout',
      { method: 'POST' },
      token,
    );
  },

  sendCommand(
    commandCode: Exclude<CommandCode, 0>,
    token: string,
  ): Promise<{ command: CommandRecord }> {
    return requestJson<{ command: CommandRecord }>(
      '/api/commands',
      {
        method: 'POST',
        body: JSON.stringify({ commandCode }),
      },
      token,
    );
  },

  getSettings(token: string): Promise<SettingsPayload> {
    return requestJson<SettingsPayload>('/api/settings', {}, token);
  },

  updateSettings(
    payload: SettingsUpdateRequest,
    token: string,
  ): Promise<{ ok: boolean; mode: 'demo' | 'live' }> {
    return requestJson<{ ok: boolean; mode: 'demo' | 'live' }>(
      '/api/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    );
  },

  testConnection(
    payload: SettingsUpdateRequest['thingSpeak'],
    token: string,
  ): Promise<TestConnectionResponse> {
    return requestJson<TestConnectionResponse>(
      '/api/settings/test-connection',
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      },
      token,
    );
  },
};

export { ApiError };
