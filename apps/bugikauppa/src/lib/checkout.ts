import { BUG_POSTAL_CODE_4_DIGITS } from "../bugs.config.ts";

export interface CheckoutForm {
  name: string;
  email: string;
  phone: string;
  address: string;
  postalCode: string;
  city: string;
  acceptTerms: boolean;
}

export type CheckoutField = keyof CheckoutForm;
export type CheckoutErrors = Partial<Record<CheckoutField, string>>;

export const emptyCheckoutForm: CheckoutForm = {
  name: "",
  email: "",
  phone: "",
  address: "",
  postalCode: "",
  city: "",
  acceptTerms: false,
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,19}$/;
const POSTAL_CODE = BUG_POSTAL_CODE_4_DIGITS ? /^\d{4,5}$/ : /^\d{5}$/;
const MAX_LENGTH = 100;

function text(value: string, label: string): string | undefined {
  const v = value.trim();
  if (!v) return `${label} on pakollinen.`;
  if (v.length > MAX_LENGTH) return `${label} saa olla enintään ${MAX_LENGTH} merkkiä.`;
  return undefined;
}

/** Checks the checkout form. Returns an empty object when the form is valid. */
export function validateCheckout(form: CheckoutForm): CheckoutErrors {
  const errors: CheckoutErrors = {};
  const set = (field: CheckoutField, error: string | undefined) => {
    if (error) errors[field] = error;
  };

  set("name", text(form.name, "Nimi"));
  set(
    "email",
    text(form.email, "Sähköposti") ??
      (EMAIL.test(form.email.trim()) ? undefined : "Anna sähköposti muodossa nimi@esimerkki.fi."),
  );
  const phone = form.phone.trim();
  if (phone && !PHONE.test(phone)) set("phone", "Tarkista puhelinnumero.");
  set("address", text(form.address, "Katuosoite"));
  set(
    "postalCode",
    form.postalCode.trim() === ""
      ? "Postinumero on pakollinen."
      : POSTAL_CODE.test(form.postalCode.trim())
        ? undefined
        : "Postinumerossa on 5 numeroa.",
  );
  set("city", text(form.city, "Postitoimipaikka"));
  if (!form.acceptTerms) set("acceptTerms", "Hyväksy toimitusehdot jatkaaksesi.");
  return errors;
}

/** Trims every text field, so stored orders have no stray spaces. */
export function cleanCheckout(form: CheckoutForm): CheckoutForm {
  return {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    address: form.address.trim(),
    postalCode: form.postalCode.trim(),
    city: form.city.trim(),
    acceptTerms: form.acceptTerms,
  };
}

/**
 * Turns data sent by the browser into a CheckoutForm. Anything missing or of
 * the wrong type becomes empty, so validation then reports it.
 */
export function parseCheckoutForm(data: unknown): CheckoutForm {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    name: str(d.name),
    email: str(d.email),
    phone: str(d.phone),
    address: str(d.address),
    postalCode: str(d.postalCode),
    city: str(d.city),
    acceptTerms: d.acceptTerms === true,
  };
}
