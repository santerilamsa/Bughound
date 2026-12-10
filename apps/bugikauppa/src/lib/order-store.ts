import { memoryOrderStore, type OrderStore } from "./orders.ts";

// One store per server process. Kept on globalThis so that hot reload in
// `next dev` does not create a new, empty store on every code change.
const g = globalThis as typeof globalThis & { __bugikauppaOrders?: OrderStore };

export const orderStore: OrderStore = (g.__bugikauppaOrders ??= memoryOrderStore());
