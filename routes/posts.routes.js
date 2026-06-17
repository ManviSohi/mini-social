const express = require('express');
const pool = require('../db/pool');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

function serializePost(r) {
  return {
    id: r.id,
    content: r.content,
    createdAt: r.created_at,
    author: { username: r.username, displayName: r.display_name },
    likeCount: Number(r.like_count),
    commentCount: Number(r.comment_count),
    likedByMe: r.liked_by_me,
  };
}

// GET /api/posts?scope=all|following&limit=&offset=
router.get('/', optionalAuth, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
  const offset = parseInt(req.query.offset, 10) || 0;
  const scope = req.query.scope === 'following' ? 'following' : 'all';

  if (scope === 'following' && !req.user) {
    return res.status(401).json({ error: 'Log in to see your following feed.' });
  }

  try {
    const params = [req.user ? req.user.id : null, limit, offset];
    const scopeClause =
      scope === 'following'
        ? `WHERE p.user_id IN (SELECT following_id FROM follows WHERE follower_id = $1) OR p.user_id = $1`
        : '';

    const { rows } = await pool.query(
      `SELECT
         p.id, p.content, p.created_at,
         u.username, u.display_name,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
         EXISTS (
           SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $1
         ) AS liked_by_me
       FROM posts p
       JOIN users u ON u.id = p.user_id
       ${scopeClause}
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      params
    );

    res.json({ posts: rows.map(serializePost) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load feed.' });
  }
});

// POST /api/posts
router.post('/', requireAuth, async (req, res) => {
  const { content } = req.body || {};
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Post content cannot be empty.' });
  }
  if (content.length > 500) {
    return res.status(400).json({ error: 'Posts must be 500 characters or fewer.' });
  }
  try {
    const { rows } = await pool.query(
      `WITH inserted AS (
         INSERT INTO posts (user_id, content) VALUES ($1, $2)
         RETURNING id, content, created_at, user_id
       )
       SELECT i.id, i.content, i.created_at, u.username, u.display_name
       FROM inserted i JOIN users u ON u.id = i.user_id`,
      [req.user.id, content.trim()]
    );
    const r = rows[0];
    res.status(201).json({
      post: {
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { username: r.username, displayName: r.display_name },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create post.' });
  }
});

// GET /api/posts/:id
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         p.id, p.content, p.created_at,
         u.username, u.display_name,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
         EXISTS (
           SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = $2
         ) AS liked_by_me
       FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.id = $1`,
      [req.params.id, req.user ? req.user.id : null]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Post not found.' });
    res.json({ post: serializePost(rows[0]) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load post.' });
  }
});

// DELETE /api/posts/:id — owner only
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_id FROM posts WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Post not found.' });
    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }
    await pool.query('DELETE FROM posts WHERE id = $1', [req.params.id]);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete post.' });
  }
});

// POST /api/posts/:id/like
router.post('/:id/like', requireAuth, async (req, res) => {
  try {
    const exists = await pool.query('SELECT 1 FROM posts WHERE id = $1', [req.params.id]);
    if (!exists.rows[0]) return res.status(404).json({ error: 'Post not found.' });
    await pool.query(
      'INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.params.id, req.user.id]
    );
    const { rows } = await pool.query('SELECT COUNT(*) FROM likes WHERE post_id = $1', [req.params.id]);
    res.status(201).json({ liked: true, likeCount: Number(rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not like post.' });
  }
});

// DELETE /api/posts/:id/like
router.delete('/:id/like', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM likes WHERE post_id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    const { rows } = await pool.query('SELECT COUNT(*) FROM likes WHERE post_id = $1', [req.params.id]);
    res.json({ liked: false, likeCount: Number(rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not unlike post.' });
  }
});

module.exports = router;
