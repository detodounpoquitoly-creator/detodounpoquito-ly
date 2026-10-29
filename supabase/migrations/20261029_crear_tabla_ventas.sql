-- Tabla de pedidos web (ventas)
-- Dropear tabla vieja si existe (con todas sus dependencias)
DROP TABLE IF EXISTS ventas CASCADE;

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

-- Habilitar Row Level Security
ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;

-- Política: usuarios leen SOLO sus propios pedidos
DROP POLICY IF EXISTS "users_read_own_ventas" ON ventas;
CREATE POLICY "users_read_own_ventas" ON ventas FOR SELECT
  USING (id_usuario = auth.uid());

-- Política: usuarios crean pedidos propios
DROP POLICY IF EXISTS "users_insert_own_ventas" ON ventas;
CREATE POLICY "users_insert_own_ventas" ON ventas FOR INSERT
  WITH CHECK (id_usuario = auth.uid());

-- Tabla de transacciones Mercado Pago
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
