// De dónde se entró a Cargar comprobantes: define el botón «volver». Solo dos valores fijos
// (nunca una dirección que venga en el enlace, para que nadie pueda mandar a otro sitio).
export const PANEL_URL = "https://dtup-panel.detodounpoquito-ly.workers.dev/";
export type Origen = "panel" | "tablero";
export const origenDe = (v: unknown): Origen => (v === "panel" ? "panel" : "tablero");
export const rutaCarga = (o: Origen) => (o === "panel" ? "/cargadedocumentos?desde=panel" : "/cargadedocumentos");
