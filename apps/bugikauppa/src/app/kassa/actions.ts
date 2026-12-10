"use server";

import type { CheckoutErrors } from "@/lib/checkout.ts";
import { parseCheckoutForm } from "@/lib/checkout.ts";
import { orderStore } from "@/lib/order-store.ts";
import { placeOrder } from "@/lib/orders.ts";

export type SubmitOrderResult =
  | { ok: true; orderId: string }
  | { ok: false; errors: CheckoutErrors; message: string };

/** Server action: the browser calls this like a function, but it runs on the server. */
export async function submitOrder(
  form: unknown,
  cartJson: unknown,
  discountCode: unknown,
): Promise<SubmitOrderResult> {
  const result = placeOrder(
    {
      form: parseCheckoutForm(form),
      cartJson: typeof cartJson === "string" ? cartJson : "",
      discountCode: typeof discountCode === "string" ? discountCode : null,
    },
    orderStore,
  );
  return result.ok ? { ok: true, orderId: result.order.id } : result;
}
