// Resolución de módulos como la hace Next, para correr las pruebas con Node directo:
// - 'next/server' -> 'next/server.js' (Node ESM exige la extensión).
// - '@/ruta' -> archivo del repo (alias de tsconfig), probando .ts y .tsx.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "next/server") return next("next/server.js", ctx);
    if (spec.startsWith("@/")) {
      const base = REPO + spec.slice(2);
      const archivo = [".ts", ".tsx", ""].map((ext) => base + ext).find(existsSync);
      if (archivo) return next(pathToFileURL(archivo).href, ctx);
    }
    return next(spec, ctx);
  },
});
