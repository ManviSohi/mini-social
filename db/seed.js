// Populates the database with a handful of demo users, posts, comments,
// likes, and follows so the app has something to look at immediately.
// Usage: npm run seed
// Safe to re-run: it wipes the four tables first (in dependency order).

require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./pool');

const DEMO_USERS = [
  { username: 'maya_codes', email: 'maya@example.com', password: 'password123', displayName: 'Maya Patel', bio: 'Building small things on the internet.' },
  { username: 'theo_writes', email: 'theo@example.com', password: 'password123', displayName: 'Theo Brandt', bio: 'Notes on books, coffee, and long walks.' },
  { username: 'rin_designs', email: 'rin@example.com', password: 'password123', displayName: 'Rin Okafor', bio: 'Product designer. Currently obsessed with type systems.' },
  { username: 'sam_runs', email: 'sam@example.com', password: 'password123', displayName: 'Sam Delgado', bio: '5k PR: 19:42. Always chasing the next one.' },
];

const DEMO_POSTS = [
  { username: 'maya_codes', content: 'Finally got the follow system working end to end. Small wins.' },
  { username: 'maya_codes', content: 'Hot take: a good README is worth more than a clever abstraction.' },
  { username: 'theo_writes', content: 'Reread an old favorite this weekend and it hit completely differently.' },
  { username: 'rin_designs', content: 'Spent the afternoon tuning a type scale. Four sizes is almost always enough.' },
  { username: 'rin_designs', content: 'Color contrast checkers should be a mandatory part of every design review.' },
  { username: 'sam_runs', content: 'Easy 8 miles this morning before the heat kicked in.' },
];

const DEMO_COMMENTS = [
  { postContent: 'Finally got the follow system working end to end. Small wins.', username: 'rin_designs', content: 'Small wins are still wins! Looks great.' },
  { postContent: 'Finally got the follow system working end to end. Small wins.', username: 'theo_writes', content: 'The unfollow button actually working is underrated.' },
  { postContent: 'Spent the afternoon tuning a type scale. Four sizes is almost always enough.', username: 'maya_codes', content: 'Sending this to my whole team.' },
  { postContent: 'Easy 8 miles this morning before the heat kicked in.', username: 'maya_codes', content: 'Inspiring. I will not be doing that.' },
];

const DEMO_LIKES = [
  { postContent: 'Finally got the follow system working end to end. Small wins.', usernames: ['theo_writes', 'rin_designs', 'sam_runs'] },
  { postContent: 'Spent the afternoon tuning a type scale. Four sizes is almost always enough.', usernames: ['maya_codes', 'theo_writes'] },
  { postContent: 'Easy 8 miles this morning before the heat kicked in.', usernames: ['maya_codes'] },
];

const DEMO_FOLLOWS = [
  { follower: 'maya_codes', following: 'rin_designs' },
  { follower: 'maya_codes', following: 'theo_writes' },
  { follower: 'theo_writes', following: 'rin_designs' },
  { follower: 'rin_designs', following: 'maya_codes' },
  { follower: 'sam_runs', following: 'maya_codes' },
  { follower: 'sam_runs', following: 'rin_designs' },
];

async function seed() {
  console.log('Clearing existing data ...');
  await pool.query('TRUNCATE likes, follows, comments, posts, users RESTART IDENTITY CASCADE');

  console.log('Creating users ...');
  const userIdByUsername = {};
  for (const u of DEMO_USERS) {
    const hash = await bcrypt.hash(u.password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (username, email, password_hash, display_name, bio)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [u.username, u.email, hash, u.displayName, u.bio]
    );
    userIdByUsername[u.username] = rows[0].id;
  }

  console.log('Creating posts ...');
  const postIdByContent = {};
  for (const p of DEMO_POSTS) {
    const { rows } = await pool.query(
      `INSERT INTO posts (user_id, content) VALUES ($1, $2) RETURNING id`,
      [userIdByUsername[p.username], p.content]
    );
    postIdByContent[p.content] = rows[0].id;
  }

  console.log('Creating comments ...');
  for (const c of DEMO_COMMENTS) {
    await pool.query(
      `INSERT INTO comments (post_id, user_id, content) VALUES ($1, $2, $3)`,
      [postIdByContent[c.postContent], userIdByUsername[c.username], c.content]
    );
  }

  console.log('Creating likes ...');
  for (const l of DEMO_LIKES) {
    for (const username of l.usernames) {
      await pool.query(
        `INSERT INTO likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [postIdByContent[l.postContent], userIdByUsername[username]]
      );
    }
  }

  console.log('Creating follows ...');
  for (const f of DEMO_FOLLOWS) {
    await pool.query(
      `INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userIdByUsername[f.follower], userIdByUsername[f.following]]
    );
  }

  console.log('Seed complete. Demo accounts (all use password "password123"):');
  DEMO_USERS.forEach((u) => console.log(`  - ${u.username}`));
  await pool.end();
}

seed().catch((err) => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
