import dotenv from "dotenv";
import { app } from "./app.js";
import { pool } from "./db/pool.js";
dotenv.config();
if (
  process.env.NODE_ENV === "production" &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
) {
  throw new Error(
    "Set JWT_SECRET to a random value of at least 32 characters in production.",
  );
}
const port = Number(process.env.PORT || 4000);
app.listen(port, async () => {
  console.log(`ContinuityOS API listening on ${port}`);
  try {
    await pool.query(
      "INSERT INTO users(id,name,email) VALUES($1,'Jordan Davis','jordan@northstar.co') ON CONFLICT(id) DO NOTHING",
      [process.env.DEMO_USER_ID || "demo-user"],
    );
  } catch (e) {
    console.error(
      "Database unavailable; API will return database errors until migrations/database are ready:",
      e.message,
    );
  }
});
