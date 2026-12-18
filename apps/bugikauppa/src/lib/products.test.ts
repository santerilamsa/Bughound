import { describe, expect, test } from "vitest";
import { formatPrice, getProduct, products } from "./products.ts";
import { findProducts } from "./search.ts";

describe("products", () => {
  test("ids are unique and prices are positive whole cents", () => {
    expect(new Set(products.map((p) => p.id)).size).toBe(products.length);
    for (const p of products) {
      expect(Number.isInteger(p.priceCents)).toBe(true);
      expect(p.priceCents).toBeGreaterThan(0);
    }
  });

  test("getProduct finds by id", () => {
    expect(getProduct("kahvimuki")?.name).toBe("Kahvimuki");
    expect(getProduct("ei-ole")).toBeUndefined();
  });

  test("findProducts searches name and description, case-insensitively", () => {
    expect(findProducts({ search: "MUKI" }).map((p) => p.id)).toEqual(["kahvimuki"]);
    expect(findProducts({ search: "pöytä" }).map((p) => p.id)).toEqual(["poytalamppu"]);
    expect(findProducts({ search: "  " })).toHaveLength(products.length);
  });

  test("findProducts filters by category and combines with search", () => {
    expect(findProducts({ category: "toimisto" }).every((p) => p.category === "toimisto")).toBe(true);
    expect(findProducts({ category: "keittiö", search: "kynä" })).toEqual([]);
  });
});

describe("formatPrice", () => {
  test.each([
    [1290, "12,90 €"],
    [5, "0,05 €"],
    [0, "0,00 €"],
    [-590, "-5,90 €"],
  ])("%i -> %s", (cents, text) => {
    expect(formatPrice(cents)).toBe(text);
  });
});
