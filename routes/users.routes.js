const express = require('express');
const pool = require('../db/pool');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

async function findUserIdByUsername(username) {
  const { rows } = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
  return rows[0] ? rows[0].id : null;
}

// GET /api/users?search=&limit=&excludeFollowed=true
// Powers both the "who to follow" rail and the search box. With no search
// term it returns a handful of users, optionally excluding ones the
// current user already follows and themself.
router.get('/', optionalAuth, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 5, 25);
  const search = (req.query.search || '').trim();
  const excludeFollowed = req.query.excludeFollowed === 'true';

  try {
    const params = [];
    const clauses = [];

    if (search) {
      params.push(`%${search}%`);
      clauses.push(`(u.username ILIKE $${params.length} OR u.display_name ILIKE $${params.length})`);
    }
    if (req.user) {
      params.push(req.user.id);
      clauses.push(`u.id <> $${params.length}`);
      if (excludeFollowed) {
        clauses.push(
          `u.id NOT IN (SELECT following_id FROM follows WHERE follower_id = $${params.length})`
        );
      }
    }

    params.push(limit);
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.display_name, u.bio,
         (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count
       FROM users u
       ${whereSql}
       ORDER BY follower_count DESC, u.created_at ASC
       LIMIT $${params.length}`,
      params
    );

    res.json({
      users: rows.map((r) => ({
        username: r.username,
        displayName: r.display_name,
        bio: r.bio,
        followerCount: Number(r.follower_count),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load users.' });
  }
});

// GET /api/users/:username — public profile with counts.
router.get('/:username', optionalAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         u.id, u.username, u.display_name, u.bio, u.created_at,
         (SELECT COUNT(*) FROM posts   p WHERE p.user_id = u.id)        AS post_count,
         (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id)   AS follower_count,
         (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id)    AS following_count
       FROM users u
       WHERE u.username = $1`,
      [req.params.username]
    );
    const row = rows[0];
    if (!row) return res.status(404).json({ error: 'User not found.' });

    let isFollowing = false;
    if (req.user && req.user.id !== row.id) {
      const r = await pool.query(
        'SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2',
        [req.user.id, row.id]
      );
      isFollowing = r.rows.length > 0;
    }

    res.json({
      user: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        bio: row.bio,
        createdAt: row.created_at,
        postCount: Number(row.post_count),
        followerCount: Number(row.follower_count),
        followingCount: Number(row.following_count),
        isSelf: !!req.user && req.user.id === row.id,
        isFollowing,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load profile.' });
  }
});

// PUT /api/users/me — update displayName / bio.
router.put('/me', requireAuth, async (req, res) => {
  const { displayName, bio } = req.body || {};
  if (displayName !== undefined && !displayName.trim()) {
    return res.status(400).json({ error: 'Display name cannot be empty.' });
  }
  if (bio !== undefined && bio.length > 280) {
    return res.status(400).json({ error: 'Bio must be 280 characters or fewer.' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE users SET
         display_name = COALESCE($1, display_name),
         bio = COALESCE($2, bio)
       WHERE id = $3
       RETURNING id, username, display_name, bio, created_at`,
      [displayName, bio, req.user.id]
    );
    res.json({
      user: {
        id: rows[0].id,
        username: rows[0].username,
        displayName: rows[0].display_name,
        bio: rows[0].bio,
        createdAt: rows[0].created_at,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not update profile.' });
  }
});

// GET /api/users/:username/posts
router.get('/:username/posts', optionalAuth, async (req, res) => {
  try {
    const targetId = await findUserIdByUsername(req.params.username);
    if (!targetId) return res.status(404).json({ error: 'User not found.' });

    const { rows } = await pool.query(
      `SELECT
         p.id, p.content, p.created_at,
         u.username, u.display_name,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
         EXISTS (
           SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2
         ) AS liked_by_me
       FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $1
       ORDER BY p.created_at DESC`,
      [targetId, req.user ? req.user.id : null]
    );

    res.json({
      posts: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { username: r.username, displayName: r.display_name },
        likeCount: Number(r.like_count),
        commentCount: Number(r.comment_count),
        likedByMe: r.liked_by_me,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load posts.' });
  }
});

// POST /api/users/:username/follow
router.post('/:username/follow', requireAuth, async (req, res) => {
  try {
    const targetId = await findUserIdByUsername(req.params.username);
    if (!targetId) return res.status(404).json({ error: 'User not found.' });
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }
    await pool.query(
      'INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, targetId]
    );
    res.status(201).json({ following: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not follow user.' });
  }
});

// DELETE /api/users/:username/follow
router.delete('/:username/follow', requireAuth, async (req, res) => {
  try {
    const targetId = await findUserIdByUsername(req.params.username);
    if (!targetId) return res.status(404).json({ error: 'User not found.' });
    await pool.query(
      'DELETE FROM follows WHERE follower_id = $1 AND following_id = $2',
      [req.user.id, targetId]
    );
    res.json({ following: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not unfollow user.' });
  }
});

// GET /api/users/:username/followers
router.get('/:username/followers', async (req, res) => {
  try {
    const targetId = await findUserIdByUsername(req.params.username);
    if (!targetId) return res.status(404).json({ error: 'User not found.' });
    const { rows } = await pool.query(
      `SELECT u.username, u.display_name, u.bio
       FROM follows f JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = $1
       ORDER BY f.created_at DESC`,
      [targetId]
    );
    res.json({ followers: rows.map((r) => ({ username: r.username, displayName: r.display_name, bio: r.bio })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load followers.' });
  }
});

// GET /api/users/:username/following
router.get('/:username/following', async (req, res) => {
  try {
    const targetId = await findUserIdByUsername(req.params.username);
    if (!targetId) return res.status(404).json({ error: 'User not found.' });
    const { rows } = await pool.query(
      `SELECT u.username, u.display_name, u.bio
       FROM follows f JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = $1
       ORDER BY f.created_at DESC`,
      [targetId]
    );
    res.json({ following: rows.map((r) => ({ username: r.username, displayName: r.display_name, bio: r.bio })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load following list.' });
  }
});

module.exports = router;
