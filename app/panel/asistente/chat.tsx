"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizarFrase } from "@/lib/asistente";
import { aplicarCostoBase } from "@/lib/costo-cliente";

type Msg = {
  rol: "user" | "model";
  texto: string;
  enlace?: { href: string; label: string };
  opciones?: { label: string; cmd: string }[];
  propuesta?: { id_producto: number; nombre: string; cantidad: number };
};

const money = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });

export default function VoiceAssistant() {
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [txt, setTxt] = useState("");
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState("");
  const [imagen, setImagen] = useState<{ tipo: string; datos: string; nombre: string } | null>(null);

  // Imagen para que el asistente la lea: JPG/PNG/WebP de hasta 3 MB (se envía en base64).
  function elegirImagen(f: File | null | undefined) {
    if (!f) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setError("La imagen tiene que ser JPG, PNG o WebP.");
    if (f.size > 3 * 1024 * 1024) return setError("La imagen pesa más de 3 MB.");
    const lector = new FileReader();
    lector.onload = () => { setError(""); setImagen({ tipo: f.type, datos: String(lector.result).split(",")[1] ?? "", nombre: f.name }); };
    lector.readAsDataURL(f);
  }

  type VozReco = {
    lang: string; continuous: boolean; interimResults: boolean;
    onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
    onend: (() => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    start: () => void; stop: () => void;
  };
  const recognitionRef = useRef<VozReco | null>(null);

  useEffect(() => {
    const ventana = window as unknown as { SpeechRecognition?: new () => VozReco; webkitSpeechRecognition?: new () => VozReco };
    const SpeechRecognition = ventana.SpeechRecognition || ventana.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.lang = "es-AR";
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;

      recognitionRef.current.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        setTxt(transcript);
        procesarComando(transcript);
      };

      recognitionRef.current.onend = () => setEscuchando(false);
      recognitionRef.current.onerror = (event) => {
        console.error("Speech recognition error", event.error);
        setError(`Error de voz: ${event.error}`);
        setEscuchando(false);
      };
    }
  }, []);

  // Frase corta sin verbo que coincide con algún producto activo (si no, sigue al chat de IA).
  async function esProductoSolo(comando: string): Promise<boolean> {
    const n = normalizarFrase(comando);
    if (!n || n.split(" ").length > 4 || comando.includes("?")) return false;
    const { data } = await supabaseBrowser().from("productos").select("id_producto").ilike("nombre", `%${n}%`).limit(1);
    return !!data && data.length > 0;
  }

  async function procesarComando(comando: string) {
    // Con imagen adjunta no se usan los comandos por frase: la lee la IA.
    const texto = imagen ? "" : comando.toLowerCase();
    const nuevos: Msg[] = [...msgs, { rol: "user", texto: imagen ? `${comando} 🖼️ ${imagen.nombre}` : comando }];
    setMsgs(nuevos);
    setCargando(true);
    setError("");

    try {
      let accionRealizada = "";
      let resultadoTexto = "";
      let enlace: Msg["enlace"];

      // 1. "Vendí [cantidad] [producto]"
      const ventaMatch = texto.match(/vendí\s+(\d+([.,]\d+)?)\s+(.+)/);
      if (ventaMatch) {
        const cantidad = Number(ventaMatch[1].replace(",", "."));
        const productoNombre = ventaMatch[3].trim();

        const { data: prods, error: pErr } = await supabaseBrowser()
          .from("productos")
          .select("id_producto, nombre")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(1)
          .single();

        if (pErr || !prods) throw new Error(`No encontré el producto "${productoNombre}"`);

        const { data: cliente } = await supabaseBrowser().from("clientes").select("id_cliente").limit(1).single();

        const items = [{ id_producto: prods.id_producto, cantidad }];
        const { data: ventaId, error: vErr } = await supabaseBrowser().rpc("crear_venta", {
          p_id_cliente: cliente?.id_cliente || null,
          p_items: items,
          p_pagos: []
        });

        if (vErr) throw vErr;
        accionRealizada = "REGISTRAR_VENTA";
        resultadoTexto = `✅ Registrada venta de ${cantidad} ${prods.nombre}.`;
      }
      // 2. "Ingresaron [cantidad] [producto]"
      else if (texto.match(/ingresaron\s+(\d+([.,]\d+)?)\s+(.+)/)) {
        const match = texto.match(/ingresaron\s+(\d+([.,]\d+)?)\s+(.+)/);
        const cantidad = Number(match![1].replace(",", "."));
        const productoNombre = match![3].trim();

        const { data: prod, error: pErr } = await supabaseBrowser()
          .from("productos")
          .select("id_producto, nombre")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(1)
          .single();

        if (pErr || !prod) throw new Error(`No encontré el producto "${productoNombre}"`);

        const { data: nuevoStock, error: iErr } = await supabaseBrowser().rpc("ingresar_mercaderia", {
          p_id_producto: prod.id_producto,
          p_cantidad: cantidad,
          p_nota: "Ingreso por comando de voz"
        });

        if (iErr) throw iErr;
        accionRealizada = "INGRESAR_STOCK";
        resultadoTexto = `✅ Ingresadas ${cantidad} unidades de ${prod.nombre}. Stock actual: ${nuevoStock}.`;
      }
      // 3. "Actualizar costo de [producto] a [precio]"
      else if (texto.match(/actualizar costo de\s+(.+)\s+a\s+(\d+([.,]\d+)?)/)) {
        const match = texto.match(/actualizar costo de\s+(.+)\s+a\s+(\d+([.,]\d+)?)/);
        const productoNombre = match![1].trim();
        const precio = Number(match![2].replace(",", "."));

        const { data: prod, error: pErr } = await supabaseBrowser()
          .from("productos")
          .select("id_producto, nombre, descuento_pct, iva_pct, tiene_iva, percepcion_pct, retencion_pct")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(1)
          .single();

        if (pErr || !prod) throw new Error(`No encontré el producto "${productoNombre}"`);

        // El costo que se escribe es el COSTO BASE (limpio); el Total Y, los precios y los hijos los calcula el servidor. Pide confirmación.
        if (!window.confirm(`¿Aplicar el costo base $${precio} a "${prod.nombre}"? Se recalculan el Total, los precios y los productos que dependen de este.`)) throw new Error("Cancelado: no se cambió ningún costo.");
        const r = await aplicarCostoBase(prod.id_producto, Number(precio), prod);
        if (!r.ok) throw new Error(r.error);
        accionRealizada = "ACTUALIZAR_COSTO";
        resultadoTexto = `✅ Costo base de ${prod.nombre} actualizado a $${precio} (Total $${r.total ?? "—"}).`;
      }
      // 4. "Buscar [producto]": nombre, stock y precio, con link a Productos
      else if (!imagen && /^buscar\s+(.+)/.test(normalizarFrase(comando))) {
        const productoNombre = normalizarFrase(comando).replace(/^buscar\s+/, "");

        const { data: prods, error: pErr } = await supabaseBrowser()
          .from("panel_productos")
          .select("nombre, stock_actual, precio_publico, precio_oferta")
          .eq("estado", "ACTIVO")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(5);

        if (pErr || !prods || prods.length === 0) throw new Error(`No encontré resultados para "${productoNombre}"`);

        accionRealizada = "BUSCAR_PRODUCTO";
        const lista = prods.map((p) => {
          const precio = Number(p.precio_oferta ?? p.precio_publico ?? 0);
          return `• ${p.nombre} — stock ${p.stock_actual}${precio ? ` — ${money(precio)}` : ""}`;
        }).join("\n");
        resultadoTexto = `🔍 Resultados para "${productoNombre}":\n${lista}`;
        enlace = { href: "/panel/productos", label: "Ver en Productos" };
      }
      // 5. "Stock [producto]": abre Stock rápido
      else if (!imagen && /^stock\s+(.+)/.test(normalizarFrase(comando))) {
        router.push("/panel/stock-rapido");
        setMsgs([...nuevos, { rol: "model", texto: "Abriendo Stock rápido.", enlace: { href: "/panel/stock-rapido", label: "Ir a Stock rápido" } }]);
        setCargando(false);
        return;
      }
      // 6. "Crear venta" / "Nueva venta": abre la pantalla de ventas
      else if (!imagen && /^(crear|nueva|nuevo)\s+venta$/.test(normalizarFrase(comando))) {
        router.push("/panel/ventas?tab=nueva");
        setMsgs([...nuevos, { rol: "model", texto: "Abriendo Nueva venta.", enlace: { href: "/panel/ventas?tab=nueva", label: "Ir a Nueva venta" } }]);
        setCargando(false);
        return;
      }
      // 6b. "Cargar a venta [producto]": abre Nueva venta con el producto cargado (cantidad 1)
      else if (!imagen && /^cargar a venta\s+(.+)/.test(normalizarFrase(comando))) {
        const nombre = normalizarFrase(comando).replace(/^cargar a venta\s+/, "");
        const { data: prod } = await supabaseBrowser().from("productos").select("id_producto, nombre").eq("estado", "ACTIVO").ilike("nombre", `%${nombre}%`).limit(1).maybeSingle();
        if (!prod) throw new Error(`No encontré el producto "${nombre}"`);
        const href = `/panel/ventas?tab=nueva&agregar=${prod.id_producto}`;
        router.push(href);
        setMsgs([...nuevos, { rol: "model", texto: `Cargando ${prod.nombre} a una venta nueva.`, enlace: { href, label: "Ir a Nueva venta" } }]);
        setCargando(false);
        return;
      }
      // 7. Un producto solo (sin verbo): ofrece Buscar, Stock o Venta
      else if (!imagen && await esProductoSolo(comando)) {
        const nombre = normalizarFrase(comando);
        setMsgs([...nuevos, {
          rol: "model",
          texto: `¿Qué querés hacer con "${nombre}"?`,
          opciones: [
            { label: "Buscar", cmd: `buscar ${nombre}` },
            { label: "Stock", cmd: `stock ${nombre}` },
            { label: "Venta", cmd: "crear venta" },
          ],
        }]);
        setCargando(false);
        return;
      }
      else {
        // Fallback al chat de IA existente si no es un comando operativo
        const r = await fetch("/api/asistente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mensajes: nuevos, imagen: imagen ? { tipo: imagen.tipo, datos: imagen.datos } : undefined })
        });
        setImagen(null);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Error en el asistente.");
        setMsgs([...nuevos, { rol: "model", texto: j.texto, propuesta: j.propuesta ?? undefined }]);
        setCargando(false);
        return;
      }

      // REGISTRO DE AUDITORÍA: Guardar el comando ejecutado exitosamente
      await supabaseBrowser().from("auditoria").insert({
        modulo: "ASISTENTE_VOZ",
        accion: accionRealizada,
        descripcion: `Comando de voz ejecutado: "${comando}"`,
        usuario_responsable: "Sistema de Voz (Admin)",
        datos_nuevos: { comando: comando, resultado: resultadoTexto }
      });

      setMsgs([...nuevos, { rol: "model", texto: resultadoTexto, enlace }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setMsgs([...nuevos, { rol: "model", texto: `❌ Error: ${e instanceof Error ? e.message : String(e)}` }]);
    } finally {
      setCargando(false);
    }
  }

  // Confirma una venta propuesta por el asistente: recién acá se registra.
  async function confirmarVenta(i: number) {
    const pr = msgs[i]?.propuesta;
    if (!pr || cargando) return;
    setCargando(true);
    const { error: vErr } = await supabaseBrowser().rpc("crear_venta", { p_id_cliente: null, p_items: [{ id_producto: pr.id_producto, cantidad: pr.cantidad }], p_pagos: [] });
    const texto = vErr ? `❌ No se pudo registrar: ${vErr.message}` : `✅ Registrada venta de ${pr.cantidad} ${pr.nombre}.`;
    setMsgs((m) => [...m.map((x, k) => (k === i ? { ...x, propuesta: undefined } : x)), { rol: "model", texto }]);
    setCargando(false);
  }

  function toggleEscuchar() {
    if (!recognitionRef.current) return setError("Tu navegador no soporta reconocimiento de voz.");
    if (escuchando) {
      recognitionRef.current.stop();
    } else {
      setEscuchando(true);
      setError("");
      recognitionRef.current.start();
    }
  }

  async function enviarManual() {
    if ((!txt.trim() && !imagen) || cargando) return;
    procesarComando(txt.trim() || "Mirá esta imagen y decime qué ves o qué tengo que hacer.");
    setTxt("");
  }

  return (
    <div className="space-y-3 rounded-lg border border-line p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Asistente de Voz y Operaciones</h2>
        <button
          onClick={toggleEscuchar}
          className={`rounded-full p-2 transition-colors ${escuchando ? "bg-red-500 text-white animate-pulse" : "bg-accent text-accent-fg"}`}
          title="Hablar"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
        </button>
      </div>

      {msgs.length > 0 && (
        <ul className="space-y-2 text-sm max-h-60 overflow-y-auto">
          {msgs.map((m, i) => (
            <li key={i} className={m.rol === "user" ? "text-muted" : ""}>
              <b>{m.rol === "user" ? "Vos: " : "Asistente: "}</b>
              <span className="whitespace-pre-wrap">{m.texto}</span>
              {m.enlace && <> <Link href={m.enlace.href} className="text-accent underline">{m.enlace.label}</Link></>}
              {m.propuesta && (
                <span className="mt-1 flex gap-2">
                  <button type="button" disabled={cargando} onClick={() => confirmarVenta(i)} className="rounded-md bg-accent px-3 py-1 text-xs font-semibold text-accent-fg disabled:opacity-50">Confirmar venta</button>
                  <button type="button" onClick={() => setMsgs((ms) => ms.map((x, k) => (k === i ? { ...x, propuesta: undefined } : x)))} className="rounded-md border border-line px-3 py-1 text-xs">Cancelar</button>
                </span>
              )}
              {m.opciones && (
                <span className="mt-1 flex gap-2">
                  {m.opciones.map((o) => (
                    <button key={o.label} type="button" disabled={cargando} onClick={() => procesarComando(o.cmd)}
                      className="rounded-md border border-line bg-panel px-3 py-1 text-xs hover:bg-hover disabled:opacity-50">{o.label}</button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
      {imagen && <p className="text-sm text-muted">🖼️ {imagen.nombre} <button type="button" onClick={() => setImagen(null)} className="underline">quitar</button></p>}

      <div className="flex gap-2">
        <input
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && enviarManual()}
          onPaste={(e) => { const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); elegirImagen(f); } }}
          placeholder="Ej: 'Vendí 2 alimento perro' o 'Ingresaron 10 juguetes'"
          className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <label className="cursor-pointer whitespace-nowrap rounded-lg border border-line px-3 py-2 text-sm hover:bg-hover" title="Adjuntar imagen">
          🖼️
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { elegirImagen(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button
          onClick={enviarManual}
          disabled={cargando || (!txt.trim() && !imagen)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
        >
          {cargando ? "…" : "Enviar"}
        </button>
      </div>
      <div className="text-[10px] text-muted italic">
        Comandos: &quot;Vendí [cant] [prod]&quot;, &quot;Ingresaron [cant] [prod]&quot;, &quot;Actualizar costo de [prod] a [precio]&quot;, &quot;Buscar [prod]&quot;, &quot;Stock [prod]&quot;, &quot;Crear venta&quot;, &quot;Cargar a venta [prod]&quot;
      </div>
    </div>
  );
}
