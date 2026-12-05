const app = require('./app');
const pool = require('./config/db');
const { ensureSchema } = require('./config/ensureSchema');

const PORT = Number(process.env.PORT || 5000);

async function start() {
  try {
    await pool.query('SELECT 1');
    await ensureSchema();
    console.log('MySQL connection & schema verified.');
  } catch (err) {
    console.warn('Warning: MySQL connection check failed at startup:', err.message);
    console.warn('Make sure MySQL is running and DB_PASSWORD in backend/.env is correct, then run: npm run init-db');
  }

  app.listen(PORT, () => {
    console.log(`SK Geo Drill Backend running on http://localhost:${PORT}`);
  });
}

start();
