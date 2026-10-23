// Busca un proveedor por CUIT (comparando dígitos, porque en la base conviven formatos) y, si no existe, lo crea.
// Si hay uno con la misma razón social y sin CUIT, le completa el CUIT en vez de duplicarlo.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/supabase/schema/database.types";
import { cuitValido, digitosCuit, formatearCuit } from "@/lib/cuit";

type Sb = SupabaseClient<Database>;
export type ProveedorAsegurado = { id_proveedor: number; razon_social: string; creado: boolean };

// Solo busca (para pagos y transferencias no tiene sentido crear el proveedor).
export async function buscarProveedorPorCuit(cliente: SupabaseClient, cuit: string) {
  const sb = cliente as unknown as Sb;
  const digitos = digitosCuit(cuit);
  if (!cuitValido(digitos)) throw new Error("CUIT inválido (11 dígitos y dígito verificador)");
  const { data, error } = await sb.from("proveedores").select("id_proveedor, razon_social, cuit, estado");
  if (error) throw new Error(error.message);
  const p = data.find((x) => digitosCuit(x.cuit) === digitos);
  if (!p) throw new Error("No hay un proveedor con ese CUIT: los pagos solo se registran a proveedores existentes");
  return { id_proveedor: p.id_proveedor, razon_social: p.razon_social, creado: false };
}

export async function asegurarProveedor(cliente: SupabaseClient, cuit: string, razonSocial: string): Promise<ProveedorAsegurado> {
  const sb = cliente as unknown as Sb;
  const digitos = digitosCuit(cuit);
  const razon = razonSocial.trim();
  if (!cuitValido(digitos)) throw new Error("CUIT inválido (11 dígitos y dígito verificador)");

  const { data, error } = await sb.from("proveedores").select("id_proveedor, razon_social, cuit, estado");
  if (error) throw new Error(error.message);
  const porCuit = data.find((p) => digitosCuit(p.cuit) === digitos);
  if (porCuit) {
    if (porCuit.estado.toUpperCase() !== "ACTIVO") throw new Error(`El proveedor ${porCuit.razon_social} está inactivo`);
    return { id_proveedor: porCuit.id_proveedor, razon_social: porCuit.razon_social, creado: false };
  }

  if (razon.length < 2) throw new Error("Falta la razón social para dar de alta el proveedor");
  const sinCuit = data.find((p) => !digitosCuit(p.cuit) && p.razon_social.trim().toLowerCase() === razon.toLowerCase());
  if (sinCuit) {
    const up = await sb.from("proveedores").update({ cuit: formatearCuit(digitos) }).eq("id_proveedor", sinCuit.id_proveedor);
    if (up.error) throw new Error(up.error.message);
    return { id_proveedor: sinCuit.id_proveedor, razon_social: sinCuit.razon_social, creado: false };
  }

  const ins = await sb.from("proveedores").insert({ razon_social: razon.slice(0, 200), cuit: formatearCuit(digitos), estado: "ACTIVO" })
    .select("id_proveedor, razon_social").single();
  if (ins.error) throw new Error(ins.error.message);
  return { ...ins.data, creado: true };
}
