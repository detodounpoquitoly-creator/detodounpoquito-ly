"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

const sb = supabaseBrowser();
type Prov = { id_proveedor: number; razon_social: string; cuit: string; cuentas_proveedor: { saldo_deuda: number }[] | null };
type Fila = { fecha: string; concepto: string; debe: number; haber: number; saldo: number; id: string };
const input = "w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-2 text-sm hover:bg-hover";
const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
const MEDIOS = ["Transferencia", "Efectivo", "Cheque", "Mercado Pago", "Otro"];

export default function ProveedoresPage() {
  const [provs, setProvs] = useState<Prov[]>([]);
  const [sel, setSel] = useState<Prov | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [tipo, setTipo] = useState("PAGO");
  const [importe, setImporte] = useState("");
  const [medio, setMedio] = useState("Transferencia");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [ref, setRef] = useState("");
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState("");

  const saldo = (p: Prov) => Number(p.cuentas_proveedor?.[0]?.saldo_deuda ?? 0);

  async function cargar() {
    const r = await sb.from("proveedores").select("id_proveedor,razon_social,cuit,cuentas_proveedor(saldo_deuda)").eq("estado", "ACTIVO").order("razon_social");
    if (r.error) return setMsg(r.error.message);
    const l = (r.data ?? []) as unknown as Prov[]; setProvs(l);
    if (sel) setSel(l.find((p) => p.id_proveedor === sel.id_proveedor) ?? null);
  }
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, []);

  async function abrir(p: Prov) {
    setSel(p); setMsg("");
    const [c, m] = await Promise.all([
      sb.from("comprobantes_compra").select("id_comprobante,tipo_comprobante,numero_comprobante,fecha_comprobante,total_comprobante").eq("id_proveedor", p.id_proveedor),
      sb.from("movimientos_cuenta_proveedor").select("id_movimiento_cc,tipo,concepto,importe,fecha_operacion").eq("id_proveedor", p.id_proveedor),
    ]);
    const raw = [
      ...(c.data ?? []).map((x: any) => ({ id: "c" + x.id_comprobante, fecha: x.fecha_comprobante, concepto: `${x.tipo_comprobante} ${x.numero_comprobante}`, debe: Number(x.total_comprobante), haber: 0 })),
      ...(m.data ?? []).map((x: any) => ({ id: "m" + x.id_movimiento_cc, fecha: x.fecha_operacion, concepto: x.concepto, debe: x.tipo === "DEBITO" ? Number(x.importe) : 0, haber: x.tipo === "CREDITO" ? Number(x.importe) : 0 })),
    ].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    let acum = 0;
    const conSaldo = raw.map((r) => { acum += r.debe - r.haber; return { ...r, saldo: acum }; });
    setFilas(conSaldo.reverse());
  }

  async function registrar() {
    if (!sel) return;
    const { error } = await sb.rpc("registrar_movimiento_proveedor", {
      p_id_proveedor: sel.id_proveedor, p_tipo: tipo, p_importe: Number(importe), p_medio: tipo === "PAGO" ? medio : null,
      p_fecha: fecha, p_referencia: ref || null, p_obs: obs || null,
    });
    if (error) return setMsg(error.message);
    setImporte(""); setRef(""); setObs(""); setMsg("Registrado.");
    await cargar(); const p = provs.find((x) => x.id_proveedor === sel.id_proveedor); if (p) abrir(p);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Proveedores · cuenta corriente</h1>
      <div className="overflow-x-auto rounded-md border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr><th className="p-2">Proveedor</th><th className="p-2">CUIT</th><th className="p-2 text-right">Deuda</th><th className="p-2"></th></tr></thead>
          <tbody>
            {provs.map((p) => (
              <tr key={p.id_proveedor} className={"border-t border-line " + (sel?.id_proveedor === p.id_proveedor ? "bg-hover" : "")}>
                <td className="p-2">{p.razon_social}</td><td className="p-2">{p.cuit}</td>
                <td className={"p-2 text-right " + (saldo(p) > 0 ? "text-accent font-semibold" : "")}>{money(saldo(p))}</td>
                <td className="p-2"><button className={btn} onClick={() => abrir(p)}>Ver cuenta</button></td>
              </tr>
            ))}
            {!provs.length && <tr><td className="p-3 text-muted" colSpan={4}>Sin proveedores. Se crean desde Compras.</td></tr>}
          </tbody>
        </table>
      </div>

      {sel && (
        <div className="space-y-3 rounded-md border border-line bg-panel p-3">
          <h2 className="font-semibold">{sel.razon_social} — deuda {money(saldo(sel))}</h2>
          <div className="grid gap-2 sm:grid-cols-6">
            <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="PAGO">Pago</option><option value="NOTA_CREDITO">Nota de crédito</option><option value="NOTA_DEBITO">Nota de débito</option>
            </select>
            <input type="number" step="any" className={input} placeholder="Importe" value={importe} onChange={(e) => setImporte(e.target.value)} />
            {tipo === "PAGO" ? (
              <select className={input} value={medio} onChange={(e) => setMedio(e.target.value)}>{MEDIOS.map((m) => <option key={m}>{m}</option>)}</select>
            ) : <input className={input} placeholder="Concepto" value={obs} onChange={(e) => setObs(e.target.value)} />}
            <input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            <input className={input} placeholder="Referencia (opcional)" value={ref} onChange={(e) => setRef(e.target.value)} />
            <button className={btn + " bg-accent text-accent-fg"} onClick={registrar}>Registrar</button>
          </div>
          {msg && <p className="text-sm text-muted">{msg}</p>}
          <table className="w-full text-sm">
            <thead className="text-left text-muted"><tr><th className="p-2">Fecha</th><th className="p-2">Concepto</th><th className="p-2 text-right">Debe</th><th className="p-2 text-right">Haber</th><th className="p-2 text-right">Saldo</th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-t border-line">
                  <td className="p-2">{new Date(f.fecha + "T12:00").toLocaleDateString("es-AR")}</td><td className="p-2">{f.concepto}</td>
                  <td className="p-2 text-right">{f.debe ? money(f.debe) : ""}</td>
                  <td className="p-2 text-right">{f.haber ? money(f.haber) : ""}</td>
                  <td className={"p-2 text-right font-semibold " + (f.saldo > 0 ? "text-accent" : "text-muted")}>{money(f.saldo)}</td>
                </tr>
              ))}
              {!filas.length && <tr><td className="p-3 text-muted" colSpan={5}>Sin movimientos.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
