# Technical Audit Report: Pet Shop & Garden Supplies Platform

## 1. WHAT I SEE AND IS WORKING (Complete Inventory)

### A. Product & Inventory Management
- **Comprehensive Catalog:** Full system for managing products with attributes: internal code, name, category (ALIMENTOS, ARTÍCULOS, QUÍMICOS), brand, and description.
- **Fractional Sales:** Built-in support for fractional products (e.g., food sold by kg/fraction), including definition of fraction type and base quantity.
- **Advanced Pricing Engine:**
    - Dual pricing: Public price and Resale price.
    - Dynamic margin calculation based on cost + taxes (IVA) + perceptions/retentions.
    - Automated price suggestions based on category margins.
    - Price history tracking (`historial_precios`).
- **Stock Control:**
    - Real-time stock tracking with minimum stock alerts.
    - "Real Count" (Conteo Real) functionality to synchronize physical stock with the system.
    - Detailed stock movement history (`movimientos_stock`).
- **Product Visibility:** Control over which products are visible on the web storefront.

### B. Procurement & Supplier Management
- **Supplier CRM:** Management of supplier data (CUIT, contact info, status).
- **Purchasing Workflow:**
    - Support for multiple document types (Factura, Remito, Nota de Crédito).
    - Automated cost updates upon approved purchase.
    - Support for "List" imports (price lists from suppliers) via `historial_costos_producto`.
- **Accounts Payable (Cuenta Corriente):**
    - Tracking of supplier debts and payments.
    - Detailed ledger of movements (Debit/Credit) per supplier.
    - Integration of purchases directly into the supplier's balance.
- **Mapping System:** Alias system to map supplier-specific product descriptions to internal products.

### C. Sales & Order Fulfillment
- **Point of Sale (POS):** "Nueva Venta" interface for manual sales with real-time product search, total calculation, and customer selection.
- **Web Ordering System:** 
    - API for creating web orders (`/api/ventas/crear`).
    - Order management panel for admins to track, update status (Pending $\rightarrow$ Paid $\rightarrow$ Delivered), and handle cancellations.
- **Payment Integration:** 
    - Mercado Pago integration: Webhook for payment confirmation and redirect logic.
    - Multi-payment method support (Cash, Transfer, MP, etc.).
- **Logistics:** Basic support for shipping costs and delivery tracking.

### D. Administration & Security
- **RBAC (Role-Based Access Control):** Defined roles (Admin, Vendedor, Cliente) with granular permissions (e.g., `productos.costos`, `productos.publicar`).
- **Audit Log:** Centralized `auditoria` table tracking critical system actions.
- **Infrastructure:** Hosted on Vercel with a Supabase backend (PostgreSQL + Auth).

---

## 2. URGENT AND CRITICAL MISSING ITEMS (Launch Blockers)

### A. Logic & Data Integrity Gaps
- **`api/ventas/crear` Inconsistency:** The route `app/api/ventas/crear/route.ts` inserts items as a JSON array directly into the `ventas` table (column `items`), but the database schema defines a separate `items_venta` table. This will cause reporting failures and breaks the relational integrity of the system.
- **Webhook State Mismatch:** The Mercado Pago webhook updates sale status to `"PAGADO"`, but the `ventas` table and POS logic use `"PAGADA"`. This discrepancy will prevent orders from moving to the "Paid" state in the admin panel.
- **Missing Order Validation:** The web creation API does not verify current stock levels before confirming the order, allowing potential over-selling of products.

### B. Critical Functional Gaps
- **Customer Onboarding:** While there is a `clientes` table, there is no front-end flow for new customers to register their profile/address during the checkout process.
- **Ticket/Invoice Generation:** The system has links to `/ticket/[id]`, but the actual implementation of the ticket rendering (PDF or HTML) was not found in the primary source scan.
- **Error Handling in Critical Paths:** The `/api/mp/webhook` lacks robust error handling/retries for database failures, which could lead to "Ghost Payments" (Money received but order remains Pending).

---

## 3. RECOMMENDATIONS AND FUTURE IMPROVEMENTS

### A. Short-Term Optimizations (Post-Launch Phase 1)
- **Unified Order Logic:** Refactor `api/ventas/crear` to use the `crear_pedido` PostgreSQL function instead of raw inserts, ensuring stock is deducted and items are recorded in `items_venta`.
- **Automated Stock Alerts:** Implement an automated email/push notification system when `stock_actual <= stock_minimo`.
- **UX Improvements:** Add a "Quick Search" for the admin panel and a more intuitive "Cart" experience for the web user.

### B. Long-Term Strategic Features (Phase 2)
- **Advanced Analytics Dashboard:** Create a "Sales vs. Cost" report to visualize real profit margins per category.
- **Automated Reordering:** A "Purchase Proposal" system that automatically generates a shopping list based on minimum stock levels and preferred suppliers.
- **Customer Loyalty Program:** Integration of "Points" or "Discounts" based on customer purchase history.
- **Multi-Warehouse Support:** If the business grows, implement multiple stock locations (e.g., Store vs. Warehouse).
