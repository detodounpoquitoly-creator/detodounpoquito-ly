# Architectural Implementation Plan: Pet Shop & Garden Supplies

As a Senior Software Architect, I have defined the technical structure to implement the requested commercial adjustments. The focus is on operational flexibility (overselling) and immediate administrative visibility (login alerts) while preserving the stability of the existing codebase.

## 1. Stock Control and Overselling (Urgent)
**Objective:** Allow sales to proceed even when stock is 0 or insufficient, while ensuring the system records negative stock for replenishment alerts.

### Implementation Strategy:
- **Surgical Modification:** Modify the PostgreSQL functions `public.crear_pedido` (Web) and `public.crear_venta` (Counter). The current logic already deducts stock; I will ensure no exceptions are thrown when `stock_actual` becomes negative.
- **Future-Proofing:** Implement a configuration toggle in the `public.configuracion` table (`allow_overselling`). 
    - If `true`: The sale proceeds regardless of stock.
    - If `false`: The system will throw a 'Stock insuficiente' exception.
- **Data Integrity:** Orders will continue to deduct stock and save relationships in `items_venta` and `movimientos_stock`, maintaining a perfect audit trail of negative balances.

## 2. Low Stock Alerts at Login
**Objective:** Replace email alerts with a prominent on-screen alert panel for administrators.

### Implementation Strategy:
- **Backend:** Create a new RPC function `get_low_stock_products` that returns products where `stock_actual <= stock_minimo` and `estado = 'ACTIVO'`.
- **Frontend Component:** Develop `components/panel/LowStockAlert.tsx`.
    - **Behavior:** This component will fetch the low-stock list upon loading the admin panel.
    - **UI:** A high-visibility alert banner using the system's `accent` color, listing products that need urgent restocking.
- **Integration:** Inject the component into the Administration home screen/layout to ensure it is the first thing the admin sees.

## 3. Panel Search Speed Optimization
**Objective:** Accelerate search for products and customers in the admin panel.

### Implementation Strategy:
- **Indexing:** Add B-tree indexes to `productos(nombre)`, `productos(codigo_interno)`, and `clientes(nombre)`.
- **Full-Text Search (FTS):** Implement Postgres `tsvector` for the `productos` table to replace slow `ILIKE` queries with efficient text searches.
- **Frontend Optimization:** Implement debouncing (300ms) in the search inputs to reduce redundant API calls.

## 4. New Functionalities (Phase 2)
- **Automatic Purchase Proposals:** Logic to identify products below minimum stock and automatically create entries in the `propuestas_compra` table.
- **Loyalty Points System:** 
    - Add `puntos_acumulados` to the `clientes` table.
    - Implement a trigger on `ventas` to award points based on purchase totals.

---

## Security & Preservation Summary
- **Preservation Principle:** All existing, verified logic for payment and order creation will remain intact.
- **Surgical Approach:** Changes are confined to specific validation conditionals in SQL functions and the addition of an independent UI component for alerts.
