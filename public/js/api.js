// Thin wrapper around fetch() for talking to the Thread API.
// Keeps the auth token in localStorage and attaches it automatically.

const Api = (() => {
  const TOKEN_KEY = 'thread_token';
  const USER_KEY = 'thread_user';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getStoredUser() {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  async function request(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    let data = null;
    const text = await res.text();
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }

    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      const err = new Error(message);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    getToken,
    getStoredUser,
    setSession,
    clearSession,

    register: (payload) => request('/auth/register', { method: 'POST', body: payload }),
    login: (payload) => request('/auth/login', { method: 'POST', body: payload }),
    me: () => request('/auth/me'),

    getProfile: (username) => request(`/users/${encodeURIComponent(username)}`),
    updateProfile: (payload) => request('/users/me', { method: 'PUT', body: payload }),
    getUserPosts: (username) => request(`/users/${encodeURIComponent(username)}/posts`),
    follow: (username) => request(`/users/${encodeURIComponent(username)}/follow`, { method: 'POST' }),
    unfollow: (username) => request(`/users/${encodeURIComponent(username)}/follow`, { method: 'DELETE' }),
    getFollowers: (username) => request(`/users/${encodeURIComponent(username)}/followers`),
    getFollowing: (username) => request(`/users/${encodeURIComponent(username)}/following`),
    discoverUsers: (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return request(`/users${qs ? `?${qs}` : ''}`);
    },

    getFeed: (scope = 'all') => request(`/posts?scope=${scope}&limit=30`),
    createPost: (content) => request('/posts', { method: 'POST', body: { content } }),
    deletePost: (id) => request(`/posts/${id}`, { method: 'DELETE' }),
    likePost: (id) => request(`/posts/${id}/like`, { method: 'POST' }),
    unlikePost: (id) => request(`/posts/${id}/like`, { method: 'DELETE' }),

    getComments: (postId) => request(`/posts/${postId}/comments`),
    addComment: (postId, content) => request(`/posts/${postId}/comments`, { method: 'POST', body: { content } }),
    deleteComment: (commentId) => request(`/comments/${commentId}`, { method: 'DELETE' }),
  };
})();
