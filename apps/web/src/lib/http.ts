import { useAuth0 } from "@auth0/auth0-react";
import { useAuthStore } from "@/store/authStore";

// Support local development mode
const USE_LOCAL_API = process.env.NEXT_PUBLIC_USE_LOCAL_API === 'true';
const LOCAL_API_URL = 'http://localhost:3331';
// 生产环境默认走同域相对路径 /api，由 vercel.json 的 rewrites 转发到后端
// 如需直连其他后端，可通过 NEXT_PUBLIC_API_BASE_URL 覆盖
const DEFAULT_PROD_API_URL = '';
const DEFAULT_DEV_API_URL = 'https://travel-plan-server-less-node.vercel.app';
export const API_BASE_URL = USE_LOCAL_API
  ? LOCAL_API_URL
  : (process.env.NEXT_PUBLIC_API_BASE_URL ||
      (process.env.NODE_ENV === 'development' ? DEFAULT_DEV_API_URL : DEFAULT_PROD_API_URL));

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
  optionalAuth?: boolean;
}

export interface ApiErrorBody {
  code?: string;
  message?: string;
  [key: string]: unknown;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public body?: ApiErrorBody) {
    super(message);
    this.name = 'HttpError';
  }
}

/** The server was never reached, or a gateway answered in its place. */
export function isNetworkError(error: unknown): boolean {
  if (error instanceof HttpError) return [0, 502, 503, 504].includes(error.status);
  return error instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine);
}

type SessionRefresher = () => Promise<string | null>;
let refresher: SessionRefresher | null = null;
let pendingRefresh: Promise<string | null> | null = null;

/** TokenGuard plugs in here, since only it can talk to Auth0. */
export const setSessionRefresher = (next: SessionRefresher | null) => {
  refresher = next;
};

/**
 * Get a new token after the server rejected the old one. Resolves to null when the session is over
 * and rejects when Auth0 cannot be reached, so being offline never signs anyone out.
 */
export const refreshSession: SessionRefresher = () => {
  if (!refresher) return Promise.resolve(null);
  pendingRefresh ??= refresher().finally(() => {
    pendingRefresh = null;
  });
  return pendingRefresh;
};

export async function httpRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const { requiresAuth = true, optionalAuth = false, ...fetchOptions } = options;
  
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  });
  
  if (requiresAuth) {
    const token = useAuthStore.getState().token;
    if (!token) {
      throw new HttpError(401, 'No authentication token available');
    }
    headers.set('Authorization', `Bearer ${token}`);
  } else if (optionalAuth) {
    const token = useAuthStore.getState().token;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  try {
    // Safari words its network errors differently from Chrome, so catch them at the call itself
    const send = () =>
      fetch(`${API_BASE_URL}${endpoint}`, { ...fetchOptions, headers }).catch((error) => {
        if (error?.name === 'AbortError') throw error;
        throw new HttpError(0, 'Network error: Could not connect to server');
      });

    let response = await send();

    // A phone that slept for hours often holds an expired token; renew it before giving up
    if (response.status === 401 && headers.has('Authorization')) {
      const token = await refreshSession().catch(() => {
        throw new HttpError(0, 'Network error: Could not renew the session');
      });
      if (token && headers.get('Authorization') !== `Bearer ${token}`) {
        headers.set('Authorization', `Bearer ${token}`);
        response = await send();
      }
    }

    if (!response.ok) {
      // Handle 401 Unauthorized errors (token expired)
      if (response.status === 401) {
        // Dispatch custom event to trigger logout
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('auth-unauthorized'));
        }
        throw new HttpError(401, 'Authentication token has expired. Please log in again.');
      }
      
      const body = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
      throw new HttpError(
        response.status,
        `HTTP error! status: ${response.status}`,
        body
      );
    }

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      try {
        return await response.json();
      } catch (jsonError) {
        console.error('Failed to parse JSON response:', jsonError);
        throw new HttpError(500, 'Invalid JSON response from server');
      }
    } else {
      // Handle non-JSON responses
      const text = await response.text();
      console.warn('Received non-JSON response:', text);
      return text as unknown as T;
    }
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }
    throw new HttpError(500, `Request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Convenience methods for common HTTP verbs
export const http = {
  get: <T>(endpoint: string, options?: RequestOptions) =>
    httpRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    httpRequest<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    httpRequest<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T>(endpoint: string, body?: any, options?: RequestOptions) =>
    httpRequest<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(endpoint: string, options?: RequestOptions) =>
    httpRequest<T>(endpoint, { ...options, method: 'DELETE' }),
}; 