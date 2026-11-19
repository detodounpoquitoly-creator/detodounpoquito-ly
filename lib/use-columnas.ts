"use client";

import { useEffect, useState } from "react";
import type { Tabla } from "@/lib/vistas-columnas";

// Columnas habilitadas por Ly en el armador. Si no hay configuración: Todo apagado.
export function useColumnas(tabla: Tabla) {
  const [columnas, setColumnas] = useState<string[]>([]);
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
