
import "dotenv/config";
import pg from "pg";
import bcrypt from "bcryptjs";

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

async function createAdmin() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  // Validate environment variables
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!name || !email || !password) {
    throw new Error(
      "Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD first"
    );
  }

  if (password.length < 8) {
    throw new Error(
      "Admin password must be at least 8 characters"
    );
  }

  // Check whether an account with this email already exists
  const existingUser = await pool.query(
    `SELECT id, name, email, role
     FROM app_users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email]
  );

  if (existingUser.rows.length > 0) {
    console.log(
      "This email already exists. No account was changed."
    );
    console.log(existingUser.rows[0]);
    return;
  }

  // Hash the password
  const passwordHash = await bcrypt.hash(password, 12);

  // Create administrator account
  const result = await pool.query(
    `INSERT INTO app_users (
      id,
      name,
      email,
      password_hash,
      role,
      is_active,
      created_date,
      updated_date
    )
    VALUES (
      gen_random_uuid()::text,
      $1,
      $2,
      $3,
      'admin',
      TRUE,
      NOW(),
      NOW()
    )
    RETURNING id, name, email, role`,
    [name, email, passwordHash]
  );

  console.log("Administrator created successfully!");
  console.log(result.rows[0]);
}

try {
  await createAdmin();
} catch (error) {
  console.error("Failed to create administrator:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
