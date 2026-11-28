# 🎨 Design System & UX Refactoring

## Overview

DTup Web transitó de **MVP funcional** a **producto premium** mediante una auditoría completa y refactorización visual sistemática.

**Status:** ✅ Auditoría completa | ⏳ Refactorización en progreso

---

## 📚 Documentación

### 1. **AUDITORIA_UX_UI_DTUP.md** (Lea primero)
Hallazgos críticos y propuesta de solución:
- 4 problemas principales (identidad, fricción, feedback, accesibilidad)
- Design system propuesto (tokens, componentes, patrones)
- Checklist de validación

### 2. **PLAN_REFACTORIZACION_FASE2.md** (Roadmap)
Plan de acción detallado por sprint:
- Sprint 1: Foundation (tokens + componentes base)
- Sprint 2: Panel redesign (mapeo + costos)
- Sprint 3: Polish (accesibilidad + responsive)
- Sprint 4: Validación (auditoría + deploy)

---

## 🎯 Design System Core

### Tokens (Colors, Typography, Spacing)
```
/lib/design-system/
├── tokens.ts          # Valores centralizados
├── utilities.ts       # Helpers
└── constants.ts       # z-index, transitions
```

### Componentes
```
/components/ds/
├── Button.tsx         # primary, secondary, danger, ghost
├── Input.tsx          # con label persistente
├── Card.tsx           # surface, interactive
├── Badge.tsx          # estados
├── Toast.tsx          # notifications
├── Modal.tsx          # confirmaciones
└── Table.tsx          # datos con sticky header
```

---

## 🚀 Cómo Usarlos

### Button
```tsx
import { Button } from '@/components/ds/Button';

<Button variant="primary">Guardar</Button>
<Button variant="secondary">Cancelar</Button>
<Button variant="danger">Eliminar</Button>
<Button variant="ghost">Ver más</Button>
```

### Input
```tsx
import { Input } from '@/components/ds/Input';

<Input
  label="Correo"
  type="email"
  placeholder="tu@correo.com"
  error={errors?.email}
/>
```

### Toast
```tsx
import { Toast } from '@/components/ds/Toast';

Toast.success('Guardado correctamente');
Toast.error('Error al guardar');
Toast.info('Por favor, revisa esto');
```

---

## 📋 Checklist Post-Refactor

- [ ] Colores: 100% usando tokens (sin literales #hex)
- [ ] Spacing: 100% escala MD/LG/SM (sin arbitrary padding)
- [ ] Tipografía: Jerarquía clara (display, heading, body, label)
- [ ] Botones: primary/secondary/danger diferenciados
- [ ] Inputs: Labels persistentes, validación inline
- [ ] Toasts: Después de crear/guardar/eliminar
- [ ] Modals: Close button visible, confirmación de peligro
- [ ] Focus: Rings visibles en inputs/buttons
- [ ] Accesibilidad: Contraste ≥ 4.5:1, aria labels
- [ ] Responsive: 375px, 768px, 1440px testeados
- [ ] Dark mode: Colores adaptados y contrastantes
- [ ] Empty states: Ícono + CTA
- [ ] Loading: Spinners visibles (no solo disabled)
- [ ] Error handling: Mensajes claros + color
- [ ] Tables: Header sticky, mobile scroll
- [ ] Breadcrumbs: Completamente navegables

---

## 🎨 Referencia Visual

Ver **Design System Reference** artifact (componentes interactivos, patrones, ejemplos)

---

## 📱 Responsive Breakpoints

```
Mobile: 375px  (stacked, touch-friendly)
Tablet: 768px  (2-column, readable)
Desktop: 1440px (full layout, spacious)

No horizontal scroll anywhere!
```

---

## 🔍 Accessibility Standard

**WCAG 2.1 Level AA**
- Contraste: ≥ 4.5:1 (normal text)
- Keyboard: Tab, Enter, Esc funcionales
- Focus: Outline 2px, visible
- Aria: Labels en buttons/icons
- Semantic HTML: nav, section, article

---

## 📊 Cambios por Pantalla

### Home
- ✅ Tipografía jerarquizada
- ✅ Cards con shadows
- ✅ CTAs destacadas

### Login
- ✅ Input labels persistentes
- ✅ Validación inline
- ✅ Toast de feedback

### Panel
- ✅ Breadcrumbs sticky
- ✅ Sidebar consistente
- ✅ Header con stats

### Panel Mapeo
- ✅ Progress bar visual
- ✅ Filtros funcionales
- ✅ Items agrupados
- ✅ Inline/modal mapeo

### Panel Costos
- ✅ Chart de tendencia
- ✅ Stats summary
- ✅ Alertas con acciones

---

## 🛠️ Development

### Agregar componente nuevo

1. Crear en `/components/ds/MyComponent.tsx`
2. Usar tokens de `/lib/design-system/tokens.ts`
3. Export desde `/components/ds/index.ts`
4. Testar: a11y, responsive, dark mode
5. Documentar en este README

### Cambiar tokens

1. Editar `/lib/design-system/tokens.ts`
2. Testar en storybook (si existe)
3. Revisar todos los componentes
4. Commit con "refactor: actualizar tokens"

---

## 🚨 GUARDRAILS

❌ **NO hacer:**
- Agregar colores literales en componentes
- Usar padding/margin sin escala
- Crear componentes sin focus rings
- Cambiar funcionalidad (solo visual)

✅ **SÍ hacer:**
- Usar TOKENS.colors.primary en lugar de #2563eb
- Usar TOKENS.spacing.md (16px) en lugar de p-4
- Siempre incluir aria-label en buttons sin text
- Testar accesibilidad (axe, lighthouse)

---

## 📞 Soporte

Preguntas sobre:
- **Tokens:** Ver `tokens.ts`
- **Componentes:** Leer JSDoc en el archivo
- **Patrones:** Ver Design System Reference artifact
- **Audit:** Leer AUDITORIA_UX_UI_DTUP.md

---

**Última actualización:** 23 oct 2026  
**Auditoría:** Completa ✅ | **Refactorización:** En progreso ⏳
