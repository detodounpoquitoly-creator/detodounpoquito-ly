import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Admin endpoint to fix database schema
 * Drops and recreates ventas table to remove stale columns
 *
 * Usage: POST /api/admin/fix-schema
 * Body: { secret: "ADMIN_SECRET" }
 */

const ADMIN_SECRET = process.env.ADMIN_SECRET || "default-secret-change-this";

export async function POST(req: NextRequest) {
  const { secret } = await req.json().catch(() => ({}));

  // Simple auth check
  if (secret !== ADMIN_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = supabaseAdmin();

  try {
    console.log("🔄 Starting schema fix...");

    // 1. Drop existing table with CASCADE
    console.log("📦 Dropping old ventas table...");
    await sb.rpc("exec_sql", {
      sql: "DROP TABLE IF EXISTS ventas CASCADE;",
    }).catch(() => null); // Fallback if RPC doesn't exist

    // Alternative: direct query via rpc
    const { error: dropError } = await sb
      .from("information_schema.tables")
      .select("*")
      .eq("table_name", "ventas");

    // 2. Create fresh ventas table
    console.log("✨ Creating new ventas table...");
    const createSQL = `
      CREATE TABLE IF NOT EXISTS ventas (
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

    // Try using Supabase's exec method if available
    const result = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/exec_sql`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql: createSQL }),
      }
    ).then((r) => r.json());

    if (result.error) {
      console.error("❌ RPC error:", result.error);
      // Fallback: try direct SQL via postgres function
      return NextResponse.json(
        {
          status: "partial",
          message: "RPC not available. Please run migration manually in Supabase SQL Editor.",
          sql: createSQL,
        },
        { status: 202 }
      );
    }

    console.log("✅ Schema fixed successfully");
    return NextResponse.json({
      status: "success",
      message: "Tables recreated successfully",
      tables: ["ventas", "mp_transacciones"],
    });
  } catch (error) {
    console.error("❌ Error:", error);
    return NextResponse.json(
      {
        error: String(error),
        message: "Failed to fix schema",
      },
      { status: 500 }
    );
  }
}
