// Ofertas: cuántas entran como banner en la tienda y cuándo una oferta está vigente.
export const MAX_BANNERS = 4;

export type VigenciaOferta = { activa: boolean; desde: string; hasta: string | null };

export const vigente = (o: VigenciaOferta) =>
  o.activa && new Date(o.desde) <= new Date() && (!o.hasta || new Date(o.hasta) > new Date());
