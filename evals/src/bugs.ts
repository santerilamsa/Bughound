/**
 * Answer key: the bugs planted in Bugikauppa (apps/bugikauppa/src/bugs.config.ts).
 * The eval runner turns flags on and checks which of these the agents found.
 *
 * Only the eval runner may read this file. Never pass it, or anything from
 * it, to an agent: that would spoil the evals.
 */
export interface PlantedBug {
  /** Name of the flag in bugs.config.ts. */
  id: string;
  /** Where in the shop the bug shows up; matches the area a tester would explore. */
  area: "haku" | "tuotesivu" | "ostoskori" | "kassa" | "tilaus";
  /** Rough difficulty for a human tester: how many steps and how much attention it takes. */
  difficulty: "easy" | "medium" | "hard";
  /** What a tester sees; used to match a finding to this bug. */
  symptom: string;
  /** Shortest way to see it. */
  steps: string[];
}

export const plantedBugs: readonly PlantedBug[] = [
  {
    id: "BUG_FREE_SHIPPING_BEFORE_DISCOUNT",
    area: "ostoskori",
    difficulty: "hard",
    symptom: "Shipping is free although the total after the discount is below the 50 € free shipping limit.",
    steps: ["Add Teepannu, Kahvimuki and Kuulakärkikynä (52,30 €)", "Apply code TERVE10", "Total 47,07 € but shipping is free"],
  },
  {
    id: "BUG_DISCOUNT_STACKS",
    area: "ostoskori",
    difficulty: "medium",
    symptom: "The discount code can be applied more than once and the discounts add up (20 %, 30 % …).",
    steps: ["Add Teepannu", "Apply code TERVE10 twice", "Discount is -6,98 € (20 %) instead of -3,49 €"],
  },
  {
    id: "BUG_NEGATIVE_QUANTITY",
    area: "ostoskori",
    difficulty: "medium",
    symptom: "A cart quantity can be set to a negative number, giving a negative line total and lowering the subtotal.",
    steps: ["Add Teepannu and Kahvimuki", "Set Kahvimuki quantity to -1 in the cart", "Subtotal is 22,00 €"],
  },
  {
    id: "BUG_STOCK_NOT_ENFORCED",
    area: "tuotesivu",
    difficulty: "easy",
    symptom: "More items than are in stock can be added to the cart and ordered.",
    steps: ["Open Pöytälamppu (3 in stock)", "Add 10 to the cart", "Cart holds 10"],
  },
  {
    id: "BUG_CART_COUNT_LINES",
    area: "ostoskori",
    difficulty: "easy",
    symptom: "The cart count in the header shows the number of different products, not the number of items.",
    steps: ["Add 3 × Kahvimuki", "Header says 1 item"],
  },
  {
    id: "BUG_SEARCH_CASE_SENSITIVE",
    area: "haku",
    difficulty: "easy",
    symptom: "Product search is case-sensitive: lower-case search does not find capitalised product names.",
    steps: ["Search for 'kahvimuki'", "No results, although Kahvimuki exists"],
  },
  {
    id: "BUG_POSTAL_CODE_4_DIGITS",
    area: "kassa",
    difficulty: "medium",
    symptom: "The checkout accepts a 4-digit postal code although Finnish postal codes have 5 digits.",
    steps: ["Add any product and go to checkout", "Enter postal code 0010 and otherwise valid details", "Order is accepted"],
  },
  {
    id: "BUG_ORDER_LOSES_DISCOUNT",
    area: "tilaus",
    difficulty: "hard",
    symptom: "After ordering with a discount code the confirmation shows a higher total than the checkout did: the discount is lost.",
    steps: ["Add Teepannu, apply TERVE10", "Checkout shows 37,31 €", "Place the order: confirmation shows 40,80 € and no discount"],
  },
];
