# Thread — a mini social media platform

A small social app with user profiles, posts, comments, likes, and a follow
system. Express.js + PostgreSQL on the backend, vanilla HTML/CSS/JS on the
front end — no build step required.

## Features

- **Accounts** — register/login with a hashed password (bcrypt) and a JWT
  session token.
- **User profiles** — display name, bio, post/follower/following counts,
  editable by the owner.
- **Posts** — create and delete your own posts, 500 character limit.
- **Comments** — threaded replies on each post, 300 character limit.
- **Likes** — like/unlike any post, with a live count.
- **Follow system** — follow/unfollow other users; a "Following" feed shows
  posts only from people you follow; a "Who to follow" rail suggests people
  you don't follow yet.

## Project layout

```
mini-social/
  server.js              Express app entry point
  db/
    schema.sql           Table definitions (users, posts, comments, likes, follows)
    pool.js              Shared PostgreSQL connection pool
    migrate.js            Applies schema.sql
    seed.js               Loads demo users/posts/comments/likes/follows
  middleware/
    auth.js               JWT verification middleware
  routes/
    auth.routes.js         /api/auth/*
    users.routes.js         /api/users/*
    posts.routes.js          /api/posts/*
    comments.routes.js       /api/posts/:id/comments, /api/comments/:id
  public/                  Static frontend (served directly by Express)
    index.html
    css/style.css
    js/api.js              fetch() wrapper + auth token storage
    js/app.js              router, rendering, event handling
```

## Prerequisites

- Node.js 18+
- PostgreSQL 13+ (a local install or any hosted instance)

## Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Create a database and user** (skip if you already have one)

   ```bash
   sudo -u postgres psql -c "CREATE USER minisocial WITH PASSWORD 'minisocial_dev_pw';"
   sudo -u postgres psql -c "CREATE DATABASE minisocial OWNER minisocial;"
   ```

3. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` with your database credentials and a long random
   `JWT_SECRET`. The defaults match the user/database created above.

4. **Apply the schema**

   ```bash
   npm run migrate
   ```

5. **(Optional) load demo data** — four demo accounts with posts, comments,
   likes, and follows already set up. Every demo account's password is
   `password123`.

   ```bash
   npm run seed
   ```

   Demo usernames: `maya_codes`, `theo_writes`, `rin_designs`, `sam_runs`.

6. **Run the server**

   ```bash
   npm start
   ```

   Then open `http://localhost:3000` (or whatever `PORT` you set).

   `npm run dev` restarts the server automatically on file changes.

## API reference

All endpoints are mounted under `/api`. Authenticated routes expect
`Authorization: Bearer <token>`.

| Method | Path                          | Auth     | Description                          |
|--------|-------------------------------|----------|---------------------------------------|
| POST   | /auth/register                | —        | Create an account                     |
| POST   | /auth/login                   | —        | Log in, returns a JWT                 |
| GET    | /auth/me                      | required | Current user                          |
| GET    | /users?search=&excludeFollowed=&limit= | optional | List/search users          |
| GET    | /users/:username              | optional | Public profile + counts               |
| PUT    | /users/me                     | required | Update displayName / bio              |
| GET    | /users/:username/posts        | optional | A user's posts                        |
| POST   | /users/:username/follow       | required | Follow a user                         |
| DELETE | /users/:username/follow       | required | Unfollow a user                       |
| GET    | /users/:username/followers    | —        | Follower list                         |
| GET    | /users/:username/following    | —        | Following list                        |
| GET    | /posts?scope=all\|following    | optional | Feed                                  |
| POST   | /posts                        | required | Create a post                         |
| GET    | /posts/:id                    | optional | Single post                           |
| DELETE | /posts/:id                    | required | Delete your own post                  |
| POST   | /posts/:id/like                | required | Like a post                           |
| DELETE | /posts/:id/like                | required | Unlike a post                         |
| GET    | /posts/:id/comments             | —        | List comments on a post               |
| POST   | /posts/:id/comments              | required | Add a comment                         |
| DELETE | /comments/:id                  | required | Delete your own comment               |

## Notes on the frontend

`public/js/app.js` is a small hash-router (`#/feed`, `#/following`,
`#/profile`, `#/profile/:username`, `#/login`, `#/register`) that renders
HTML strings into the page and uses a single delegated click/submit
listener for interactivity, so no framework or bundler is needed. The auth
token is kept in `localStorage` and attached automatically by
`public/js/api.js`.

## Security notes for production use

This is a learning/demo project. Before deploying it anywhere real:

- Set a strong, random `JWT_SECRET` and keep it out of version control.
- Put the app behind HTTPS.
- Add rate limiting to `/api/auth/login` and `/api/auth/register`.
- Consider shorter-lived JWTs with refresh tokens instead of a 7-day token.
