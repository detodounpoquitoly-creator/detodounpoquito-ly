import { NextResponse, type NextRequest } from "next/server";

/**
 * Initialize database schema
 * POST /api/admin/init-db?key=ADMIN_INIT_KEY
 *
 * This endpoint drops and recreates the ventas and mp_transacciones tables
 * It requires a valid ADMIN_INIT_KEY query parameter
 */

const ADMIN_INIT_KEY = process.env.ADMIN_INIT_KEY || "init-dtup-2026";

export async function POST(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const key = searchParams.get("key");

  // Simple auth
  if (key !== ADMIN_INIT_KEY) {
    return NextResponse.json({ error: "Invalid key" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Missing Supabase credentials" },
      { status: 500 }
    );
  }

  const sql = `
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

    CREATE POLICY "users_read_own_ventas" ON ventas FOR SELECT
      USING (id_usuario = auth.uid());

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

  try {
    // Execute SQL via Supabase REST API using service role
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/q`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ query: sql }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Supabase error:", data);
      return NextResponse.json(
        {
          status: "error",
          message: "Database initialization failed",
          note: "Try manually in Supabase SQL Editor",
        },
        { status: 500 }
      );
    }

    console.log("✅ Database initialized successfully");
    return NextResponse.json({
      status: "success",
      message: "Database schema initialized",
      tables: ["ventas", "mp_transacciones"],
    });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      {
        error: String(error),
        message: "Failed to initialize database",
      },
      { status: 500 }
    );
  }
}
