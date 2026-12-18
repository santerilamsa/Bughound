/**
 * Planted bugs. Each one is off unless its environment variable is "1" when
 * the shop is built (`next build` / `next dev`), for example:
 *
 *   NEXT_PUBLIC_BUG_DISCOUNT_STACKS=1 pnpm dev
 *
 * With every flag off the shop must be bug-free (the unit and e2e tests check
 * this). The eval runner turns flags on and compares what the agents find with
 * the answer key in evals/src/bugs.ts. Never describe these bugs anywhere an
 * agent can read: prompts, tool descriptions or the shop's pages.
 *
 * Only server code may import this file (the cart, pricing, checkout, order
 * and search rules in src/lib). Next does not remove the unused branch of a
 * flag from the browser's JavaScript, so a client component that imported a
 * flag would ship both the correct and the buggy logic and show which bugs
 * exist. src/client-code.test.ts and e2e/bugit/bundle.spec.ts guard this.
 */

/** Free shipping is decided on the subtotal before the discount, not after it. */
export const BUG_FREE_SHIPPING_BEFORE_DISCOUNT = process.env.NEXT_PUBLIC_BUG_FREE_SHIPPING_BEFORE_DISCOUNT === "1";

/** The discount code can be applied again, and every application adds another 10 %. */
export const BUG_DISCOUNT_STACKS = process.env.NEXT_PUBLIC_BUG_DISCOUNT_STACKS === "1";

/** A cart quantity can be negative, which makes the line total and the subtotal negative. */
export const BUG_NEGATIVE_QUANTITY = process.env.NEXT_PUBLIC_BUG_NEGATIVE_QUANTITY === "1";

/** Stock is not enforced: more items than are in stock can be put in the cart and ordered. */
export const BUG_STOCK_NOT_ENFORCED = process.env.NEXT_PUBLIC_BUG_STOCK_NOT_ENFORCED === "1";

/** The header cart count shows the number of different products, not the number of items. */
export const BUG_CART_COUNT_LINES = process.env.NEXT_PUBLIC_BUG_CART_COUNT_LINES === "1";

/** Product search is case-sensitive, so "kahvimuki" does not find "Kahvimuki". */
export const BUG_SEARCH_CASE_SENSITIVE = process.env.NEXT_PUBLIC_BUG_SEARCH_CASE_SENSITIVE === "1";

/** The checkout accepts a 4-digit postal code. */
export const BUG_POSTAL_CODE_4_DIGITS = process.env.NEXT_PUBLIC_BUG_POSTAL_CODE_4_DIGITS === "1";

/** The placed order loses the discount code: the confirmation shows a higher total than the checkout did. */
export const BUG_ORDER_LOSES_DISCOUNT = process.env.NEXT_PUBLIC_BUG_ORDER_LOSES_DISCOUNT === "1";
