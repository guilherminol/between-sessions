/** fetch wrapper: same-origin cookies, JSON or FormData, typed errors and a global 401 event. */

export const UNAUTHORIZED_EVENT = 'auth:unauthorized';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface ApiOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

/** Shared response handling: 401 → event + ApiError, non-OK → ApiError(status, text). */
async function handleResponse(res: Response): Promise<unknown> {
  if (res.status === 401) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(401, 'unauthorized');
  }
  if (!res.ok) {
    throw new ApiError(res.status, await res.text());
  }
  if (res.status === 204) {
    return undefined;
  }
  return res.json();
}

/** Transport failures (offline, DNS, abort) all read as a network error to the caller. */
function transportError(err: unknown): ApiError {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new ApiError(0, 'network error');
  }
  return new ApiError(0, 'network error');
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  init?: ApiOptions,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers ?? {}),
  };
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: init?.signal,
    });
  } catch (err) {
    throw transportError(err);
  }
  return (await handleResponse(res)) as T;
}

/**
 * Multipart upload (audio): the browser sets `Content-Type: multipart/form-data; boundary=…`,
 * so no header is passed. Timeouts abort the upload and read as a network error.
 */
async function postForm<T>(path: string, form: FormData, init?: ApiOptions): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      body: form,
      credentials: 'include',
      signal: init?.signal,
    });
  } catch (err) {
    throw transportError(err);
  }
  return (await handleResponse(res)) as T;
}

export const api = {
  get: <T>(path: string, init?: ApiOptions) => request<T>('GET', path, undefined, init),
  post: <T>(path: string, body?: unknown, init?: ApiOptions) =>
    request<T>('POST', path, body, init),
  delete: <T>(path: string, init?: ApiOptions) => request<T>('DELETE', path, undefined, init),
  postForm,
};
