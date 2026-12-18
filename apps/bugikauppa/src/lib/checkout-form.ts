// The checkout form as the browser holds it. Validation is in checkout.ts,
// which only the server uses.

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
