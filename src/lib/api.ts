// Session tokens held strictly in JS memory (never persisted to localStorage/sessionStorage)
let userToken: string | null = null;
let adminToken: string | null = null;

export function setUserToken(token: string | null): void {
  userToken = token;
}

export function getUserToken(): string | null {
  return userToken;
}

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { authMode?: 'user' | 'admin' | 'none' } = {}
): Promise<T> {
  const { authMode = 'user', headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has('Content-Type') && rest.body) {
    reqHeaders.set('Content-Type', 'application/json');
  }

  if (authMode === 'user' && userToken) {
    reqHeaders.set('Authorization', `Bearer ${userToken}`);
  } else if (authMode === 'admin' && adminToken) {
    reqHeaders.set('Authorization', `Bearer ${adminToken}`);
  }

  const response = await fetch(path, {
    ...rest,
    headers: reqHeaders,
  });

  if (!response.ok) {
    let msg = `Request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(response.status, msg);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (await response.text()) as unknown as T;
  }
  return (await response.json()) as T;
}
