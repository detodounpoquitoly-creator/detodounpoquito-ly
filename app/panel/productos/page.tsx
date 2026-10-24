import ProductosCliente, { FILTROS_VALIDOS, type Filtro } from "./productos-cliente";

// /panel/productos?filtro=stockbajo (o negativo, sincosto…): abre la lista con ese filtro (enlaces del asistente).
export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const { filtro } = await searchParams;
  const inicial = (FILTROS_VALIDOS as string[]).includes(filtro ?? "") ? (filtro as Filtro) : "todos";
  return <ProductosCliente filtroInicial={inicial} />;
}
