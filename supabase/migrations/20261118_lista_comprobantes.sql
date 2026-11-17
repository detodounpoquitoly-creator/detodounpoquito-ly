-- Lista de comprobantes con los efectos resueltos (cuenta corriente, stock, descuento) y la ultima modificacion.
-- Evita calcular todo en el navegador y deja una sola fuente para la grilla.

create or replace view public.v_comprobantes_lista
with (security_invoker = true) as
select c.id_comprobante,
       c.fecha_registro::date as fecha_carga,
       c.fecha_comprobante,
       c.tipo_comprobante,
       c.numero_comprobante,
       pv.razon_social as proveedor,
       c.subtotal,
       c.total_iva,
       coalesce(c.perc_iibb, 0) as perc_iibb,
       coalesce(c.perc_iva, 0) as perc_iva,
       c.total_percepciones,
       c.total_comprobante,
       c.estado,
       c.nota_revision,
       c.imagen_path,
       c.id_archivo_drive,
       (c.cta_cte_aplicada_at is not null) as cuenta_aplicada,
       c.imputa_stock,
       (select coalesce(sum(i.precio_unitario * i.cantidad) - c.subtotal, 0)
          from items_compra i where i.id_comprobante = c.id_comprobante) as descuento,
       (select count(*) from items_compra i where i.id_comprobante = c.id_comprobante) as items,
       (select count(*) from movimientos_stock m
         where m.referencia_id like 'comprobante:' || c.id_comprobante || ':item:%') as items_ingresados,
       coalesce((select max(a.fecha_registro) from auditoria a
                  where a.descripcion like '%(id ' || c.id_comprobante || ')%'), c.fecha_registro) as ultima_modificacion
  from comprobantes_compra c
  join proveedores pv on pv.id_proveedor = c.id_proveedor;

grant select on public.v_comprobantes_lista to authenticated;
