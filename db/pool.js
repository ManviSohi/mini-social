const { Pool } = require('pg');

// The `pg` driver automatically picks up PGHOST, PGPORT, PGDATABASE, PGUSER,
// and PGPASSWORD from the environment, so no explicit config object is
// required here. Keeping a single shared pool avoids opening a new
// connection per request.
const pool = new Pool();

pool.on('error', (err) => {
  // A background/idle client error should not crash the whole process.
  console.error('Unexpected PostgreSQL error on idle client', err);
});

module.exports = pool;
