// Supabase (PostgREST) devuelve como máximo 1000 filas por consulta y corta sin avisar.
// traerTodo pide tandas de 1000 con .range() hasta que una venga incompleta.
// La consulta tiene que tener un orden estable (terminar en una columna única, p. ej. el id) para no repetir ni saltear filas.
const TANDA = 1000;

type Respuesta<T> = { data: T[] | null; error: { message: string } | null };

export async function traerTodo<T>(armar: (desde: number, hasta: number) => PromiseLike<Respuesta<T>>): Promise<Respuesta<T>> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TANDA) {
    const { data, error } = await armar(desde, desde + TANDA - 1);
    if (error) return { data: filas, error };
    filas.push(...(data ?? []));
    if (!data || data.length < TANDA) return { data: filas, error: null };
  }
}
