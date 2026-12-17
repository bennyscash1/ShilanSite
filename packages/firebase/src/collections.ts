/**
 * Firestore collection names shared by every system on the Firebase project
 * (web, admin, and the future FX trading system). Change only with a migration.
 */
export const COLLECTIONS = {
  /** users/{uid}: profile of a registered customer (see UserProfile). */
  users: "users",
  /** usernames/{username}: unique username -> account, for username login. */
  usernames: "usernames",
  leads: "leads",
  testimonials: "testimonials",
  /** Latest official representative rates fetched from the Bank of Israel. */
  exchangeRates: "exchangeRates",
  /** Admin overrides for rates and spreads (phase 2). Not written by the daily fetch. */
  rateOverrides: "rateOverrides",
  /** Rate-limit counters for public endpoints. */
  rateLimits: "rateLimits",
  /** analyticsDaily/{YYYY-MM-DD}: first-party analytics counters for one day (Israel time). */
  analyticsDaily: "analyticsDaily",
  /** Raw analytics events for the admin activity feed. Expire via a TTL policy on `expiresAt`. */
  analyticsEvents: "analyticsEvents",
} as const;

/** Subcollections under users/{uid}. */
export const SUBCOLLECTIONS = {
  documents: "documents",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export type SignInProvider = "password" | "google";

/** Which onboarding flow the customer last uploaded from. */
export type CustomerKind = "private" | "osek" | "corporation";

/**
 * Lifecycle of a stored file. `uploaded` is a customer upload; `signed` is a PDF the site
 * generated from a form the customer filled and signed. `pending_signature` is reserved.
 */
export type DocumentStatus = "uploaded" | "pending_signature" | "signed";

/** users/{uid} */
export interface UserProfile {
  uid: string;
  /** Lowercase username; null for accounts created with Google. */
  username: string | null;
  email: string;
  displayName: string;
  provider: SignInProvider;
  /** ISO-8601 */
  createdAt: string;
  /** Present only when the customer gave a phone number. */
  phone?: string;
  customerType?: CustomerKind;
}

/** users/{uid}/documents/{id} */
export interface CustomerDocumentRecord {
  name: string;
  contentType: string;
  size: number;
  /** Storage object path, always under customers/{uid}/. */
  path: string;
  /** ISO-8601 */
  uploadedAt: string;
  status: DocumentStatus;
  /** Fill-and-sign form key, for example "kyc-private". Absent on plain uploads. */
  docType?: string;
  customerType?: CustomerKind;

  // Audit trail, present only on documents signed on the site (status "signed").
  /** ISO-8601 */
  signedAt?: string;
  signerUid?: string;
  signerEmail?: string;
  /** Client IP as seen by the server (first x-forwarded-for hop). */
  ip?: string;
  userAgent?: string;
  /** Hex SHA-256 of the stored PDF bytes. */
  sha256?: string;
  /** Version of the form definition and PDF layout that produced the file. */
  formVersion?: string;
}

/** usernames/{username} */
export interface UsernameRecord {
  uid: string;
  email: string;
}
