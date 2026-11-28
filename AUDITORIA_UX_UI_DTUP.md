# Auditoría Crítica UX/UI — DE TODO UN POQUITO WEB
**Estado:** MVP → Premium | **Fecha:** 23 oct 2026  
**Scope:** Webapp completa (cliente, vendedor, admin) | **Evaluador:** Full-Stack Design Lead

---

## RESUMEN EJECUTIVO

La webapp funciona correctamente pero **presenta 4 problemas críticos de experiencia y diseño** que generan:
- ❌ Sensación de "prototipo" / "IA template" en lugar de producto premium
- ❌ Inconsistencia visual y de comportamiento entre pantallas
- ❌ Confusión cognitiva en flujos complejos (mapeo de productos, costos)
- ❌ Falta de **feedback clara** en operaciones críticas (crear, guardar, eliminar)

**Riesgo comercial:** Los clientes y vendedores perciben falta de profesionalismo.

---

## HALLAZGOS CRÍTICOS

### 1. IDENTIDAD VISUAL VACÍA
**Severidad:** CRÍTICA  
**Pantallas afectadas:** Todas

#### Problemas:
- ✗ **Sin sistema de diseño coherente:** cada pantalla usa estilos ad-hoc
- ✗ **Tipografía genérica:** Usar solo colores/borders, sin jerarquía tipográfica clara
- ✗ **Paleta de colores inconsistente:**
  - Accent: se usa para CTAs, badges, highlights sin criterio
  - Colores semánticos (error/éxito) no diferenciados visualmente
  - Grises neutros sin carácter/intención
- ✗ **Border-radius inconsistente:** lg (default) vs 2xl vs sin radius
- ✗ **Espaciado irregular:** gap-3, gap-4, gap-2 mezclados sin patrón
- ✗ **Componentes copiados:** Mismo div rounded-lg border border-line repetido 20+ veces

#### Ejemplo (home):
```tsx
// ❌ PROBLEMAS
<div className="rounded-2xl bg-accent p-5">  // 2xl aquí
<div className="rounded-lg border border-line p-4">  // lg aquí
<div className="rounded-lg bg-red-500/5 p-4">  // Color literal directo
```

---

### 2. FRICTION EN FLUJOS CRÍTICOS
**Severidad:** ALTA  
**Pantallas:** Panel (mapeo, costos, productos)

#### Problemas:

**A. Mapeo de items (276 items sin coincidencia)**
- ✗ **Interfaz confusa:** Mostrar 276 items en lista plana = cognitive overload
- ✗ **Sin filtros visuales:** No se puede agrupar por proveedor, estado, urgencia
- ✗ **Acciones ocultas:** ¿Cómo se mapea un item? ¿Modal? ¿Inline edit? → Incierto
- ✗ **Sin progreso:** No hay barra de progreso (276/488 items mapped)
- ✗ **Sin validación anticipada:** El usuario no ve qué items son "fáciles" vs "difíciles"

**B. Panel costos (9 productos, cambios de precio)**
- ✓ Estructura OK (aumentos/disminuciones separados)
- ✗ **Sin contexto histórico:** Solo últimos 2 precios; no hay gráfico de tendencia
- ✗ **Sin alertas proactivas:** ¿Por qué el usuario debería revisar esto regularmente?
- ✗ **Sin acción clara:** ¿Qué hace el usuario CON esta información?

**C. Gestión general en panel**
- ✗ **Botones demasiado pequeños:** `text-sm` con padding minimal = difícil clickear
- ✗ **Sin confirmación visual:** Después de "Guardar" → ¿Qué pasó? (no hay toast/badge)
- ✗ **Estados no visibles:** "Guardando...", "Error", "Éxito" = solo en console

---

### 3. INCONSISTENCIA DE PATRONES UI
**Severidad:** ALTA  
**Todas las pantallas**

#### Problemas:

| Patrón | Problema | Impacto |
|--------|---------|--------|
| **Navegación** | Header diferente c/ pantalla; sin breadcrumbs en panel | Desorientación |
| **Botones** | Primarios: `bg-accent`, Secundarios: `border`, Terciarios: `text-muted` sin consistencia | Confusión de jerarquía |
| **Tablas** | Sin headers claros, rows sin spacing, no responsive a mobile | Ilegible en teléfono |
| **Formularios** | Labels en placeholder (no persistentes), sin validación inline | Errores post-submit |
| **Cards** | Algunos `p-4`, otros `p-6`, algunos `rounded-lg`, otros `rounded-2xl` | Sin identidad |
| **Empty states** | Solo "No hay datos" → Sin invitación a actuar | Confusión |

#### Ejemplo (panel/productos):
```tsx
// ❌ INCONSISTENCIA
<div className="rounded-lg border border-line bg-panel p-4">
<div className="rounded-lg border border-red-500/20 bg-red-500/5 p-4">  // Literales!
<div className="space-y-3">  // Aquí
<div className="grid gap-4">  // Aquí
```

---

### 4. FALTA DE FEEDBACK VISUAL
**Severidad:** ALTA  
**Todas las operaciones**

#### Problemas:
- ✗ **Sin toasts:** Después de crear/guardar/eliminar → silencio
- ✗ **Sin spinners:** Usuarios no saben si está procesando
- ✗ **Sin validación en tiempo real:** Campos rojos solo POST-submit
- ✗ **Sin confirmación de peligro:** Eliminar proveedor/producto → sin "¿Seguro?"
- ✗ **Botones disabled sin claridad:** `disabled:opacity-60` = muy sutil

---

### 5. ACCESIBILIDAD ROTA
**Severidad:** MEDIA  
**Todas las pantallas**

- ✗ **Contraste insuficiente:** `text-muted` sobre `bg-panel` < 4.5:1
- ✗ **Sin focus visible:** `outline-none` en inputs
- ✗ **Aria labels faltantes:** Botones de acción sin `aria-label`
- ✗ **Sin keyboard navigation:** No se puede tabular por opciones
- ✗ **Colores como única señal:** "Error en rojo" sin texto

---

### 6. RESPONSIVE QUEBRADO
**Severidad:** MEDIA  
**Principalmente panel**

- ✗ **Tablas no scroll en mobile:** Overflow oculto
- ✗ **Grid cards no stackean:** `grid-cols-3` fija en todas las resoluciones
- ✗ **Espaciado excesivo en mobile:** Padding y gaps no adaptan
- ✗ **Modal/overlay sin cierre visible:** Especialmente en teléfonos

---

## PANTALLAS ANALIZADAS

### ✓ HOME (OK con mejoras)
- Logo + navegación clara
- Banner de ofertas visual
- Tienda responsive
- **Mejoras:** Hierarchy tipográfica, spacing vertical

### ⚠ LOGIN (Básico, frío)
- Funciona pero sin carácter
- Mensaje de error genérico
- **Mejoras:** Marca visual, feedback de estado

### ⚠⚠ PANEL (Complejidad sin claridad)
- **Mapeo:** 276 items sin UX = caos
- **Costos:** Estructura OK, sin contexto
- **Pedidos/Ventas:** Sin visualización de datos
- **Productos:** CRUD básico, sin validación

### ⚠ PEDIDOS (Cliente)
- Estructura mínima
- **Mejoras:** Timeline, tracking visual

---

## RAÍCES DE LOS PROBLEMAS

1. **Sin sistema de diseño**: Tokens (colores, espaciado, tipografía) no documentados ni consistentes
2. **Componentes copiados/pegados**: Mismos div `rounded-lg border border-line` repetido
3. **Sin experiencia de usuario mapped**: Flujos (crear→validar→guardar→feedback) sin diseño
4. **Tailwind abusado**: Colores literales (`bg-red-500/5`), padding ad-hoc, sin escala
5. **Sin testing visual**: No se revisó responsive, accesibilidad, contraste

---

## PROPUESTA: DESIGN SYSTEM MÍNIMO

### A. TOKENS DE COLOR (Semantic)
```
--primary: #2563eb (azul confianza - CTAs, activo)
--success: #16a34a (verde - confirmación)
--warning: #ea580c (naranja - atención)
--error: #dc2626 (rojo - destrucción)
--neutral-50 → neutral-950 (escala de grises)
--accent: #2563eb (= primary para consistencia)
```

### B. TIPOGRAFÍA
```
Display: Geist Sans Bold 32px (titulos principales)
Heading: Geist Sans 24px/20px (secciones)
Body: Geist Sans Regular 16px/1.6 (párrafos)
Label: Geist Mono 12px (data, tokens)
```

### C. SPACING SCALE
```
xs: 4px
sm: 8px
md: 16px
lg: 24px
xl: 32px
2xl: 48px
```

### D. COMPONENTES CORE
```
Button (primary, secondary, danger, ghost)
Input + Select + Textarea (con label persistente)
Card (surface, interactive)
Badge (state, info)
Toast (success, error, info)
Modal (con close button visible)
Table (con header sticky, responsive)
```

### E. PATRONES
```
Navigation: Breadcrumbs en panel, Header en home
Forms: Label superior (no placeholder), validación inline, error rojo
Tables: Compact header, row hover, acciones en column final
Empty: Ícono + mensaje + CTA
Loading: Spinner + "Cargando..."
Feedback: Toast 3s auto-dismiss
```

---

## PLAN DE ACCIÓN (FASE 2)

### Sprint 1: Foundation (Semana 1)
- [ ] Crear `theme.config.ts` con tokens CSS
- [ ] Refactor Tailwind → usar tokens, eliminar literales
- [ ] Build 5 componentes core (Button, Input, Card, Badge, Toast)
- [ ] Aplicar a home + login

### Sprint 2: Panel Refactor (Semana 2)
- [ ] Redesign mapeo: filtros, progreso, inline actions
- [ ] Redesign costos: gráfico, alertas
- [ ] Aplicar sistema completo

### Sprint 3: Polish (Semana 3)
- [ ] Accesibilidad (contraste, focus, aria)
- [ ] Responsive (mobile-first)
- [ ] Testing visual en todos los temas

### Sprint 4: Validación (Semana 4)
- [ ] Segunda auditoría post-refactor
- [ ] Fixes finales
- [ ] Deploy

---

## CHECKLIST DE VALIDACIÓN POST-REFACTOR

- [ ] Toda text visible = contraste ≥ 4.5:1
- [ ] Botones/inputs con focus visible
- [ ] Modal/drawer con close button visible
- [ ] Todas las operaciones destructivas piden confirmación
- [ ] Toast después de crear/actualizar/eliminar
- [ ] Validación inline en formularios
- [ ] Responsive testeado en 375px, 768px, 1920px
- [ ] Tema oscuro/claro consistente
- [ ] Loading states visibles (spinner + texto)
- [ ] Empty states con CTA
- [ ] Breadcrumbs en panel
- [ ] Tabla con sticky header
- [ ] Zero console errors

---

## SIGUIENTE PASO

**Esperando confirmación para comenzar FASE 2 (Refactorización).**

¿Confirmas el plan? ¿Hay pantallas o flujos que prioricemos primero?
