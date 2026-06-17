// Thread — a mini social app. Vanilla JS, hash-based routing, no build step.

const state = {
  currentUser: Api.getStoredUser(),
  feedPosts: [],          // posts currently shown in the main column
  commentCache: {},       // postId -> { comments: [...], loaded: bool }
  suggestions: [],        // right-rail "who to follow" list
};

const AVATAR_PALETTE = ['#2D5BFF', '#7C3AED', '#0EA5A4', '#DB2777', '#F59E0B', '#16A34A', '#FF5A5F', '#0891B2'];

// ----------------------------- small utilities -----------------------------

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

function initialsFor(displayName, username) {
  const name = (displayName || username || '?').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function avatarHtml(displayName, username, size = 'md') {
  const color = AVATAR_PALETTE[hashStr(username || displayName || '') % AVATAR_PALETTE.length];
  const initials = initialsFor(displayName, username);
  return `<div class="avatar avatar-${size}" style="background:${color}">${escapeHtml(initials)}</div>`;
}

function timeAgo(iso) {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d`;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function showToast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function isSelf(username) {
  return !!state.currentUser && state.currentUser.username === username;
}

// ----------------------------- router -----------------------------

function parseHash() {
  const raw = (location.hash || '#/feed').replace(/^#\/?/, '');
  const [name, param] = raw.split('/').filter(Boolean);
  return { name: name || 'feed', param: param ? decodeURIComponent(param) : null };
}

function goTo(path) {
  location.hash = path;
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', init);

async function init() {
  const token = Api.getToken();
  if (token) {
    try {
      const { user } = await Api.me();
      state.currentUser = user;
      Api.setSession(token, user);
    } catch {
      Api.clearSession();
      state.currentUser = null;
    }
  }
  render();
}

// ----------------------------- top-level render -----------------------------

async function render() {
  const route = parseHash();

  // Route guards
  if ((route.name === 'login' || route.name === 'register') && state.currentUser) {
    return goTo('/feed');
  }
  if (route.name === 'following' && !state.currentUser) {
    return goTo('/login');
  }
  if (route.name === 'profile' && !route.param && !state.currentUser) {
    return goTo('/login');
  }

  updateNavActiveStates(route);
  renderSessionWidgets();

  const root = document.getElementById('view-root');
  const rail = document.getElementById('rail-root');

  if (route.name === 'login') {
    root.innerHTML = renderAuthView('login');
    rail.innerHTML = '';
    return;
  }
  if (route.name === 'register') {
    root.innerHTML = renderAuthView('register');
    rail.innerHTML = '';
    return;
  }

  if (route.name === 'feed') return renderFeedView('all', root, rail);
  if (route.name === 'following') return renderFeedView('following', root, rail);
  if (route.name === 'profile') {
    const username = route.param || state.currentUser.username;
    return renderProfileView(username, root, rail);
  }

  // Unknown route
  goTo('/feed');
}

function updateNavActiveStates(route) {
  document.querySelectorAll('[data-route]').forEach((link) => {
    const match = link.dataset.route === route.name || (link.dataset.route === 'profile' && route.name === 'profile');
    link.classList.toggle('active', match);
  });
}

function renderSessionWidgets() {
  const sidebarFoot = document.getElementById('sidebar-session');
  const topbarAuth = document.getElementById('topbar-auth');

  if (state.currentUser) {
    const u = state.currentUser;
    sidebarFoot.innerHTML = `
      <div class="session-card">
        ${avatarHtml(u.displayName, u.username, 'sm')}
        <div class="who">
          <div class="name">${escapeHtml(u.displayName)}</div>
          <div class="handle">@${escapeHtml(u.username)}</div>
        </div>
        <button class="signout-btn" data-action="logout">Sign out</button>
      </div>`;
    topbarAuth.innerHTML = `<button class="signout-btn" data-action="logout">Sign out</button>`;
  } else {
    sidebarFoot.innerHTML = `
      <div style="display:flex; gap:8px;">
        <a class="btn btn-ghost btn-sm" href="#/login">Log in</a>
        <a class="btn btn-primary btn-sm" href="#/register">Sign up</a>
      </div>`;
    topbarAuth.innerHTML = `
      <a class="btn btn-ghost btn-sm" href="#/login">Log in</a>
      <a class="btn btn-primary btn-sm" href="#/register">Sign up</a>`;
  }
}

// ----------------------------- auth views -----------------------------

function renderAuthView(mode) {
  if (mode === 'login') {
    return `
      <div class="auth-wrap">
        <div class="card auth-card">
          <h1 class="auth-title">Welcome back</h1>
          <p class="auth-sub">Log in to your Thread account.</p>
          <div id="auth-error"></div>
          <form id="login-form">
            <div class="field">
              <label for="login-identifier">Username or email</label>
              <input id="login-identifier" name="identifier" autocomplete="username" required />
            </div>
            <div class="field">
              <label for="login-password">Password</label>
              <input id="login-password" name="password" type="password" autocomplete="current-password" required />
            </div>
            <button class="btn btn-primary" type="submit" style="width:100%;">Log in</button>
          </form>
        </div>
        <p class="auth-switch">New here? <a href="#/register">Create an account</a></p>
      </div>`;
  }
  return `
    <div class="auth-wrap">
      <div class="card auth-card">
        <h1 class="auth-title">Join Thread</h1>
        <p class="auth-sub">Posts, comments, and following — nothing else.</p>
        <div id="auth-error"></div>
        <form id="register-form">
          <div class="field">
            <label for="reg-displayName">Display name</label>
            <input id="reg-displayName" name="displayName" required />
          </div>
          <div class="field">
            <label for="reg-username">Username</label>
            <input id="reg-username" name="username" autocomplete="username" required />
            <span class="field-hint">3-30 characters: letters, numbers, underscores.</span>
          </div>
          <div class="field">
            <label for="reg-email">Email</label>
            <input id="reg-email" name="email" type="email" autocomplete="email" required />
          </div>
          <div class="field">
            <label for="reg-password">Password</label>
            <input id="reg-password" name="password" type="password" autocomplete="new-password" required />
            <span class="field-hint">At least 8 characters.</span>
          </div>
          <button class="btn btn-primary" type="submit" style="width:100%;">Create account</button>
        </form>
      </div>
      <p class="auth-switch">Already have an account? <a href="#/login">Log in</a></p>
    </div>`;
}

// ----------------------------- feed view -----------------------------

async function renderFeedView(scope, root, rail) {
  root.innerHTML = `<div class="loading-state">Loading feed…</div>`;
  renderRailLoading(rail);

  try {
    const [{ posts }] = await Promise.all([Api.getFeed(scope)]);
    state.feedPosts = posts;
    root.innerHTML = feedShellHtml(scope) + postListHtml(posts, scope);
    if (state.currentUser) {
      const textarea = document.getElementById('composer-input');
      if (textarea && location.hash === '#/feed') textarea.focus({ preventScroll: true });
    }
  } catch (err) {
    root.innerHTML = `<div class="card empty-state"><span class="emoji">&#9888;</span>${escapeHtml(err.message)}</div>`;
  }

  renderSuggestionsRail(rail);
}

function feedShellHtml(scope) {
  const composer = state.currentUser
    ? `
      <form class="card composer" id="composer-form">
        <div class="composer-row">
          ${avatarHtml(state.currentUser.displayName, state.currentUser.username, 'md')}
          <textarea id="composer-input" maxlength="500" placeholder="What's on your mind?"></textarea>
        </div>
        <div class="composer-foot">
          <span class="char-count" id="composer-count">0 / 500</span>
          <button class="btn btn-primary" type="submit" id="composer-submit" disabled>Post</button>
        </div>
      </form>`
    : '';

  const tabs = `
    <div class="feed-tabs">
      <button class="feed-tab ${scope === 'all' ? 'active' : ''}" data-action="goto" data-href="#/feed">For you</button>
      <button class="feed-tab ${scope === 'following' ? 'active' : ''}" data-action="goto" data-href="#/following">Following</button>
    </div>`;

  return composer + tabs;
}

function postListHtml(posts, scope) {
  if (!posts.length) {
    const message =
      scope === 'following'
        ? `Nobody you follow has posted yet. Try following a few people from "Who to follow."`
        : `Nobody has posted yet. Be the first.`;
    return `<div class="card empty-state"><span class="emoji">&#9670;</span>${escapeHtml(message)}</div>`;
  }
  return posts.map(postCardHtml).join('');
}

function postCardHtml(post) {
  const owner = isSelf(post.author.username);
  return `
    <article class="card post" data-post-id="${post.id}">
      <a href="#/profile/${encodeURIComponent(post.author.username)}">${avatarHtml(post.author.displayName, post.author.username, 'md')}</a>
      <div class="post-body">
        <div class="post-head">
          <a class="display-name" href="#/profile/${encodeURIComponent(post.author.username)}" style="color:inherit; text-decoration:none;">${escapeHtml(post.author.displayName)}</a>
          <span class="handle">@${escapeHtml(post.author.username)}</span>
          <span class="dot">&middot;</span>
          <span class="time">${timeAgo(post.createdAt)}</span>
        </div>
        <div class="post-content">${escapeHtml(post.content)}</div>
        <div class="post-actions">
          <button class="action-btn like-btn ${post.likedByMe ? 'liked' : ''}" data-action="toggle-like" data-post-id="${post.id}">
            <span class="icon">${post.likedByMe ? '&#9829;' : '&#9825;'}</span>
            <span class="like-count">${post.likeCount}</span>
          </button>
          <button class="action-btn" data-action="toggle-comments" data-post-id="${post.id}">
            <span class="icon">&#9998;</span>
            <span class="comment-count">${post.commentCount}</span>
          </button>
          ${owner ? `<button class="action-btn delete-btn" data-action="delete-post" data-post-id="${post.id}"><span class="icon">&#10005;</span></button>` : ''}
        </div>
        <div class="comments-wrap" id="comments-${post.id}" style="display:none;"></div>
      </div>
    </article>`;
}

function commentRowHtml(comment) {
  const owner = isSelf(comment.author.username);
  return `
    <div class="comment" data-comment-id="${comment.id}">
      <a href="#/profile/${encodeURIComponent(comment.author.username)}">${avatarHtml(comment.author.displayName, comment.author.username, 'sm')}</a>
      <div class="comment-body">
        <div class="comment-head">
          <span class="display-name">${escapeHtml(comment.author.displayName)}</span>
          <span class="handle">@${escapeHtml(comment.author.username)}</span>
          <span class="time">${timeAgo(comment.createdAt)}</span>
        </div>
        <div class="comment-content">${escapeHtml(comment.content)}</div>
      </div>
      ${owner ? `<button class="comment-delete" data-action="delete-comment" data-comment-id="${comment.id}" data-post-id="${comment.postId}">remove</button>` : ''}
    </div>`;
}

function commentFormHtml(postId) {
  if (!state.currentUser) {
    return `<p class="muted" style="font-size:13px;"><a href="#/login">Log in</a> to reply.</p>`;
  }
  return `
    <form class="comment-form" data-post-id="${postId}">
      ${avatarHtml(state.currentUser.displayName, state.currentUser.username, 'sm')}
      <input type="text" maxlength="300" placeholder="Reply to this thread…" required />
    </form>`;
}

// ----------------------------- profile view -----------------------------

async function renderProfileView(username, root, rail) {
  root.innerHTML = `<div class="loading-state">Loading profile…</div>`;
  renderRailLoading(rail);

  try {
    const { user } = await Api.getProfile(username);
    const { posts } = await Api.getUserPosts(username);
    root.innerHTML = profileHeaderHtml(user) + `<div id="profile-posts">${postListHtml(posts, 'profile')}</div>`;
  } catch (err) {
    root.innerHTML = `<div class="card empty-state"><span class="emoji">&#9888;</span>${escapeHtml(err.message)}</div>`;
  }

  renderSuggestionsRail(rail);
}

function profileHeaderHtml(user) {
  let actionHtml;
  if (user.isSelf) {
    actionHtml = `<button class="btn btn-ghost btn-sm" data-action="toggle-edit-profile">Edit profile</button>`;
  } else if (!state.currentUser) {
    actionHtml = `<a class="btn btn-ghost btn-sm" href="#/login">Log in to follow</a>`;
  } else {
    actionHtml = user.isFollowing
      ? `<button class="btn btn-ghost btn-sm" data-action="unfollow" data-username="${escapeHtml(user.username)}">Following</button>`
      : `<button class="btn btn-primary btn-sm" data-action="follow" data-username="${escapeHtml(user.username)}">Follow</button>`;
  }

  return `
    <div class="card profile-header" id="profile-header" data-username="${escapeHtml(user.username)}">
      ${avatarHtml(user.displayName, user.username, 'lg')}
      <div class="profile-info">
        <div class="profile-name">${escapeHtml(user.displayName)}</div>
        <div class="profile-handle">@${escapeHtml(user.username)}</div>
        ${user.bio ? `<p class="profile-bio">${escapeHtml(user.bio)}</p>` : ''}
        <div class="profile-stats">
          <span class="stat"><strong>${user.postCount}</strong> <span>posts</span></span>
          <span class="stat"><strong>${user.followerCount}</strong> <span>followers</span></span>
          <span class="stat"><strong>${user.followingCount}</strong> <span>following</span></span>
        </div>
        <div id="edit-profile-slot"></div>
      </div>
      <div class="profile-actions">${actionHtml}</div>
    </div>`;
}

function editProfileFormHtml(user) {
  return `
    <form class="edit-profile-form" id="edit-profile-form">
      <div class="field" style="margin-bottom:0;">
        <label for="edit-displayName">Display name</label>
        <input id="edit-displayName" name="displayName" value="${escapeHtml(user.displayName)}" required />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label for="edit-bio">Bio</label>
        <textarea id="edit-bio" name="bio" maxlength="280">${escapeHtml(user.bio || '')}</textarea>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-edit-profile">Cancel</button>
        <button type="submit" class="btn btn-primary btn-sm">Save</button>
      </div>
    </form>`;
}

// ----------------------------- right rail -----------------------------

function renderRailLoading(rail) {
  rail.innerHTML = `<div class="card loading-state">Loading…</div>`;
}

async function renderSuggestionsRail(rail) {
  if (!state.currentUser) {
    rail.innerHTML = `
      <div class="card panel">
        <div class="section-title">New to Thread?</div>
        <p class="muted" style="font-size:13.5px; margin:8px 0 14px;">Create an account to post, follow people, and join the conversation.</p>
        <a class="btn btn-primary" style="display:block; text-align:center;" href="#/register">Sign up</a>
      </div>`;
    return;
  }

  try {
    const { users } = await Api.discoverUsers({ excludeFollowed: 'true', limit: 5 });
    state.suggestions = users;
    rail.innerHTML = suggestionsCardHtml(users);
  } catch {
    rail.innerHTML = '';
  }
}

function suggestionsCardHtml(users) {
  if (!users.length) {
    return `
      <div class="card panel">
        <div class="section-title">Who to follow</div>
        <p class="muted" style="font-size:13.5px; margin-top:8px;">You're following everyone here already.</p>
      </div>`;
  }
  return `
    <div class="card panel" id="suggestions-card">
      <div class="section-title">Who to follow</div>
      <div style="margin-top:6px;">
        ${users
          .map(
            (u) => `
          <div class="suggestion-row" data-username="${escapeHtml(u.username)}">
            <a href="#/profile/${encodeURIComponent(u.username)}">${avatarHtml(u.displayName, u.username, 'sm')}</a>
            <div class="suggestion-info">
              <a href="#/profile/${encodeURIComponent(u.username)}" class="display-name" style="color:inherit; text-decoration:none;">${escapeHtml(u.displayName)}</a>
              <span class="handle">@${escapeHtml(u.username)}</span>
            </div>
            <button class="btn btn-ghost btn-sm" data-action="follow-suggestion" data-username="${escapeHtml(u.username)}">Follow</button>
          </div>`
          )
          .join('')}
      </div>
    </div>`;
}

// ----------------------------- event delegation -----------------------------

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  try {
    if (action === 'logout') return handleLogout();
    if (action === 'goto') return goTo(el.dataset.href.replace('#', ''));
    if (action === 'toggle-like') return handleToggleLike(el);
    if (action === 'delete-post') return handleDeletePost(el);
    if (action === 'toggle-comments') return handleToggleComments(el);
    if (action === 'delete-comment') return handleDeleteComment(el);
    if (action === 'follow') return handleFollow(el.dataset.username, el);
    if (action === 'unfollow') return handleUnfollow(el.dataset.username, el);
    if (action === 'follow-suggestion') return handleFollowSuggestion(el);
    if (action === 'toggle-edit-profile') return handleToggleEditProfile();
  } catch (err) {
    showToast(err.message || 'Something went wrong.');
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  try {
    if (form.id === 'login-form') { e.preventDefault(); return handleLoginSubmit(form); }
    if (form.id === 'register-form') { e.preventDefault(); return handleRegisterSubmit(form); }
    if (form.id === 'composer-form') { e.preventDefault(); return handleComposerSubmit(form); }
    if (form.id === 'edit-profile-form') { e.preventDefault(); return handleEditProfileSubmit(form); }
    if (form.classList.contains('comment-form')) { e.preventDefault(); return handleCommentSubmit(form); }
  } catch (err) {
    showToast(err.message || 'Something went wrong.');
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'composer-input') {
    const len = e.target.value.length;
    const counter = document.getElementById('composer-count');
    const submit = document.getElementById('composer-submit');
    counter.textContent = `${len} / 500`;
    counter.classList.toggle('over', len > 500);
    submit.disabled = len === 0 || len > 500;
  }
});

// ----------------------------- handlers -----------------------------

function handleLogout() {
  Api.clearSession();
  state.currentUser = null;
  showToast('Signed out.');
  goTo('/feed');
  render();
}

async function handleLoginSubmit(form) {
  const errorSlot = document.getElementById('auth-error');
  errorSlot.innerHTML = '';
  const identifier = form.identifier.value.trim();
  const password = form.password.value;
  try {
    const { token, user } = await Api.login({ identifier, password });
    Api.setSession(token, user);
    state.currentUser = user;
    showToast(`Welcome back, ${user.displayName}.`);
    goTo('/feed');
  } catch (err) {
    errorSlot.innerHTML = `<div class="auth-error">${escapeHtml(err.message)}</div>`;
  }
}

async function handleRegisterSubmit(form) {
  const errorSlot = document.getElementById('auth-error');
  errorSlot.innerHTML = '';
  const payload = {
    displayName: form.displayName.value.trim(),
    username: form.username.value.trim(),
    email: form.email.value.trim(),
    password: form.password.value,
  };
  try {
    const { token, user } = await Api.register(payload);
    Api.setSession(token, user);
    state.currentUser = user;
    showToast(`Welcome to Thread, ${user.displayName}.`);
    goTo('/feed');
  } catch (err) {
    errorSlot.innerHTML = `<div class="auth-error">${escapeHtml(err.message)}</div>`;
  }
}

async function handleComposerSubmit(form) {
  const textarea = document.getElementById('composer-input');
  const content = textarea.value.trim();
  if (!content) return;
  const submit = document.getElementById('composer-submit');
  submit.disabled = true;
  try {
    const { post } = await Api.createPost(content);
    state.feedPosts.unshift(post);
    const root = document.getElementById('view-root');
    const scope = parseHash().name === 'following' ? 'following' : 'all';
    root.innerHTML = feedShellHtml(scope) + postListHtml(state.feedPosts, scope);
    showToast('Posted.');
  } catch (err) {
    showToast(err.message);
    submit.disabled = false;
  }
}

async function handleToggleLike(button) {
  const postId = button.dataset.postId;
  if (!state.currentUser) return goTo('/login');
  const liked = button.classList.contains('liked');
  const countEl = button.querySelector('.like-count');
  const iconEl = button.querySelector('.icon');
  const currentCount = parseInt(countEl.textContent, 10);

  // Optimistic update
  button.classList.toggle('liked', !liked);
  iconEl.innerHTML = !liked ? '&#9829;' : '&#9825;';
  countEl.textContent = liked ? currentCount - 1 : currentCount + 1;

  try {
    const result = liked ? await Api.unlikePost(postId) : await Api.likePost(postId);
    countEl.textContent = result.likeCount;
  } catch (err) {
    // revert
    button.classList.toggle('liked', liked);
    iconEl.innerHTML = liked ? '&#9829;' : '&#9825;';
    countEl.textContent = currentCount;
    showToast(err.message);
  }
}

async function handleDeletePost(button) {
  const postId = button.dataset.postId;
  if (!confirm('Delete this post? This cannot be undone.')) return;
  await Api.deletePost(postId);
  const article = document.querySelector(`article[data-post-id="${postId}"]`);
  if (article) article.remove();
  state.feedPosts = state.feedPosts.filter((p) => String(p.id) !== String(postId));
  showToast('Post deleted.');
}

async function handleToggleComments(button) {
  const postId = button.dataset.postId;
  const wrap = document.getElementById(`comments-${postId}`);
  const isOpen = wrap.style.display !== 'none';

  if (isOpen) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'flex';

  const cached = state.commentCache[postId];
  if (cached && cached.loaded) {
    renderCommentsInto(wrap, postId, cached.comments);
    return;
  }

  wrap.innerHTML = `<div class="muted" style="font-size:13px;">Loading replies…</div>`;
  try {
    const { comments } = await Api.getComments(postId);
    comments.forEach((c) => { c.postId = postId; });
    state.commentCache[postId] = { comments, loaded: true };
    renderCommentsInto(wrap, postId, comments);
  } catch (err) {
    wrap.innerHTML = `<div class="muted" style="font-size:13px;">${escapeHtml(err.message)}</div>`;
  }
}

function renderCommentsInto(wrap, postId, comments) {
  wrap.innerHTML = comments.map(commentRowHtml).join('') + commentFormHtml(postId);
}

async function handleCommentSubmit(form) {
  const postId = form.dataset.postId;
  const input = form.querySelector('input');
  const content = input.value.trim();
  if (!content) return;
  const { comment } = await Api.addComment(postId, content);
  comment.postId = postId;

  const cache = state.commentCache[postId] || { comments: [], loaded: true };
  cache.comments.push(comment);
  state.commentCache[postId] = cache;

  const wrap = document.getElementById(`comments-${postId}`);
  renderCommentsInto(wrap, postId, cache.comments);

  const article = document.querySelector(`article[data-post-id="${postId}"]`);
  if (article) {
    const countEl = article.querySelector('.comment-count');
    countEl.textContent = parseInt(countEl.textContent, 10) + 1;
  }
  const feedItem = state.feedPosts.find((p) => String(p.id) === String(postId));
  if (feedItem) feedItem.commentCount += 1;
}

async function handleDeleteComment(button) {
  const commentId = button.dataset.commentId;
  const postId = button.dataset.postId;
  if (!confirm('Remove this reply?')) return;
  await Api.deleteComment(commentId);

  const cache = state.commentCache[postId];
  if (cache) cache.comments = cache.comments.filter((c) => String(c.id) !== String(commentId));

  const row = document.querySelector(`.comment[data-comment-id="${commentId}"]`);
  if (row) row.remove();

  const article = document.querySelector(`article[data-post-id="${postId}"]`);
  if (article) {
    const countEl = article.querySelector('.comment-count');
    countEl.textContent = Math.max(0, parseInt(countEl.textContent, 10) - 1);
  }
  const feedItem = state.feedPosts.find((p) => String(p.id) === String(postId));
  if (feedItem) feedItem.commentCount = Math.max(0, feedItem.commentCount - 1);
}

async function handleFollow(username, button) {
  await Api.follow(username);
  if (button) {
    button.textContent = 'Following';
    button.classList.remove('btn-primary');
    button.classList.add('btn-ghost');
    button.dataset.action = 'unfollow';
  }
  bumpFollowerCount(1);
  showToast(`Following @${username}.`);
}

async function handleUnfollow(username, button) {
  await Api.unfollow(username);
  if (button) {
    button.textContent = 'Follow';
    button.classList.remove('btn-ghost');
    button.classList.add('btn-primary');
    button.dataset.action = 'follow';
  }
  bumpFollowerCount(-1);
  showToast(`Unfollowed @${username}.`);
}

function bumpFollowerCount(delta) {
  const header = document.getElementById('profile-header');
  if (!header) return;
  const stat = header.querySelectorAll('.profile-stats .stat strong')[1];
  if (stat) stat.textContent = Math.max(0, parseInt(stat.textContent, 10) + delta);
}

async function handleFollowSuggestion(button) {
  const username = button.dataset.username;
  await Api.follow(username);
  const row = document.querySelector(`.suggestion-row[data-username="${username}"]`);
  if (row) row.remove();
  state.suggestions = state.suggestions.filter((u) => u.username !== username);
  showToast(`Following @${username}.`);
  if (!document.querySelectorAll('.suggestion-row').length) {
    document.getElementById('rail-root').innerHTML = suggestionsCardHtml([]);
  }
}

function handleToggleEditProfile() {
  const slot = document.getElementById('edit-profile-slot');
  if (slot.innerHTML.trim()) {
    slot.innerHTML = '';
    return;
  }
  slot.innerHTML = editProfileFormHtml(state.currentUser);
}

async function handleEditProfileSubmit(form) {
  const displayName = form.displayName.value.trim();
  const bio = form.bio.value;
  const { user } = await Api.updateProfile({ displayName, bio });

  state.currentUser = { ...state.currentUser, displayName: user.displayName, bio: user.bio };
  Api.setSession(Api.getToken(), state.currentUser);

  showToast('Profile updated.');
  render();
}
