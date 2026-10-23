// Node ESM exige extensión: 'next/server' (como lo resuelve el bundler de Next) -> 'next/server.js'.
import { registerHooks } from "node:module";
registerHooks({
  resolve(spec, ctx, next) { return next(spec === "next/server" ? "next/server.js" : spec, ctx); },
});
