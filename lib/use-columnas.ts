"use client";

import { useEffect, useState } from "react";
import type { ColumnaConfig, Tabla } from "@/lib/vistas-columnas";

// Configuración de columnas guardada por Ly en el armador. Si no hay: todo apagado.
export function useColumnas(tabla: Tabla) {
  const [columnas, setColumnas] = useState<ColumnaConfig[]>([]);
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    let vivo = true;
    setCargando(true);
    fetch(`/api/admin/vistas-columnas?tabla=${tabla}`)
      .then((r) => r.json())
      .then((j) => { if (vivo) { setColumnas(j.columnas ?? []); setCargando(false); } })
      .catch(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [tabla]);
  return { columnas, cargando };
}
