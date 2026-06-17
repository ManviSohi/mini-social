const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/posts/:id/comments
router.get('/posts/:id/comments', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.content, c.created_at, u.username, u.display_name
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id = $1
       ORDER BY c.created_at ASC`,
      [req.params.id]
    );
    res.json({
      comments: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { username: r.username, displayName: r.display_name },
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load comments.' });
  }
});

// POST /api/posts/:id/comments
router.post('/posts/:id/comments', requireAuth, async (req, res) => {
  const { content } = req.body || {};
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Comment cannot be empty.' });
  }
  if (content.length > 300) {
    return res.status(400).json({ error: 'Comments must be 300 characters or fewer.' });
  }
  try {
    const postExists = await pool.query('SELECT 1 FROM posts WHERE id = $1', [req.params.id]);
    if (!postExists.rows[0]) return res.status(404).json({ error: 'Post not found.' });

    const { rows } = await pool.query(
      `WITH inserted AS (
         INSERT INTO comments (post_id, user_id, content) VALUES ($1, $2, $3)
         RETURNING id, content, created_at, user_id
       )
       SELECT i.id, i.content, i.created_at, u.username, u.display_name
       FROM inserted i JOIN users u ON u.id = i.user_id`,
      [req.params.id, req.user.id, content.trim()]
    );
    const r = rows[0];
    res.status(201).json({
      comment: {
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { username: r.username, displayName: r.display_name },
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not add comment.' });
  }
});

// DELETE /api/comments/:id — owner only
router.delete('/comments/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_id FROM comments WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Comment not found.' });
    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own comments.' });
    }
    await pool.query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not delete comment.' });
  }
});

module.exports = router;
