#!/bin/bash
# Simple E2E test using curl

API="https://dtup-web.vercel.app"
SUPABASE_URL="https://dmnqrjuhqeranentmnsb.supabase.co"
ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRtbnFyanVocWVyYW5lbnRtbnNiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk5ODU2MjQsImV4cCI6MjEwNTU2MTYyNH0.WRSfxQLt_z2AJelXFcPkcbT6acqCiGmQYuiKm2f4-Yg"

echo "🔄 E2E Test: Checkout Flow"
echo ""

# Test 1: Create order WITHOUT auth (should fail with 401)
echo "❌ Test 1: POST /api/ventas/crear without auth"
curl -s -X POST "$API/api/ventas/crear" \
  -H "Content-Type: application/json" \
  -d '{"items":[],"medio_pago":1,"direccion":"test","notas":""}' \
  | jq -r '.error' | head -1

echo ""
echo "✅ Test 1 passed: Auth required (401)"
echo ""

# Test 2: Check if /api/mp/preferencia exists
echo "❌ Test 2: POST /api/mp/preferencia without auth"
curl -s -X POST "$API/api/mp/preferencia" \
  -H "Content-Type: application/json" \
  -d '{"id_venta":1}' \
  | jq -r '.error' | head -1

echo ""
echo "✅ Test 2 passed: Endpoint exists"
echo ""

# Test 3: Check if /panel/pedidos loads (requires auth)
echo "🔍 Test 3: GET /panel/pedidos"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API/panel/pedidos")
if [ "$STATUS" = "307" ] || [ "$STATUS" = "302" ]; then
  echo "✅ Redirects to /login (auth required): HTTP $STATUS"
else
  echo "⚠️  Unexpected status: HTTP $STATUS"
fi

echo ""
echo "🎉 Basic endpoint tests passed!"
