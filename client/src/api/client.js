// Thin same-origin API wrapper. Tokens live in the HttpOnly smu_token cookie,
// so every call sends credentials and nothing is ever stored in localStorage.
export async function api(path, { method = 'GET', body } = {}) {
  const hasBody = body !== undefined;
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    ...(hasBody
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });

  let payload = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = new Error(
      payload?.error || `Request failed with status ${response.status}.`
    );
    error.status = response.status;
    error.message = error.message;
    error.errors = Array.isArray(payload?.errors) ? payload.errors : undefined;
    error.details = payload?.details;
    error.payload = payload;
    throw error;
  }

  return payload;
}

export default api;
