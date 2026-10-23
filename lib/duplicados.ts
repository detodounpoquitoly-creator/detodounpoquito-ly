// Clave para detectar productos duplicados: mismo nombre (sin tildes, mayúsculas ni espacios de más), marca y
// presentación. No alcanza para asegurar que lo sean (p. ej. "Jabon Manos 5 Lts." en 6 fragancias sin nombre):
// el borrado pide confirmación mostrando código y precio.
import { norm } from "@/lib/reglas-precios";

export type ProductoClave = {
  nombre: string; marca: string | null; es_fraccion: boolean; tipo_fraccion: string | null; cantidad_fraccion?: number | null;
};

export const claveDuplicado = (p: ProductoClave) =>
  [norm(p.nombre).replace(/\s+/g, " "), norm(p.marca), p.es_fraccion ? 1 : 0, norm(p.tipo_fraccion), Number(p.cantidad_fraccion ?? 0)].join("|");

// Agrupa por clave y devuelve, para cada producto duplicado, los ids de los otros del grupo.
export function gruposDuplicados<T extends ProductoClave & { id_producto?: number }>(lista: T[]) {
  const porClave = new Map<string, number[]>();
  for (const p of lista) if (p.id_producto) porClave.set(claveDuplicado(p), [...(porClave.get(claveDuplicado(p)) ?? []), p.id_producto]);
  const otros = new Map<number, number[]>();
  for (const ids of porClave.values()) if (ids.length > 1) for (const id of ids) otros.set(id, ids.filter((x) => x !== id));
  return otros;
}
