#!/usr/bin/env node
/**
 * E2E Test: Complete checkout flow
 * 1. Register/Login
 * 2. Create order (POST /api/ventas/crear)
 * 3. Get MP preference (POST /api/mp/preferencia)
 * 4. Verify order in database
 */

import { createClient } from "@supabase/supabase-js";
import fetch from "node-fetch";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const API_URL = process.env.API_URL || "http://localhost:3000";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("❌ Missing Supabase credentials");
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function test() {
  console.log("🔄 Starting E2E test...\n");

  // 1. Register test user
  const testEmail = `test-${Date.now()}@test.local`;
  const testPass = "password123";

  console.log(`📝 Registering ${testEmail}...`);
  const { data: signUpData, error: signUpError } = await sb.auth.signUp({
    email: testEmail,
    password: testPass,
  });

  if (signUpError) {
    console.error(`❌ Sign up failed: ${signUpError.message}`);
    process.exit(1);
  }

  console.log(`✅ User registered: ${signUpData.user?.id}\n`);

  // 2. Sign in
  console.log("🔐 Signing in...");
  const { data: signInData, error: signInError } = await sb.auth.signInWithPassword({
    email: testEmail,
    password: testPass,
  });

  if (signInError) {
    console.error(`❌ Sign in failed: ${signInError.message}`);
    process.exit(1);
  }

  const session = signInData.session;
  console.log(`✅ Signed in. Session token: ${session?.access_token?.slice(0, 20)}...\n`);

  // 3. Create order
  console.log("📦 Creating order...");
  const orderRes = await fetch(`${API_URL}/api/ventas/crear`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token}`,
    },
    body: JSON.stringify({
      items: [
        { id_producto: 1, cantidad: 2, precio_unitario: 100 },
        { id_producto: 2, cantidad: 1, precio_unitario: 50 },
      ],
      medio_pago: 1,
      direccion: "Calle Test 123",
      notas: "E2E test order",
    }),
  });

  const orderData = await orderRes.json();
  if (!orderData.id_venta) {
    console.error(`❌ Order creation failed:`, orderData);
    process.exit(1);
  }

  console.log(`✅ Order created: #${orderData.id_venta}\n`);

  // 4. Get MP preference
  console.log("💳 Getting Mercado Pago preference...");
  const mpRes = await fetch(`${API_URL}/api/mp/preferencia`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token}`,
    },
    body: JSON.stringify({ id_venta: orderData.id_venta }),
  });

  const mpData = await mpRes.json();
  if (!mpData.url) {
    console.error(`❌ MP preference failed:`, mpData);
    process.exit(1);
  }

  console.log(`✅ MP checkout URL: ${mpData.url?.slice(0, 60)}...\n`);

  // 5. Verify order in DB
  console.log("🔍 Verifying order in database...");
  const { data: venta, error: ventaError } = await sb
    .from("ventas")
    .select("*")
    .eq("id_venta", orderData.id_venta)
    .single();

  if (ventaError) {
    console.error(`❌ DB query failed: ${ventaError.message}`);
    process.exit(1);
  }

  console.log(`✅ Order found in DB:`);
  console.log(`   - Estado: ${venta.estado}`);
  console.log(`   - Total: $${venta.total}`);
  console.log(`   - Items: ${venta.items.length}`);
  console.log(`   - Dirección: ${venta.direccion}\n`);

  console.log("🎉 E2E TEST PASSED!");
}

test().catch(console.error);
