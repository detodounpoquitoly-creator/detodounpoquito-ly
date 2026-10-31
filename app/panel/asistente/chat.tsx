"use client";
import { useState, useEffect, useRef } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Msg = { rol: "user" | "model"; texto: string };

export default function VoiceAssistant() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [txt, setTxt] = useState("");
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState("");

  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.lang = "es-AR";
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;

      recognitionRef.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setTxt(transcript);
        procesarComando(transcript);
      };

      recognitionRef.current.onend = () => setEscuchando(false);
      recognitionRef.current.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        setError(`Error de voz: ${event.error}`);
        setEscuchando(false);
      };
    }
  }, []);

  async function procesarComando(comando: string) {
    const texto = comando.toLowerCase();
    const nuevos: Msg[] = [...msgs, { rol: "user", texto: comando }];
    setMsgs(nuevos);
    setCargando(true);
    setError("");

    try {
      // 1. "Vendí [cantidad] [producto]"
      const ventaMatch = texto.match(/vendí\s+(\d+([.,]\d+)?)\s+(.+)/);
      if (ventaMatch) {
        const cantidad = Number(ventaMatch[1].replace(",", "."));
        const productoNombre = ventaMatch[3].trim();

        // Buscar producto por nombre
        const { data: prods, error: pErr } = await supabaseBrowser()
          .from("productos")
          .select("id_producto, nombre")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(1)
          .single();

        if (pErr || !prods) throw new Error(`No encontré el producto "${productoNombre}"`);

        // Para simplificar la venta por voz, usamos un cliente genérico o el primero encontrado
        // En un sistema real, preguntaríamos "¿A qué cliente?". Aquí simulamos una venta rápida.
        const { data: cliente } = await supabaseBrowser().from("clientes").select("id_cliente").limit(1).single();

        const items = [{ id_producto: prods.id_producto, cantidad }];
        const { data: ventaId, error: vErr } = await supabaseBrowser().rpc("crear_venta", {
          p_id_cliente: cliente?.id_cliente || null,
          p_items: items,
          p_pagos: [] // Venta pendiente de pago o pago en efectivo simplificado
        });

        if (vErr) throw vErr;
        setMsgs([...nuevos, { rol: "model", texto: `✅ Registrada venta de ${cantidad} ${prods.nombre}.` }]);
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
        setMsgs([...nuevos, { rol: "model", texto: `✅ Ingresadas ${cantidad} unidades de ${prod.nombre}. Stock actual: ${nuevoStock}.` }]);
      }
      // 3. "Actualizar costo de [producto] a [precio]"
      else if (texto.match(/actualizar costo de\s+(.+)\s+a\s+(\d+([.,]\d+)?)/)) {
        const match = texto.match(/actualizar costo de\s+(.+)\s+a\s+(\d+([.,]\d+)?)/);
        const productoNombre = match![1].trim();
        const precio = Number(match![2].replace(",", "."));

        const { data: prod, error: pErr } = await supabaseBrowser()
          .from("productos")
          .select("id_producto, nombre")
          .ilike("nombre", `%${productoNombre}%`)
          .limit(1)
          .single();

        if (pErr || !prod) throw new Error(`No encontré el producto "${productoNombre}"`);

        // Nota: guardar_precio_venta actualiza precio_publico y precio_reventa.
        // Para costo unitario, el sistema usa historial_costos y la tabla precios.
        // Usamos rpc si existe o actualizamos tabla precios directamente vía Supabase si hay permisos.
        const { error: uErr } = await supabaseBrowser()
          .from("precios")
          .update({ costo_unitario: precio, fecha_actualizacion: new Date().toISOString() })
          .eq("id_producto", prod.id_producto);

        if (uErr) throw uErr;
        setMsgs([...nuevos, { rol: "model", texto: `✅ Costo de ${prod.nombre} actualizado a $${precio}.` }]);
      }
      else {
        // Fallback al chat de IA existente si no es un comando operativo
        const r = await fetch("/api/asistente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mensajes: nuevos })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? "Error en el asistente.");
        setMsgs([...nuevos, { rol: "model", texto: j.texto }]);
      }
    } catch (e: any) {
      setError(e.message);
      setMsgs([...nuevos, { rol: "model", texto: `❌ Error: ${e.message}` }]);
    } finally {
      setCargando(false);
    }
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
    if (!txt.trim() || cargando) return;
    procesarComando(txt);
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
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2">
        <input
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && enviarManual()}
          placeholder="Ej: 'Vendí 2 alimento perro' o 'Ingresaron 10 juguetes'"
          className="w-full rounded-md border border-line bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <button
          onClick={enviarManual}
          disabled={cargando || !txt.trim()}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
        >
          {cargando ? "…" : "Enviar"}
        </button>
      </div>
      <div className="text-[10px] text-muted italic">
        Comandos: "Vendí [cant] [prod]", "Ingresaron [cant] [prod]", "Actualizar costo de [prod] a [precio]"
      </div>
    </div>
  );
}
