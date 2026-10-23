// CUIT: en proveedores.cuit conviven "30546764040" y "30-70979341-8"; se compara siempre por los dígitos.
export const digitosCuit = (c: string | null | undefined) => (c ?? "").replace(/\D/g, "");

// Dígito verificador de AFIP (módulo 11).
export function cuitValido(c: string) {
  const d = digitosCuit(c);
  if (d.length !== 11) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * Number(d[i]), 0);
  const v = 11 - (suma % 11);
  return (v === 11 ? 0 : v === 10 ? 9 : v) === Number(d[10]);
}

export const formatearCuit = (c: string) => {
  const d = digitosCuit(c);
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d;
};
