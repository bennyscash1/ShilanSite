import { describe, expect, it } from "vitest";
import { KYC_PRIVATE_FORM_ID } from "./kyc-private/definition";
import { kycPrivateSchema } from "./kyc-private/schema";
import {
  getSignForm,
  getSignFormFor,
  getSignFormRoute,
  signFormCustomerTypes,
  signFormPath,
  signFormRouteSlug,
  signFormVariants,
} from "./registry";

describe("sign form registry", () => {
  const kyc = getSignForm(KYC_PRIVATE_FORM_ID)!;

  it("finds the private KYC form by id and by customer type + slug", () => {
    expect(kyc).toBeDefined();
    expect(kyc.schema).toBe(kycPrivateSchema);
    expect(getSignFormFor("private", "kyc")).toBe(kyc);
    expect(getSignFormFor("osek", "kyc")).toBeUndefined();
    expect(signFormCustomerTypes("kyc")).toEqual(["private"]);
  });

  it("builds a route per layout", () => {
    expect(signFormVariants).toEqual(["wizard", "basic"]);
    expect(signFormRouteSlug(kyc.definition, "wizard")).toBe("kyc");
    expect(signFormRouteSlug(kyc.definition, "basic")).toBe("kyc-basic");
    expect(signFormPath(kyc.definition)).toBe("/signup/private/kyc");
    expect(signFormPath(kyc.definition, "wizard")).toBe("/signup/private/kyc");
    expect(signFormPath(kyc.definition, "basic")).toBe("/signup/private/kyc-basic");
  });

  it("resolves both routes to the same form, id and schema", () => {
    const wizard = getSignFormRoute("private", "kyc");
    const basic = getSignFormRoute("private", "kyc-basic");
    expect(wizard).toEqual({ form: kyc, variant: "wizard" });
    expect(basic).toEqual({ form: kyc, variant: "basic" });
    expect(basic!.form.definition.id).toBe(wizard!.form.definition.id);
    expect(basic!.form.schema).toBe(wizard!.form.schema);
  });

  it("rejects unknown routes", () => {
    expect(getSignFormRoute("private", "kyc-fancy")).toBeUndefined();
    expect(getSignFormRoute("osek", "kyc-basic")).toBeUndefined();
    expect(getSignFormRoute("private", "")).toBeUndefined();
  });
});
