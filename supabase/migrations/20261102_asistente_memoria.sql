-- Asistente: memoria de comandos (entrenamiento) y registro de voz/escaneos.
-- Fase 1: no cambia productos ni stock. Los comandos nuevos entran como 'pendiente' y el administrador los aprueba.

CREATE TABLE IF NOT EXISTS public.asistente_comandos (
  id bigserial PRIMARY KEY,
  frase text NOT NULL,
  frase_norm text NOT NULL UNIQUE,
  accion text,
  parametros jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobado', 'rechazado')),
  creado_por uuid DEFAULT auth.uid(),
  aprobado_por uuid,
  aprobado_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.asistente_registro (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  id_usuario uuid DEFAULT auth.uid(),
  tipo text NOT NULL CHECK (tipo IN ('voz', 'escaneo')),
  entrada text NOT NULL,
  resultado text NOT NULL,
  id_producto integer
);

ALTER TABLE public.asistente_comandos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asistente_registro ENABLE ROW LEVEL SECURITY;

-- Comandos: vendedor y administrador leen; cualquiera de los dos propone (solo como pendiente); el administrador puede cargar aprobados a mano; solo el administrador aprueba o rechaza.
CREATE POLICY asist_com_sel ON public.asistente_comandos FOR SELECT TO authenticated
  USING (rol_actual() IN ('vendedor', 'administrador'));
CREATE POLICY asist_com_ins ON public.asistente_comandos FOR INSERT TO authenticated
  WITH CHECK (rol_actual() IN ('vendedor', 'administrador') AND (estado = 'pendiente' OR es_admin()));
CREATE POLICY asist_com_upd ON public.asistente_comandos FOR UPDATE TO authenticated
  USING (es_admin()) WITH CHECK (es_admin());

-- Registro: cada usuario escribe lo suyo; lee el administrador.
CREATE POLICY asist_reg_ins ON public.asistente_registro FOR INSERT TO authenticated
  WITH CHECK (rol_actual() IN ('vendedor', 'administrador') AND id_usuario = auth.uid());
CREATE POLICY asist_reg_sel ON public.asistente_registro FOR SELECT TO authenticated
  USING (es_admin());
