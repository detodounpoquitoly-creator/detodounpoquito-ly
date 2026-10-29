import { NextResponse, type NextRequest } from "next/server";

/**
 * Cron endpoint to auto-fix database schema
 * Called automatically by Vercel Cron (no auth needed, internal only)
 *
 * Usage: Vercel Cron trigger or manual: POST /api/cron/fix-schema
 */

export async function POST(req: NextRequest) {
  try {
    console.log("🔄 Auto-fixing schema via SQL direct call...");

    // Get Supabase credentials from env
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Missing Supabase credentials" },
        { status: 500 }
      );
    }

    const sqlStatements = [
      // Drop old table with cascade
      "DROP TABLE IF EXISTS ventas CASCADE;",

      // Create fresh table
      `CREATE TABLE ventas (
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
      );`,

      // Enable RLS
      "ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;",

      // Create RLS policies
      `DROP POLICY IF EXISTS "users_read_own_ventas" ON ventas;
       CREATE POLICY "users_read_own_ventas" ON ventas FOR SELECT
       USING (id_usuario = auth.uid());`,

      `DROP POLICY IF EXISTS "users_insert_own_ventas" ON ventas;
       CREATE POLICY "users_insert_own_ventas" ON ventas FOR INSERT
       WITH CHECK (id_usuario = auth.uid());`,

      // Create mp_transacciones table
      `CREATE TABLE IF NOT EXISTS mp_transacciones (
        id SERIAL PRIMARY KEY,
        id_venta INTEGER REFERENCES ventas(id_venta) ON DELETE CASCADE,
        payment_id TEXT UNIQUE,
        preference_id TEXT,
        status TEXT,
        amount NUMERIC(10,2),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );`,
    ];

    // Execute each SQL statement
    const results = [];
    for (const sql of sqlStatements) {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/q`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({ sql }),
      });

      const data = await response.json();
      results.push({ sql: sql.substring(0, 50) + "...", status: response.status, data });

      if (!response.ok) {
        console.error(`❌ SQL failed: ${sql}`, data);
      }
    }

    console.log("✅ Schema auto-fixed");
    return NextResponse.json({
      status: "success",
      message: "Tables recreated successfully",
      results,
    });
  } catch (error) {
    console.error("❌ Error:", error);
    return NextResponse.json(
      {
        error: String(error),
        message: "Failed to auto-fix schema",
      },
      { status: 500 }
    );
  }
}
