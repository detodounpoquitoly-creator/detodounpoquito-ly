-- Idempotente: actualiza solo imagen_url de filas Walker del catalogo Saphirus,
-- si la migracion 20261127 ya se corrio. No pisa fotos editadas a mano.
update public.saphirus_catalogo
set imagen_url = case id_producto
  when 875 then 'https://walkerargentina.com/distribuidores/uploads/productos/1763479434_Aromatizante%20Walker%2010g.png'
  when 761 then 'https://walkerargentina.com/distribuidores/uploads/productos/1763557777_Silicona%20Perfumada%20Aerosol%20400.png'
  when 735 then 'https://walkerargentina.com/distribuidores/uploads/productos/1763480230_MINI%20LATA%2040.png'
  when 664 then 'https://walkerargentina.com/distribuidores/uploads/productos/1763480065_LATA%20CAMION%20200.png'
end
where marca = 'Walker'
  and id_producto in (875, 761, 735, 664)
  and usuario_actualizacion = 'migracion';
