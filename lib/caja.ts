// Caja del mostrador: fecha de Argentina, PIN y cookie de desbloqueo.
// Solo servidor: usa crypto y la service role. No importar desde componentes "use client".
import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const COOKIE_CAJA = "dtup_caja";
export const PIN_INICIAL = "1234";
export const MAX_INTENTOS = 5;
export const BLOQUEO_MINUTOS = 5;

export class FaltaMigracion extends Error {
  constructor() {
    super("Falta correr la migración 20261205_caja_y_fraccion.sql en el SQL Editor.");
    this.name = "FaltaMigracion";
  }
}

type Config = {
  pin_hash: string;
  pin_salt: string;
  intentos: number;
  bloqueado_hasta: string | null;
};

const esFaltaTabla = (e: unknown) => {
  if (!e || typeof e !== "object") return false;
  const { code, message } = e as { code?: string; message?: string };
  return code === "42P01" || code === "PGRST205" || /does not exist|Could not find the table/i.test(message ?? "");
};

// Fecha de hoy en Argentina, en formato YYYY-MM-DD.
export function hoyAR(): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

// "2026-12-05" -> "05/12/2026".
export function fechaLegible(fecha: string): string {
  const [a, m, d] = fecha.split("-");
  return a && m && d ? `${d}/${m}/${a}` : fecha;
}

const secreto = () =>
  process.env.CAJA_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dtup-caja-local";

export function firmar(fecha: string): string {
  return createHmac("sha256", secreto()).update(`caja:${fecha}`).digest("hex");
}

export function cookieValida(valor: string | undefined, fecha: string): boolean {
  if (!valor) return false;
  const [f, firma] = valor.split(".");
  if (f !== fecha || !firma) return false;
  try {
    const a = Buffer.from(firma, "hex");
    const b = Buffer.from(firmar(fecha), "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

const hash = (pin: string, salt: string) =>
  createHash("sha256").update(`${salt}:${pin}`).digest("hex");

async function leerConfig(): Promise<Config | null> {
  const { data, error } = await supabaseAdmin()
    .from("caja_config")
    .select("pin_hash,pin_salt,intentos,bloqueado_hasta")
    .eq("id", true)
    .maybeSingle();
  if (error) {
    if (esFaltaTabla(error)) throw new FaltaMigracion();
    throw error;
  }
  return (data as Config | null) ?? null;
}

// Crea la fila la primera vez, con el PIN inicial.
export async function asegurarConfig(): Promise<Config> {
  const actual = await leerConfig();
  if (actual) return actual;
  const salt = randomBytes(16).toString("hex");
  const { data, error } = await supabaseAdmin()
    .from("caja_config")
    .insert({ id: true, pin_hash: hash(PIN_INICIAL, salt), pin_salt: salt, intentos: 0, bloqueado_hasta: null })
    .select("pin_hash,pin_salt,intentos,bloqueado_hasta")
    .single();
  if (error) {
    if (esFaltaTabla(error)) throw new FaltaMigracion();
    throw error;
  }
  return data as Config;
}

export async function verificarPin(pin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await asegurarConfig();
  if (cfg.bloqueado_hasta && new Date(cfg.bloqueado_hasta).getTime() > Date.now()) {
    return { ok: false, error: `Demasiados intentos. Probá en ${BLOQUEO_MINUTOS} minutos.` };
  }
  if (hash(pin, cfg.pin_salt) === cfg.pin_hash) {
    await supabaseAdmin()
      .from("caja_config")
      .update({ intentos: 0, bloqueado_hasta: null, actualizado_en: new Date().toISOString() })
      .eq("id", true);
    return { ok: true };
  }
  const intentos = (cfg.intentos ?? 0) + 1;
  const bloquear = intentos >= MAX_INTENTOS;
  await supabaseAdmin()
    .from("caja_config")
    .update({
      intentos: bloquear ? 0 : intentos,
      bloqueado_hasta: bloquear ? new Date(Date.now() + BLOQUEO_MINUTOS * 60_000).toISOString() : null,
      actualizado_en: new Date().toISOString(),
    })
    .eq("id", true);
  return {
    ok: false,
    error: bloquear
      ? `Demasiados intentos. Esperá ${BLOQUEO_MINUTOS} minutos.`
      : `PIN incorrecto. Te quedan ${MAX_INTENTOS - intentos} intentos.`,
  };
}

export async function cambiarPin(nuevo: string): Promise<void> {
  await asegurarConfig();
  const salt = randomBytes(16).toString("hex");
  const { error } = await supabaseAdmin()
    .from("caja_config")
    .update({
      pin_hash: hash(nuevo, salt),
      pin_salt: salt,
      intentos: 0,
      bloqueado_hasta: null,
      actualizado_en: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) {
    if (esFaltaTabla(error)) throw new FaltaMigracion();
    throw error;
  }
}
