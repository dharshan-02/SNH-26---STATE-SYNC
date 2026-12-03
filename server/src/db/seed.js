import { pool } from "./pool.js";
try {
  await pool.query(
    "INSERT INTO users(id,name,email) VALUES('demo-user','Jordan Davis','jordan@northstar.co') ON CONFLICT(id) DO NOTHING",
  );
  console.log("Demo user ready.");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
