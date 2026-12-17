import { buildFormSchema } from "../engine";
import { kycPrivateForm } from "./definition";

/** The one schema for "טופס הכרת לקוח" (private), used by the browser form and by the API. */
export const kycPrivateSchema = buildFormSchema(kycPrivateForm);

export { kycPrivateForm };
