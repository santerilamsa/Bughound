import { describe, expect, test } from "vitest";
import { cleanCheckout, emptyCheckoutForm, parseCheckoutForm, validateCheckout, type CheckoutForm } from "./checkout.ts";

const valid: CheckoutForm = {
  name: "Maija Meikäläinen",
  email: "maija@esimerkki.fi",
  phone: "",
  address: "Testikatu 1 A 2",
  postalCode: "00100",
  city: "Helsinki",
  acceptTerms: true,
};

describe("validateCheckout", () => {
  test("a valid form has no errors", () => {
    expect(validateCheckout(valid)).toEqual({});
    expect(validateCheckout({ ...valid, phone: "+358 40 123 4567" })).toEqual({});
  });

  test("required fields", () => {
    const errors = validateCheckout({ ...valid, name: " ", address: "", city: "", postalCode: "" });
    expect(errors).toEqual({
      name: "Nimi on pakollinen.",
      address: "Katuosoite on pakollinen.",
      city: "Postitoimipaikka on pakollinen.",
      postalCode: "Postinumero on pakollinen.",
    });
  });

  test.each(["maija", "maija@", "@esimerkki.fi", "maija@esimerkki", "ma ija@esimerkki.fi"])(
    "rejects email %j",
    (email) => {
      expect(validateCheckout({ ...valid, email }).email).toBeDefined();
    },
  );

  test("empty email says it is required", () => {
    expect(validateCheckout({ ...valid, email: "" }).email).toBe("Sähköposti on pakollinen.");
  });

  test.each(["0010", "001000", "0010a", "00 100"])("rejects postal code %j", (postalCode) => {
    expect(validateCheckout({ ...valid, postalCode }).postalCode).toBe("Postinumerossa on 5 numeroa.");
  });

  test("phone is optional but must look like a number", () => {
    expect(validateCheckout({ ...valid, phone: "abc" }).phone).toBe("Tarkista puhelinnumero.");
    expect(validateCheckout({ ...valid, phone: "123" }).phone).toBeDefined();
  });

  test("terms must be accepted", () => {
    expect(validateCheckout({ ...valid, acceptTerms: false }).acceptTerms).toBeDefined();
  });

  test("limits text length", () => {
    expect(validateCheckout({ ...valid, name: "a".repeat(101) }).name).toMatch(/enintään 100/);
    expect(validateCheckout({ ...valid, name: "a".repeat(100) }).name).toBeUndefined();
  });
});

test("cleanCheckout trims text fields", () => {
  expect(cleanCheckout({ ...valid, name: "  Maija  ", postalCode: " 00100 " })).toMatchObject({
    name: "Maija",
    postalCode: "00100",
  });
});

describe("parseCheckoutForm", () => {
  test("keeps a well-formed form", () => {
    expect(parseCheckoutForm(valid)).toEqual(valid);
  });

  test("turns missing or wrong types into empty values", () => {
    expect(parseCheckoutForm(null)).toEqual(emptyCheckoutForm);
    expect(parseCheckoutForm({ name: 42, acceptTerms: "true", extra: "x" })).toEqual(emptyCheckoutForm);
  });
});
