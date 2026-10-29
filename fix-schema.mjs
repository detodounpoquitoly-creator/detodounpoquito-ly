#!/usr/bin/env node
/**
 * Fix Supabase schema - Drop and recreate ventas table
 * Usage: node fix-schema.mjs
 *
 * Requirements:
 * - NEXT_PUBLIC_SUPABASE_URL in .env.local
 * - SUPABASE_SERVICE_ROLE_KEY in .env.local
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, ".env.local");

// Read .env.local
if (!fs.existsSync(envPath)) {
  console.error("❌ .env.local not found");
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
envContent.split("\n").forEach((line) => {
  const [key, value] = line.split("=");
  if (key && value) env[key.trim()] = value.trim();
});

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const SQL = `
DROP TABLE IF EXISTS ventas CASCADE;

CREATE TABLE ventas (
  id_venta SERIAL PRIMARY KEY,
  id_usuario UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  items JSONB NOT NULL,
  total NUMERIC(10,2) NOT NULL,
  estado TEXT NOT NULL DEFAULT 'PENDIENTE',
  medio_pago INTEGER DEFAULT 1,
  canal TEXT DEFAULT 'WEB',
  numero_rastreo TEXT NULL,
  direccion TEXT NULL,
  notas TEXT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_read_own_ventas" ON ventas;
CREATE POLICY "users_read_own_ventas" ON ventas FOR SELECT
  USING (id_usuario = auth.uid());

DROP POLICY IF EXISTS "users_insert_own_ventas" ON ventas;
CREATE POLICY "users_insert_own_ventas" ON ventas FOR INSERT
  WITH CHECK (id_usuario = auth.uid());

CREATE TABLE IF NOT EXISTS mp_transacciones (
  id SERIAL PRIMARY KEY,
  id_venta INTEGER REFERENCES ventas(id_venta) ON DELETE CASCADE,
  payment_id TEXT UNIQUE,
  preference_id TEXT,
  status TEXT,
  amount NUMERIC(10,2),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
`;

async function fixSchema() {
  console.log("🔄 Fixing schema...");

  try {
    // Execute SQL via Supabase RPC (using postgres function)
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/exec_sql`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({ sql: SQL }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("❌ RPC failed. Trying fallback...");
      await fixSchemaViaSql();
      return;
    }

    console.log("✅ Schema fixed successfully!");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
}

async function fixSchemaViaSql() {
  console.log("🔄 Using direct SQL execution...");

  // Split SQL into individual statements and execute each
  const statements = SQL.split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    try {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/sql`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: statement + ";" }),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        console.error(`❌ Statement failed: ${statement.substring(0, 50)}...`);
        console.error(error);
      }
    } catch (error) {
      console.error(`❌ Error executing: ${statement.substring(0, 50)}...`);
      console.error(error.message);
    }
  }

  console.log("✅ Schema fix attempt complete!");
}

fixSchema();
