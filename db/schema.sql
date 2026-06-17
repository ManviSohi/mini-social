-- Mini Social Media Platform — PostgreSQL schema
-- Run via `npm run migrate` (executes this file against the configured database).

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  username        VARCHAR(30)  UNIQUE NOT NULL,
  email           VARCHAR(255) UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  display_name    VARCHAR(50)  NOT NULL,
  bio             VARCHAR(280) NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT username_format CHECK (username ~ '^[a-zA-Z0-9_]{3,30}$')
);

CREATE TABLE IF NOT EXISTS posts (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content         VARCHAR(500) NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comments (
  id              SERIAL PRIMARY KEY,
  post_id         INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content         VARCHAR(300) NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS likes (
  post_id         INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT no_self_follow CHECK (follower_id <> following_id)
);

-- Indexes for the lookups the app does most often.
CREATE INDEX IF NOT EXISTS idx_posts_user_id        ON posts (user_id);
CREATE INDEX IF NOT EXISTS idx_posts_created_at      ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_post_id      ON comments (post_id);
CREATE INDEX IF NOT EXISTS idx_likes_post_id         ON likes (post_id);
CREATE INDEX IF NOT EXISTS idx_follows_following_id  ON follows (following_id);
CREATE INDEX IF NOT EXISTS idx_follows_follower_id   ON follows (follower_id);
