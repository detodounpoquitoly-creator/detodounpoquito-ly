import ProductosCliente, { type Filtro } from "./productos-cliente";

// Valores del tipo Filtro. Van acá y no importados de productos-cliente: un valor exportado desde un
// módulo "use client" llega al servidor como referencia de cliente, no como arreglo.
const FILTROS_VALIDOS: Filtro[] = ["todos", "alza", "revisar", "lista", "bajo", "stockbajo", "negativo", "referencia", "ocultos", "visibles", "sinprecio", "sincosto", "inactivos", "duplicados"];

// /panel/productos?filtro=stockbajo (o negativo, sincosto…): abre la lista con ese filtro (enlaces del asistente).
export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const { filtro } = await searchParams;
  const inicial = (FILTROS_VALIDOS as string[]).includes(filtro ?? "") ? (filtro as Filtro) : "todos";
  return <ProductosCliente filtroInicial={inicial} />;
}
