async function api(path, options = {}) {
  const { headers, ...requestOptions } = options;
  const response = await fetch(path, {
    ...requestOptions,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  if (response.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth/')) {
    window.dispatchEvent(new CustomEvent('altcld:unauthorized'));
  }
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${response.status}).`), { field: data.field });
  }
  return data;
}

export const authApi = {
  status: () => api('/api/auth/status'),
  login: (password) => api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => api('/api/auth/logout', { method: 'POST' }),
};

export const profileApi = {
  list: () => api('/api/cloud-profiles'),
  create: (profile) => api('/api/cloud-profiles', { method: 'POST', body: JSON.stringify(profile) }),
  update: (id, profile) => api(`/api/cloud-profiles/${id}`, { method: 'PATCH', body: JSON.stringify(profile) }),
  setDefault: (id) => api(`/api/cloud-profiles/${id}/default`, { method: 'PUT' }),
  delete: (id) => api(`/api/cloud-profiles/${id}`, { method: 'DELETE' }),
  testConnection: (profile) => api('/api/cloud-profiles/test-connection', { method: 'POST', body: JSON.stringify(profile) }),
};

export const generationApi = {
  list: (profileId) => api(`/api/generations?profileId=${encodeURIComponent(profileId)}`),
  costs: () => api('/api/generations/costs'),
  create: (record) => api('/api/generations', { method: 'POST', body: JSON.stringify(record) }),
  remove: (id) => api(`/api/generations/${id}`, { method: 'DELETE' }),
};
