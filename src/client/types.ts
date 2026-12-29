/**
 * Shared types for the Assinafy API surface.
 *
 * The HTTP layer unwraps Assinafy's `{ status, message, data }` envelope, so
 * resource methods return the `data` shape directly. Types intentionally keep
 * room for new server fields with index signatures where the API returns
 * event- or field-specific data.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

/** Canonical envelope returned by Assinafy endpoints. */
export interface ApiEnvelope<T> {
  status: number;
  message: string;
  data?: T;
}

/** Pagination details surfaced via `X-Pagination-*` response headers. */
export interface Pagination {
  currentPage: number;
  pageCount: number;
  perPage: number;
  totalCount: number;
}

/** A paginated list wrapper returned by resource `list()` methods. */
export interface Page<T> {
  data: T[];
  pagination: Pagination;
}

/**
 * Guard a creation against a lost response: repeating it with the same key
 * returns what the first request created, whatever the new body says. Use a new
 * value, such as a UUID, for each thing you mean to create. The API answers
 * `409 IdempotencyKeyInUse` while the first request is still running.
 */
export interface IdempotencyOptions {
  idempotencyKey?: string;
}

/** Rate-limit metadata surfaced via `X-Rate-Limit-*` headers. */
export interface RateLimit {
  limit: number;
  remaining: number;
  resetSeconds: number;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

/** Who signers see as the notification sender for a workspace's documents. */
export type NotificationSenderType = "User" | "Account" | (string & {});

/** Workspace identity. Before first save even the address fields are null. */
export interface AccountIdentity {
  resource?: string;
  id: string | null;
  name: string | null;
  taxpayer_id: string | null;
  phone_number: string | null;
  email: string | null;
  municipal_inscription: string | null;
  state_inscription: string | null;
  company: string | null;
  address: {
    line1: string | null;
    line2: string | null;
    house_number: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
  };
  created_at: string | null;
  updated_at: string | null;
}

/** Omit unchanged identity and address fields on subsequent saves. */
export interface UpdateAccountIdentityInput {
  name?: string;
  taxpayer_id?: string;
  phone_number?: string;
  email?: string;
  municipal_inscription?: string;
  state_inscription?: string;
  company?: string;
  address?: Partial<Record<keyof AccountIdentity["address"], string>>;
}

/** Team members share documents unless visibility is restricted to their senders. */
export interface Team {
  resource?: string;
  id: string;
  name: string;
  visibility: "team" | "sender";
  member_ids: string[];
  created_at: string;
  updated_at: string;
}

/** A team name has at most 64 characters. */
export interface CreateTeamInput {
  name: string;
  visibility?: Team["visibility"];
}

/** Access flags for existing credentials. No key or token values are returned. */
export interface TeamCredentialReach {
  /** Present only in the result of adding members. */
  user_id?: string;
  api_key: boolean;
  oauth_grants: Array<{ id: string; client: string | null; workspace_wide: boolean }>;
}

/** True grants access to every team. False follows the member's visibility. */
export interface UpdateTeamCredentialsInput {
  api_key?: boolean;
  /** Map of grant ID to workspace-wide access. */
  oauth_grants?: Record<string, boolean>;
}

/** A workspace account (organization). */
export interface Account {
  resource?: string;
  id: string;
  name: string;
  primary_color?: string | null;
  secondary_color?: string | null;
  notification_sender_type?: NotificationSenderType;
  roles?: string[];
  is_delete_allowed?: boolean;
  /** Plan limits, returned by `accounts.get` only. */
  limits?: { webhook_endpoints?: number; [key: string]: unknown };
  require_mfa?: boolean;
  signing_features?: {
    DigitalCertificate: boolean;
    VerificationIdDocumentFaceMatchBasic: boolean;
    WhatsappNotification: boolean;
    /** @deprecated Legacy flag omitted from the published signing feature set. */
    VerificationBypass?: boolean;
    Embed: boolean;
    Teams: boolean;
  };
  created_at: string;
}

/** Account theme (branding name, colors, logo URL). */
export interface AccountTheme {
  account_name: string;
  primary_color: string | null;
  secondary_color: string | null;
  logo: string | null;
}

/** Create-account request. */
export interface CreateAccountInput {
  name: string;
  /** Six hexadecimal digits without `#`. */
  primary_color?: string | null;
  /** Six hexadecimal digits without `#`. */
  secondary_color?: string | null;
  notification_sender_type?: NotificationSenderType;
}

/** Update-account request. */
export interface UpdateAccountInput {
  /** Owner setting for first-party logins. Enabling requires MFA on the owner account. */
  require_mfa?: boolean;
  name?: string;
  /** Six hexadecimal digits without `#`; null clears it. */
  primary_color?: string | null;
  /** Six hexadecimal digits without `#`; null clears it. */
  secondary_color?: string | null;
  notification_sender_type?: NotificationSenderType;
}

/** Stored logo returned by `POST /accounts/{accountId}/logo`. */
export interface AccountLogo {
  mime_type: string | null;
  version: number;
  updated_at: string | null;
}

/** Months a finished document is kept before it is hidden and later erased; null keeps it. */
export interface DocumentRetentionSetting {
  period: "P3M" | "P6M" | "P12M" | "P24M" | "P60M" | null;
}

/** A document's standing under its workspace's retention period. */
export interface DocumentRetention {
  /** Day the document is hidden, once announced to the owners; erased thirty days later. */
  deletes_on: string | null;
  /** An owner chose to keep it: never hidden or erased for retention. */
  kept: boolean;
}

/** A document hidden by retention and not erased yet; an owner can still restore it. */
export interface HiddenDocument {
  id: string;
  name: string | null;
  hidden_on: string;
  erases_on: string;
}

/**
 * Delete-account request. When `force` is `true`, an active paid subscription
 * is cancelled automatically and the workspace is deleted immediately.
 */
export interface DeleteAccountInput {
  force?: boolean;
}

/** Monthly or daily document-funnel statistics query. Daily queries require `month` (`YYYY-MM`). */
export type DocumentStatsQuery =
  | { granularity?: "monthly"; month?: never }
  | { granularity: "daily"; month: string };

/** One period returned by the account/user statistics endpoints. */
export interface DocumentStatsRow {
  period: string;
  documents_uploaded: number;
  documents_sent: number;
  signature_requests: number;
  /** @deprecated Not in the current published response schema. */
  signature_requests_notification_bypass?: number;
  signature_requests_notification_email: number;
  signature_requests_notification_whatsapp: number;
  /** @deprecated Not in the current published response schema. */
  signature_requests_verification_bypass?: number;
  signature_requests_verification_email: number;
  signature_requests_verification_whatsapp: number;
  signature_requests_verification_digital_certificate: number;
  signature_requests_viewed: number;
  signature_requests_completed: number;
  documents_certified: number;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** Email/password login request. */
export interface LoginInput {
  email: string;
  password: string;
}

/** Account summary embedded in authentication responses. */
export interface AuthAccount extends Pick<Account,
  "resource" | "id" | "name" | "primary_color" | "secondary_color" | "notification_sender_type" | "require_mfa"
> {
  roles: string[];
  is_delete_allowed: boolean;
  created_at: string;
}

/** Login response containing the bearer access token and user context. */
export interface LoginResponse {
  access_token: string;
  user: AuthenticatedUser;
  accounts: AuthAccount[];
  /** Token expiration, when supplied by the API. */
  expires_at?: string;
}

/**
 * Second-factor challenge returned by login when the user has two-factor
 * authentication enabled. Pass `mfa_token` to `auth.verifyMfa` within five
 * minutes; it is single-use.
 */
export interface MfaChallenge {
  mfa_required: true;
  methods: string[];
  mfa_token: string;
}

/** `POST /authentication/mfa/verify` request. */
export interface VerifyMfaInput {
  mfa_token: string;
  /** A 6-digit authenticator code or a recovery code such as `ABCD-EFGH-JKMN`. */
  code: string;
}

/**
 * Re-authentication proof for sensitive two-factor operations: the current
 * password, a live authenticator code, or an unused recovery code (which is
 * then consumed). Send one.
 */
export interface MfaReauthInput {
  password?: string;
  code?: string;
}

/** One enrolled two-factor method. */
export interface MfaMethod {
  id: string;
  /** Currently always `Totp`. */
  type: "Totp" | (string & {});
  label: string | null;
  confirmed_at: string | null;
  last_used_at: string | null;
}

/** `GET /users/self/mfa` response. */
export interface MfaMethods {
  methods: MfaMethod[];
  recovery_codes_remaining: number;
}

/** `POST /users/self/mfa/totp` response. `secret` is returned only once. */
export interface TotpEnrollment {
  id: string;
  secret: string;
  /** `otpauth://` URI to render as a QR code. */
  provisioning_uri: string;
}

/**
 * `PUT /users/self/mfa/totp/confirm` request. `password` or `reauth_code` is
 * required only when the confirmation replaces an already-confirmed method.
 */
export interface ConfirmTotpInput {
  id: string;
  /** Live code from the device being enrolled. */
  code: string;
  password?: string;
  /** Live code from the current device, or an unused recovery code. */
  reauth_code?: string;
}

/** Recovery codes, shown only once. */
export interface RecoveryCodes {
  recovery_codes: string[];
}

/** Social-provider login request. */
export interface SocialLoginInput {
  provider: "google" | (string & {});
  token: string | Record<string, unknown>;
  has_accepted_terms: boolean;
}

/** Link-social-login request. Attaches a provider account to the current user. */
export interface LinkSocialLoginInput {
  provider: "google" | (string & {});
  token: string;
}

/** API key payload returned when inspecting the current key. */
export interface ApiKeyRecord {
  api_key: string | null;
}

/** E-mail echoed by password-management endpoints. */
export interface EmailResult {
  email: string;
}

/** Change-password request. */
export interface ChangePasswordInput {
  email: string;
  password: string;
  new_password: string;
}

/** Request-password-reset request. */
export interface RequestPasswordResetInput {
  email: string;
}

/** Reset-password request. */
export interface ResetPasswordInput {
  email: string;
  token?: string;
  new_password: string;
}

/** Supported languages for signing pages and notifications. */
export type Language = "pt-BR" | "en";

/** Authenticated user profile returned by `GET /users/self`. */
export interface AuthenticatedUser {
  language?: Language | null;
  id: string;
  name: string;
  email: string;
  telephone: string | null;
  government_id: string | null;
  is_email_verified: boolean;
  has_accepted_terms: boolean;
  is_mfa_enabled?: boolean;
  is_password_set?: boolean;
  created_at: string;
  to_be_deleted_at: string | null;
}

/** Complete owner-facing e-mail preference map returned by the API. */
export interface NotificationPreferences {
  DocumentCompleted: boolean;
  SignerDeclined: boolean;
  DocumentCancelled: boolean;
  DocumentAboutToExpire: boolean;
  DocumentExpired: boolean;
  DocumentExpirationReset: boolean;
  DocumentProcessingFailed: boolean;
  TemplateProcessingFailed: boolean;
  SignerWhatsappFailed: boolean;
  /** The remaining settings are optional for compatibility with older preference maps. */
  SignerEmailFailed?: boolean;
  ContractRenewalNotice?: boolean;
  ContractExpiring?: boolean;
  ContractExpired?: boolean;
  ContractRenewed?: boolean;
  /** Plan usage notices, switched by each owner for themselves. */
  PlanLimitNear?: boolean;
  PlanLimitReached?: boolean;
}

/** Non-empty partial map accepted by `PUT /users/self/notification-preferences`. */
export type UpdateNotificationPreferences = Partial<NotificationPreferences> &
  {
    [K in keyof NotificationPreferences]-?: Required<Pick<NotificationPreferences, K>>;
  }[keyof NotificationPreferences];

// ---------------------------------------------------------------------------
// Signers
// ---------------------------------------------------------------------------

/** Verification method codes accepted by assignment/template APIs. */
export type VerificationMethod = "Email" | "Whatsapp" | "DigitalCertificate" | "IdDocumentFaceMatchBasic" | (string & {});

/** Notification channel codes accepted by assignment/template APIs. */
export type NotificationMethod = "Email" | "Whatsapp" | (string & {});

/** A signer profile. */
export interface Signer {
  language?: Language | null;
  resource?: string;
  id: string;
  full_name: string;
  email: string | null;
  whatsapp_phone_number?: string | null;
  government_id?: string | null;
  has_accepted_terms: boolean;
  has_signature?: boolean;
  has_initial?: boolean;
  completed?: boolean | null;
  notification_history?: NotificationHistoryEntry[] | null;
  verification_method?: VerificationMethod | null;
  /** Latest biometric verification state for an assignment signer. */
  identity_verification_status?: IdentityVerificationStatus | null;
  notification_methods?: NotificationMethod[] | null;
  step?: number | null;
  notified?: boolean | null;
  [key: string]: unknown;
}

/** One e-mail or WhatsApp delivery attempt embedded in an assignment signer. */
export interface NotificationHistoryEntry {
  event?: string;
  status?: "sent" | "delivered" | "opened" | "failed";
  /** Failure reason when status is failed. */
  error_code?: "MailboxFull" | "AddressNotFound" | "AddressSuppressed" | "ContentRejected"
    | "MarkedAsSpam" | "NotOnWhatsapp" | "RecipientRestricted" | "NotSent" | "Unknown" | (string & {}) | null;
  error_message?: string | null;
  sent_at?: string | null;
  failed_at?: string | null;
}

/** Signer profile returned by `GET /signers/self`. */
export interface SignerSelf extends Signer {
  has_signature: boolean;
  has_initial: boolean;
  is_signature_reusable: boolean;
  verification_method?: VerificationMethod;
}

/** Provider session states; only an expired capture session may be restarted. */
export type IdentityVerificationStatus = "Pending" | "InReview" | "Approved" | "Declined" | "Expired" | "Abandoned" | (string & {});

/** `GET /signers/identity-verification` response. */
export interface IdentityVerification {
  can_start: boolean;
  status: IdentityVerificationStatus | null;
  /** Bearer capture link. Open unchanged, including its fragment; never log or persist it in the browser. */
  url: string | null;
  expires_at: string | null;
  completed_at: string | null;
}

/** Explicit consent given by the signer, never inferred by the application. */
export interface StartIdentityVerificationInput {
  consent: true;
}

/** Hosted capture session returned by `POST /signers/identity-verification`. */
export interface IdentityVerificationSession {
  id: string;
  /** Bearer capture link; preserve its fragment and keep it out of logs and browser storage. */
  url: string;
  expires_at: string | null;
}

/** Evidence names available only while the account's identity review is open. */
export type IdentityReviewImage = "document_front" | "document_back" | "document_pdf" | "face";

/** Account-facing identity evidence summary; optional details may be unavailable from the provider. */
export interface SignerIdentityReview {
  id: string;
  status: IdentityVerificationStatus;
  provider: "AssinafyVerify" | (string & {});
  verification_method: "IdDocumentFaceMatchBasic" | (string & {});
  reason_codes: Array<{ code: string; description: string }>;
  evidence_available: boolean;
  expected?: { name: string | null; cpf: string | null } | null;
  document?: { type: string | null; name: string | null; cpf: string | null } | null;
  matches?: { cpf: boolean | null; name: number | null; birth_date: boolean | null } | null;
  checks?: Array<{ name: string; result: string; score: number | null; reasons: string[] }>;
  images: IdentityReviewImage[];
  ruleset_version?: string | null;
  evidence_sha256?: string | null;
  reviewed_by?: { id: string; name: string } | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  completed_at?: string | null;
}

/** Account review decision. Rejection cancels the document and notifies its participants. */
export interface ReviewSignerIdentityInput {
  decision: "Approved" | "Rejected";
  /** At most 2,000 characters; recorded for the reviewer/provider, never shown to the signer. */
  note?: string | null;
}

/** Signer creation request: `{ full_name, email?, whatsapp_phone_number?, government_id? }`. */
export interface CreateSignerInput {
  full_name: string;
  email?: string | null;
  /** Required for WhatsApp verification or notification. */
  whatsapp_phone_number?: string | null;
  /** CPF/CNPJ for `DigitalCertificate`; a valid CPF for `IdDocumentFaceMatchBasic`. CNPJ may be alphanumeric. */
  government_id?: string | null;
}

/** Signer update request — every {@link CreateSignerInput} field, all optional. Null clears a contact field. */
export interface UpdateSignerInput extends Partial<CreateSignerInput> {
  /** With a new email or number, also stop the links already sent that open a document without a code. */
  cancel_previous_links?: boolean | null;
}

/** Query accepted by signer list endpoints. */
export interface ListSignersQuery {
  search?: string;
  sort?: string;
  page?: number;
  perPage?: number;
}

/**
 * Signer contact confirmation and optional terms acceptance.
 */
export interface SignerSelfConfirmDataInput {
  /** @deprecated Not accepted by this operation; ignored. Update the workspace signer instead. */
  full_name?: string;
  email?: string;
  /** @deprecated Not accepted by this operation; ignored. Update the workspace signer instead. */
  government_id?: string;
  /** Required when verification or notification uses WhatsApp. */
  whatsapp_phone_number?: string;
  /** `true` records terms acceptance in the confirmation request. */
  has_accepted_terms?: boolean;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/** Document lifecycle status codes. */
export type DocumentStatusCode =
  | "uploading"
  | "uploaded"
  | "metadata_processing"
  | "metadata_ready"
  | "expired"
  | "certificating"
  | "certificated"
  | "rejected_by_signer"
  | "pending_signature"
  | "pending_identity_review"
  | "rejected_by_user"
  | "failed"
  | (string & {});

/** One entry from `GET /documents/statuses`. */
export interface DocumentStatus {
  code: DocumentStatusCode;
  deletable: boolean;
}

/** Page metadata embedded in document responses. */
export interface DocumentPage {
  id: string;
  number: number;
  height: number;
  width: number;
  download_url: string;
}

/** Downloadable document artifacts. */
export interface DocumentArtifacts {
  original?: string;
  thumbnail?: string;
  certificated?: string;
  "certificate-page"?: string;
  pades?: string;
  bundle?: string;
  [key: string]: string | undefined;
}

/** Document artifact names accepted by download endpoints. */
export type DocumentArtifactName =
  | "original"
  | "certificated"
  | "certificate-page"
  | "pades"
  | "bundle"
  | (string & {});

/** Assignment method codes. */
export type AssignmentMethod = "virtual" | "collect" | (string & {});

/** Assignment field value item. */
export interface AssignmentItem {
  id: string;
  page: DocumentPage | number | null;
  signer: Signer | null;
  field: FieldDefinition | { id: string; name: string; type: string; [key: string]: unknown } | null;
  display_settings: unknown;
  /** The field's name on this document, when the assignment set one. */
  field_name?: string | null;
  value: unknown;
  completed: boolean;
}

/** Field placement in 150-DPI page-image pixels. */
export interface DisplaySettings {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily?: string;
  backgroundColor?: string;
}

/** Assignment completion summary. */
export interface AssignmentSummary {
  signer_count: number;
  completed_count: number;
  signers: Array<
    Pick<Signer, "id" | "full_name" | "email" | "whatsapp_phone_number" | "has_accepted_terms"> & {
      completed: boolean;
    }
  >;
}

/** Signature-request assignment. */
export interface Assignment {
  resource?: string;
  id: string;
  document_id?: string | null;
  sender_email?: string | null;
  method: AssignmentMethod | null;
  status?: string;
  expiration?: string | null;
  expires_at?: string | null;
  message?: string | null;
  signers: Signer[];
  copy_receivers?: Signer[];
  items: AssignmentItem[];
  summary: AssignmentSummary;
  signing_urls?: SigningUrl[];
  /** Present when the signers are hidden from each other. */
  hide_signers?: true;
  /** Present when the signers are not told how many they are. */
  hide_signer_count?: true;
  completed_at?: string | number | null;
  created_at?: string | number;
  updated_at?: string | number;
  [key: string]: unknown;
}

/** Document object returned by document and signer-document endpoints. */
export interface Document {
  team_id?: string | null;
  resource?: string;
  id: string;
  account_id: string;
  template_id?: string | null;
  name: string;
  status: DocumentStatusCode;
  artifacts: DocumentArtifacts;
  is_closed: boolean;
  /** Only waiting to be certificated. Search adds it with `expand: "awaiting_certification"`. */
  awaiting_certification?: boolean;
  /** Signer-code lists only: whether this code can open the document now. */
  is_readable?: boolean;
  /** Whether contract terms are tracked on this document. */
  has_contract?: boolean;
  /** Present only when requested with `expand: "envelope_id"`. */
  envelope_id?: string | null;
  /** Present only when requested with `expand: "envelope"`. */
  envelope?: { id: string; name: string } | null;
  signing_url?: string | null;
  /** Public certificate verification code; null before certification and on older documents. */
  verification_code?: string | null;
  /** Public verification page; null before certification. */
  verification_url?: string | null;
  decline_reason?: string | null;
  declined_by?: Signer | string | null;
  tags?: Tag[];
  created_at: string | number;
  updated_at?: string | number;
  current_signer?: Signer;
  assignment?: Assignment | null;
  pages?: DocumentPage[];
  [key: string]: unknown;
}

/** Document read with a signer code. The assignment contains only this signer's items. */
export type SignerDocument = {
  [K in keyof Document]: K extends "assignment" ? SigningDocument["assignment"] : Document[K];
};

/** Public document summary returned by unauthenticated public-document endpoints. */
export interface PublicDocument {
  resource?: string;
  id: string;
  name: string;
  page_count: string | number | null;
  created_by?: string | null;
  [key: string]: unknown;
}

/** Result returned by public document signature-hash verification. */
export interface DocumentVerificationResult {
  hash: string;
  id: string | null;
  /**
   * Agreement code printed on the document certificate; `null` when the hash
   * matches no signed document.
   */
  agreement_code?: string | null;
  status: DocumentStatusCode | null;
  page_count: string | number | null;
  signer_count: string | number | null;
  completed_count: number | null;
  completed_at: string | null;
  /** First certification event timestamp; null when no event is available. */
  certificated_at?: string | null;
  /** When the workspace's retention period erased the document; only its hashes and dates remain. */
  erased_at?: string | null;
  verified_at: string;
  is_valid: boolean;
  message: string;
}

/** Query accepted by account document lists. */
export interface ListDocumentsQuery {
  envelope_id?: string;
  status?: DocumentStatusCode | DocumentStatusCode[];
  method?: AssignmentMethod;
  search?: string;
  tags?: string | string[];
  sort?: string;
  page?: number;
  perPage?: number;
}

/** Query accepted by signer-facing document lists. The API ignores `tags` with a signer code. */
export type ListSignerDocumentsQuery = ListDocumentsQuery;

/**
 * Query accepted by the lightweight document-search endpoint. The search
 * endpoint returns a compact document representation (no expanded
 * assignment/pages).
 */
export interface SearchDocumentsQuery extends ListDocumentsQuery {
  /** Add whether each document only waits to be certificated. */
  expand?: "awaiting_certification";
}

/** Query accepted by signer document search. */
export type SearchSignerDocumentsQuery = ListSignerDocumentsQuery;

/** Document rename request. */
export interface RenameDocumentInput {
  name: string;
}

/** Input for uploading a document via multipart/form-data. */
export interface UploadDocumentInput {
  /** Omit to file the document in the whole workspace. */
  team_id?: string;
  filename: string;
  body: Blob | ArrayBuffer | Uint8Array;
  contentType?: string;
  /** @deprecated Not sent. Attach tag names after upload with `tags.addToDocument`. */
  tags?: string[];
}

/** Where an activity's request came from. Every location key is optional. */
export interface ActivityOrigin {
  ip?: string | null;
  "user-agent"?: string;
  location?: Partial<Record<
    "city" | "region" | "region_code" | "postal_code" | "country" | "continent" |
    "latitude" | "longitude" | "timezone" | "metro_code", string
  >>;
  [key: string]: unknown;
}

/** One row from a document activity log. */
export interface DocumentActivity {
  id: string | number;
  event?: string;
  type?: string;
  message?: string | null;
  payload?: unknown;
  origin?: ActivityOrigin | string | null;
  actor?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  created_at: string;
}

/**
 * Public document token request: `{ channel: "email", recipient }`, where
 * `recipient` is the email of a signer who has not signed yet. Email is the
 * only channel.
 */
export type SendPublicTokenInput =
  | { channel: "email"; recipient: string }
  | {
      /** @deprecated Use `{ channel: "email", recipient }`; sent in that form. */
      email: string;
    };

/** Public-token response: the document summary plus where the token went. */
export interface SendPublicTokenResult {
  document: PublicDocument;
  channel: "email" | (string & {});
  recipient: string;
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** Workspace tag. */
export interface Tag {
  in_use?: boolean;
  documents_count?: number;
  templates_count?: number;
  default_for_templates_count?: number;
  resource?: string;
  id: string;
  name: string;
  color?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** Counts added to each tag on request. */
export type TagExpansion = "in_use" | "documents_count" | "templates_count" | "default_for_templates_count";

/** Tag list query. */
export interface ListTagsQuery {
  expand?: TagExpansion | TagExpansion[];
  search?: string;
  sort?: string;
  page?: number;
  perPage?: number;
}

/** Tag creation request. */
export interface CreateTagInput {
  name: string;
  color?: string | null;
}

/** Tag update request. */
export type UpdateTagInput = Partial<CreateTagInput>;

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/** Template object. */
export interface Template {
  team_id?: string | null;
  resource?: string;
  id: string;
  name: string;
  document_name?: string | null;
  message?: string | null;
  status?: "New" | "Uploading" | "Uploaded" | "Processing" | "Ready" | "Failed" | (string & {});
  pages?: TemplatePage[];
  roles?: TemplateRole[];
  tags?: Tag[];
  default_document_tags?: Array<Pick<Tag, "id" | "name" | "color">>;
  created_at?: string;
  updated_at?: string;
}

/** Page entry embedded in a template. */
export interface TemplatePage {
  id: string;
  number: number;
  height: number;
  width: number;
  download_url?: string;
  fields?: TemplateField[];
}

/** Field placement embedded in a template page. */
export interface TemplateField {
  id: string;
  field_id?: string;
  role_id?: string;
  name?: string;
  label?: string;
  type?: string;
  display_settings?: unknown;
  is_required?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** Role defined by a template. */
export interface TemplateRole {
  resource?: string;
  id: string;
  name: string;
  assignment_type?: string;
  created_at?: string;
  updated_at?: string;
}

interface TemplateSignerOptions {
  sign_as?: SignerCapacity | null;
  /** Use a short-lived iframe session; no signing URL is returned for this signer. */
  embedded?: boolean;
  step?: number;
  verification_method?: VerificationMethod;
  notification_methods?: NotificationMethod[];
  /** Used to find or create a signer when `id` is absent. */
  email?: string;
  /** Full name when the email creates a new signer. */
  name?: string;
  /** WhatsApp number when the email creates a new signer. */
  whatsapp_phone_number?: string;
}

/**
 * Signer binding used when creating a document from a template:
 * Bind a role to an existing `id`, or find/create a signer by `email`.
 * `id` wins when both are provided.
 */
export type TemplateSignerInput =
  | (TemplateSignerOptions & { role_id: string; id: string })
  | (TemplateSignerOptions & { role_id: string; email: string; id?: string })
  | (TemplateSignerOptions & {
      /**
       * @deprecated Use `name` for an email-created signer. `full_name` is not sent.
       */
      full_name: string;
      role_id?: string;
      id?: string;
    });

/** Signer pricing input for the template estimate endpoint. */
export interface TemplateCostSignerInput {
  sign_as?: SignerCapacity | null;
  role_id: string;
  verification_method?: VerificationMethod;
  notification_methods?: NotificationMethod[];
  step?: number;
  embedded?: boolean;
}

/** Template pricing request. Hiding signers is checked against the plan and does not change the price. */
export interface EstimateTemplateCostInput extends Omit<SigningRequestOptions, "require_signature_image"> {
  signers: TemplateCostSignerInput[];
}

/** Editor-filled template field value: text, a number, or `true` for a checkbox. */
export interface TemplateEditorFieldInput {
  field_id: string;
  value: string | number | true;
}

/** Create-document-from-template request. */
export interface CreateDocumentFromTemplateInput extends SigningRequestOptions {
  team_id?: string | null;
  /** Maximum credits to charge; a higher cost refuses creation without charging. */
  max_total_credits?: number | null;
  signers: TemplateSignerInput[];
  /** Editor fields; keyed object maps are deprecated in favor of the published array form. */
  editor_fields?: TemplateEditorFieldInput[] | Record<string, unknown>;
  name?: string | null;
  message?: string | null;
  expires_at?: string | number | null;
  /** Tag names merged with the template defaults; missing names are created. */
  tags?: string[];
}

/** Detailed cost estimate returned by assignment/template estimate endpoints. */
export interface CostEstimate {
  documents?: number;
  credits?: number;
  needs_extra_document?: boolean;
  extra_document_cost?: number;
  total_credits?: number;
  breakdown?: Array<{
    code: string;
    name: string;
    cost: number;
    quantity?: number;
    unit_cost?: number;
  }>;
  document_balance?: number | null;
  credit_balance?: number | null;
  has_sufficient_resources?: boolean;
  blocking_reason?: "PendingPayment" | "InsufficientDocuments" | "InsufficientCredits" | string | null;
  message?: string | null;
  total?: number;
  currency?: string;
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------

/** Capacity recorded on an assignment signer. Null or omission uses Sign. */
export type SignerCapacity =
  | "Sign" | "Approve" | "Acknowledge" | "Party" | "Witness" | "Intervening"
  | "Receipt" | "IssuerEndorserGuarantor" | "IssuerEndorserGuarantorSurety"
  | "Surety" | "PartySurety" | "JointDebtor" | "PartyJointDebtor"
  | "ContractingParty" | "ContractedParty" | "Landlord" | "Tenant" | "Buyer"
  | "Seller" | "AttorneyInFact" | "LegalRepresentative" | "Employer" | "Employee";

/** Workspace view of one signer's capacity. */
export interface AssignmentSignerCapacity {
  signer_id: string;
  sign_as: SignerCapacity;
}

/** Delivery timestamps are hints; opening does not prove a person read the message. */
export interface SignerNotificationHistory {
  signer_id: string;
  notification_history: Array<NotificationHistoryEntry & {
    delivered_at: string | null;
    opened_at: string | null;
  }>;
}

/** A deferred assignment or envelope. */
export interface ScheduledSend {
  resource?: string;
  id: string;
  type: "assignment" | "envelope";
  document_ids: string[];
  status: "pending" | "processing" | "sent" | "cancelled" | "failed";
  send_at: string;
  assignment_id: string | null;
  envelope_id: string | null;
  failure_reason: string | null;
  /** A delayed retry after the workspace's daily signer-email limit, otherwise null. */
  next_attempt_at: string | null;
  created_at: string;
  processed_at: string | null;
}

/** Schedule the same assignment body; omitted method defaults to virtual. */
export type ScheduleAssignmentInput = CreateAssignmentOptions & AssignmentSignerSource & {
  send_at: string | number;
  method?: AssignmentMethod;
  entries?: AssignmentEntryInput[];
};

/** Per-signer assignment configuration. */
export interface AssignmentSignerInput {
  id: string;
  /** Capacity shown in the signing record. */
  sign_as?: SignerCapacity | null;
  /** Use a short-lived iframe session; requires Email or WhatsApp verification. */
  embedded?: boolean;
  step?: number;
  verification_method?: VerificationMethod;
  notification_methods?: NotificationMethod[];
}

/** One field placement inside a collect assignment entry. */
export interface AssignmentFieldInput {
  /** Required per field for a contact signing in two capacities. */
  sign_as?: SignerCapacity;
  signer_id: string;
  field_id: string;
  display_settings: DisplaySettings;
  /** Name shown on this document instead of the field definition's; not used for signature, initial or date fields. */
  field_name?: string | null;
  /** Whether this document needs a value, instead of the definition's `is_required`. */
  field_required?: boolean | null;
}

/** One page entry for collect assignments. */
export interface AssignmentEntryInput {
  page_id: string;
  fields: AssignmentFieldInput[];
}

/** Signing rules fixed when an assignment, envelope or template document is created. */
export interface SigningRequestOptions {
  /** Refuse a signature until the signer has a signature image. Certificate signers need none. */
  require_signature_image?: boolean | null;
  /** Hide the signers from each other. Paid plans only; not with a certificate signer. */
  hide_signers?: boolean | null;
  /** Also hide how many signers there are. Requires `hide_signers: true`. */
  hide_signer_count?: boolean | null;
}

/** A workspace contact who must approve the document before the first signing step. */
export interface AssignmentApproverInput {
  id: string;
  /** Defaults to Email. */
  verification_method?: "Email" | "Whatsapp";
}

interface AssignmentReviewOptions {
  /** Distinct contacts who all approve before signing starts; a rejection stops the document. Paid plans only. */
  approvers?: AssignmentApproverInput[];
  /** Let a verified Email or WhatsApp signer pass each document to another person once. Paid plans only. */
  allow_handoff?: boolean | null;
}

interface CreateAssignmentOptions extends SigningRequestOptions, AssignmentReviewOptions {
  /** Require an explicit scroll declaration at signing time. */
  require_scroll_to_end?: boolean | null;
  /** Maximum credits to charge; 409 CreditCeilingExceeded refuses the whole request. */
  max_total_credits?: number | null;
  message?: string;
  /** @deprecated Use `expires_at`; normalized before sending. */
  expiration?: string;
  /** ISO date or date-time, Unix seconds, or null to leave the assignment open. */
  expires_at?: string | number | null;
  copy_receiver_ids?: string[];
  /** @deprecated Use `copy_receiver_ids`; normalized before sending. */
  copy_receivers?: string[];
  /** Automatic email reminders; null or omission disables them. */
  reminder?: AutomaticReminder | null;
}

/** Automatic reminder cadence accepted when creating or scheduling signing requests. */
export type AutomaticReminder = "daily" | "weekly";

type AssignmentSignerSource =
  (
    | {
        signers: AssignmentSignerInput[];
        signer_ids?: string[];
        signerIds?: string[];
      }
    | {
        signers?: AssignmentSignerInput[];
        signer_ids: string[];
        signerIds?: string[];
      }
    | {
        signers?: AssignmentSignerInput[];
        signer_ids?: string[];
        /** @deprecated Use `signer_ids`. */
        signerIds: string[];
      }
  );

/** Virtual (default) requires signers. Collect can infer them from the placed fields. */
export type CreateAssignmentInput = CreateAssignmentOptions & (
  | (Partial<AssignmentSignerSource> & { method: "collect"; entries: AssignmentEntryInput[] })
  | (AssignmentSignerSource & { method?: "virtual"; entries?: AssignmentEntryInput[] })
);

/** Per-signer input accepted by assignment cost estimation (no signer ID needed). */
export type EstimateAssignmentSignerInput = Partial<AssignmentSignerInput>;

/** Request accepted by the assignment cost-estimate endpoint. */
export interface EstimateAssignmentCostInput
  extends AssignmentReviewOptions, Omit<SigningRequestOptions, "require_signature_image"> {
  method?: AssignmentMethod;
  /** @deprecated Use `signers`. */
  signerIds?: string[];
  /** @deprecated Use `signers`. */
  signer_ids?: string[];
  signers?: EstimateAssignmentSignerInput[];
  entries?: AssignmentEntryInput[];
}

/** Query accepted by the assignment list endpoint. */
export interface ListAssignmentsQuery {
  /** Required for API-key requests; OAuth selects its connected workspace. */
  accountId?: string;
  /** `created_at`, `expires_at` or `id`, optionally prefixed with `-`. */
  sort?: string;
  page?: number;
  perPage?: number;
}

/** What passes to a new person when a signer is replaced or hands off. */
export interface SignerReplacementPreview {
  /** Every pending document that moves; send the ids back in this order. */
  documents: Array<{ id: string; name: string }>;
  /** The new person needs contact details for each channel. */
  channels: Array<"Email" | "Whatsapp">;
  /** Price of the new invitation; always 0 in the signer's own read. */
  credits: number;
}

/** Sender replacement of a pending signer. */
export interface ReplaceSignerInput {
  document_ids: string[];
  /** Workspace contact who takes the signer's place. */
  signer_id: string;
  /** Up to 255 characters, without HTML. */
  reason: string;
  /** Refuse the replacement when its invitation costs more; send the preview's `credits`. */
  max_total_credits?: number | null;
}

/** A verified participant's role; `handoff` is null when they cannot transfer. */
export interface SignerWorkflow {
  role: "signer" | "approver";
  handoff: SignerReplacementPreview | null;
}

/** Transfer of a signer's pending documents to a person who is not a workspace contact. */
export interface SignerHandoffInput {
  document_ids: string[];
  full_name: string;
  /** Up to 255 characters, without HTML. */
  reason: string;
  /** Required when the channels include Email. */
  email?: string;
  /** Required when the channels include Whatsapp. */
  whatsapp_phone_number?: string;
}

/** Resend notification response. */
export interface ResendNotificationResult {
  is_sent: boolean;
  document_id: string;
  signer_id: string;
}

/** Resend price; legacy optional estimate fields remain available for existing callers. */
export interface ResendCostEstimate extends Omit<CostEstimate, "credit_balance"> {
  total: number;
  breakdown: NonNullable<CostEstimate["breakdown"]>;
  /** Null when the account's credits are not limited. */
  credit_balance: number | null;
  has_sufficient_credits: boolean;
}

/** Rendered WhatsApp notification row. */
export interface WhatsAppNotification {
  /** ISO 8601 date-time; older deployments returned a Unix timestamp. */
  sent_at: string | number;
  header: string;
  body: string;
  buttons: Array<{ text: string; url?: string }>;
  phone_number: string;
  signer_id: string;
}

/** One signer-filled field value submitted to the sign endpoint. */
export interface SignFieldEntry {
  itemId: string;
  fieldId: string;
  pageId: string;
  value?: string | number | boolean | null;
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

/** Workspace field definition. */
export interface FieldDefinition {
  choices?: string[];
  display?: "menu" | "radio";
  resource?: string;
  id: string;
  name: string;
  type: string;
  regex?: string | null;
  is_pre_defined?: boolean;
  is_active: boolean;
  is_required?: boolean;
  is_standard?: boolean;
  is_read_only?: boolean;
  is_visible?: boolean;
}

/** Field-definition list query. */
export interface ListFieldsQuery {
  include_inactive?: boolean;
  include_standard?: boolean;
}

/** Field-definition creation request. */
export interface CreateFieldInput {
  type: string;
  name: string;
  regex?: string | null;
  is_required?: boolean;
  /** For choice fields, 2–20 distinct options. */
  choices?: string[];
  display?: FieldDefinition["display"] | null;
  is_active?: boolean;
}

/** Field-definition update request. */
export type UpdateFieldInput = Partial<CreateFieldInput>;

/** Supported field type. */
export interface FieldType {
  type: string;
  name: string;
}

/** Single field validation result. */
export interface FieldValidationResult {
  field_id?: string;
  type?: string;
  success: boolean;
  error_message: string;
}

/** Entry for multi-field validation. */
export interface ValidateFieldEntry {
  field_id: string;
  value: unknown;
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

/** Known webhook event names. New events are accepted as strings. */
export type WebhookEventType =
  | "document_uploaded"
  | "document_metadata_ready"
  | "document_prepared"
  | "assignment_created"
  | "document_ready"
  | "signature_requested"
  | "signer_created"
  | "signer_email_verified"
  | "signer_whatsapp_verified"
  | "signer_identity_verified"
  | "signer_identity_verification_failed"
  | "signer_identity_review_required"
  | "signer_identity_review_approved"
  | "signer_identity_review_rejected"
  | "signer_data_confirmed"
  | "signer_viewed_document"
  | "signer_signed_document"
  | "signer_rejected_document"
  | "user_rejected_document"
  | "document_processing_failed"
  | "template_created"
  | "template_processed"
  | "template_processing_failed"
  | "document_contract_updated"
  | "document_contract_amendment_updated"
  | "document_contract_amended"
  | "document_contract_renewal_notice"
  | "document_contract_expiring"
  | "document_contract_expired"
  | "document_contract_renewed"
  | "document_contract_terminated"
  | "signature_reminder_sent"
  | "signature_request_delivered"
  | "signature_request_delivery_failed"
  | "signature_request_opened"
  | "document_approved"
  | "approval_rejected"
  | "signer_handoff"
  | "signer_replaced"
  | "document_expiring"
  | "document_expired"
  | "webhook_test"
  | (string & {});

/** `POST /accounts/{accountId}/webhooks/endpoints` request. */
export interface CreateWebhookEndpointInput {
  url: string;
  /** Contact address for delivery-failure notices. */
  email: string;
  events: WebhookEventType[];
  name?: string;
  /** Defaults to `true`. */
  is_active?: boolean;
  /** Sign deliveries with a Standard Webhooks signature. Defaults to `false`. */
  signing_enabled?: boolean;
}

/** `PUT /accounts/{accountId}/webhooks/endpoints/{endpointId}` request — only the fields sent change. */
export type UpdateWebhookEndpointInput = Partial<CreateWebhookEndpointInput>;

/** A URL that receives the account's webhook events. */
export interface WebhookEndpoint {
  resource?: string;
  id: string;
  name: string | null;
  /** Null, with `email`, on an endpoint switched off before it was set up. */
  url: string | null;
  email: string | null;
  events: WebhookEventType[];
  is_active: boolean;
  /** Deliveries are paused after consecutive failures. */
  is_held?: boolean;
  /** Unix timestamp when the pause began; null while deliveries run. */
  held_since?: number | null;
  /** Whether deliveries carry a `webhook-signature` header. */
  signing_enabled: boolean;
  /** Returned when create enables signing, or update turns it on. Store securely; OAuth cannot read it later. */
  secret?: string;
  created_at: string;
  updated_at: string;
}

/** An endpoint's Standard Webhooks signing secret: `whsec_` + base64 key. */
export interface WebhookEndpointSecret {
  secret: string;
  /** Present when rotation keeps the previous secret signing for 24 hours. */
  previous_secret_expires_at?: string;
}

/** Webhook subscription upsert request. */
export interface WebhookSubscriptionInput {
  events: WebhookEventType[];
  is_active: boolean;
  url: string;
  email: string;
}

/**
 * Webhook subscription response. `url`/`email` are nullable in the API when a
 * subscription record exists but has not been fully configured, so they are
 * widened from the non-null request shape.
 */
export interface WebhookSubscription extends Omit<WebhookSubscriptionInput, "url" | "email"> {
  url: string | null;
  email: string | null;
  is_held?: boolean;
  /** Unix timestamp when deliveries were paused; null while they run. */
  held_since?: number | null;
  id?: string;
  created_at?: string;
  updated_at?: string | null;
}

/** Webhook event type metadata. */
export interface WebhookEventTypeInfo {
  id: WebhookEventType;
  description: string;
}

/**
 * Body of a webhook delivery. Verify the signature against the raw body before
 * parsing. Timestamps here and inside subject/object are Unix seconds; the
 * entities reflect their state at delivery time, not a frozen event snapshot.
 */
export interface WebhookEvent {
  /** Activity ID; use the webhook-id header to deduplicate endpoint deliveries. */
  id: number;
  event: WebhookEventType;
  message?: string | null;
  payload?: Record<string, unknown> | null;
  origin?: { ip?: string; "user-agent"?: string } | null;
  created_at: number;
  subject: Record<string, unknown>;
  object: Record<string, unknown>;
  account_id: string;
}

/** Webhook dispatch history row. */
export interface WebhookDispatch {
  resource?: string;
  id: string;
  /** Null when its activity no longer exists. */
  event: WebhookEventType | null;
  activity_id: number;
  endpoint: string | null;
  /** Webhook endpoint the attempt was sent to. */
  endpoint_id?: string | null;
  payload: Record<string, unknown> | null;
  delivered: boolean;
  /** Stable across attempts of the same event to the same endpoint. */
  webhook_id?: string | null;
  /** Attempt number, starting at 1. */
  attempt?: number | null;
  kind?: "scheduled" | "probe" | "manual" | (string & {});
  will_retry?: boolean;
  duration_ms?: number | null;
  http_status: number | null;
  response_body: string | null;
  error: string | null;
  /** ISO 8601 date-time. (The nested `payload` may carry unix timestamps, but the row itself is a string.) */
  created_at: string;
  /** ISO 8601 date-time. */
  updated_at?: string;
}

/** Webhook dispatch list query. */
export interface ListWebhookDispatchesQuery {
  /** Only attempts sent to this webhook endpoint. */
  endpoint_id?: string;
  event?: WebhookEventType;
  delivered?: boolean | "true" | "false";
  from?: number;
  to?: number;
  /** `created_at` or `delivered`; prefix with `-` for descending. Defaults to `-created_at`. */
  sort?: string;
  page?: number;
  perPage?: number;
}

// ---------------------------------------------------------------------------
// OAuth 2.1 / OpenID Connect
// ---------------------------------------------------------------------------

/**
 * Permissions an application can request. `offline_access` is a request-time
 * signal that asks for a refresh token rather than a permission the API
 * enforces, which is why it is absent from the protected resource's
 * `scopes_supported` while the authorization server still accepts it.
 */
export type OAuthScope =
  | "documents:read"
  | "documents:write"
  | "templates:read"
  | "templates:write"
  | "account:read"
  | "webhooks:write"
  | "teams:read"
  | "teams:write"
  | "openid"
  | "profile"
  | "email"
  | "offline_access"
  | (string & {});

/** RFC 9728 protected-resource metadata, served at the API host root. */
export interface OAuthProtectedResourceMetadata {
  /** Canonical identifier of this API, e.g. `https://api.assinafy.com.br`. */
  resource: string;
  /** Issuers allowed to mint tokens for it, e.g. `https://auth.assinafy.com.br`. */
  authorization_servers: string[];
  scopes_supported: OAuthScope[];
  /** Where a token may be presented. Assinafy accepts `header` only. */
  bearer_methods_supported?: string[];
  [key: string]: unknown;
}

/** RFC 8414 authorization-server metadata, served by the authorization host. */
export interface OAuthAuthorizationServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  revocation_endpoint?: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
  scopes_supported?: OAuthScope[];
  response_types_supported?: string[];
  grant_types_supported?: string[];
  code_challenge_methods_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  authorization_response_iss_parameter_supported?: boolean;
  [key: string]: unknown;
}

/**
 * Everything one connection attempt produced. Store the whole object in the
 * user's session: the callback needs `state` and `issuer` to be validated
 * against, and the token exchange needs `codeVerifier`.
 */
export interface OAuthAuthorizationRequest {
  /** The consent URL to navigate the browser to, with a full page load. */
  url: string;
  /** CSRF value echoed back on the callback. */
  state: string;
  /** RFC 7636 verifier. Never leaves your server. */
  codeVerifier: string;
  /** RFC 7636 `S256` challenge derived from the verifier. */
  codeChallenge: string;
  /** Issuer the callback's `iss` must equal. */
  issuer: string;
  /** Redirect URI sent, which the token exchange has to repeat verbatim. */
  redirectUri: string;
  /** Space-separated scopes requested. */
  scope: string;
  /** OIDC nonce, when one was requested. */
  nonce?: string;
}

/** A validated authorization callback. */
export interface OAuthAuthorizationCallback {
  /** Single-use authorization code, valid for 60 seconds. */
  code: string;
  /** The `state` that was echoed back, already checked against the request. */
  state: string;
  /** The `iss` that was echoed back, already checked against the request. */
  issuer: string;
}

/** RFC 6749 §5.1 token response. Never wrapped in the API's usual envelope. */
export interface OAuthTokenResponse {
  access_token: string;
  token_type: string;
  /** Lifetime of `access_token` in seconds. One hour in practice. */
  expires_in: number;
  /**
   * Present only when `offline_access` was requested and granted. Rotates on
   * every refresh — persist the new value before using it.
   */
  refresh_token?: string | null;
  /**
   * Permissions the token actually carries. Read it instead of assuming.
   * `offline_access` never appears here, even when granted: whether you can
   * refresh is decided by the presence of `refresh_token`.
   */
  scope?: string;
  /**
   * Signed OIDC identity token (RS256). Present only with the `openid` scope.
   * Validate it with an OpenID Connect library before trusting it: key from
   * `jwks_uri` matched by `kid`, `iss`, `aud` equal to your `client_id`, `exp`,
   * and `nonce` when you sent one.
   */
  id_token?: string | null;
  [key: string]: unknown;
}

/** OpenID Connect userinfo claims. */
export interface OAuthUserInfo {
  /** Stable identifier of the user who approved the connection. */
  sub: string;
  /** Requires the `profile` scope. */
  name?: string | null;
  /** Requires the `email` scope. */
  email?: string | null;
  email_verified?: boolean | null;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Contract lifecycle management
// ---------------------------------------------------------------------------

/** Contract state, independent of the document's signing status. */
export type ContractStatus = "draft" | "active" | "expired" | "terminated";

/** How a signed instrument changes its root contract. */
export type ContractRelationType = "amendment" | "renewal" | "termination";

/** A contract's identifier in another system; at most 20 per contract. */
export interface ContractExternalReference {
  /** Up to 64 letters, digits, underscores, hyphens or periods; stored lowercase. */
  system: string;
  /** Up to 255 characters, excluding emoji and other four-byte characters. */
  id: string;
}

/** Terms tracked on one workspace document; API dates remain strings. */
export interface DocumentContract {
  /** Present only on single-resource responses, not list items. */
  resource?: "document_contract";
  document_id: string;
  status: ContractStatus;
  counterparty_name: string | null;
  /** CPF or CNPJ, digits only. */
  counterparty_taxpayer_id: string | null;
  value: number | null;
  currency: string | null;
  start_date: string | null;
  end_date: string | null;
  auto_renew: boolean;
  renewal_term_months: number | null;
  notice_period_days: number | null;
  /** Starts at 1 and advances on renewal or an end-date change. */
  term: number;
  owner_id: string | null;
  metadata: Record<string, string> | null;
  external_references: ContractExternalReference[];
  /** Present when listing with `expand: "document"`. */
  document?: Document;
  /** Present on single-contract and related-family reads. */
  amendments?: DocumentContractAmendment[];
  created_at: string;
  updated_at: string;
}

/** A linked instrument; its terms apply only after document certification. */
export interface DocumentContractAmendment {
  /** Present only on single-resource responses, not nested amendments. */
  resource?: "document_contract_amendment";
  document_id: string;
  document_name: string;
  parent_document_id: string;
  relation_type: ContractRelationType;
  number: number | null;
  status: "pending" | "applied";
  document_status: DocumentStatusCode;
  /** A blocked application is retried hourly in signing order. */
  apply_error: string | null;
  currency: string | null;
  terms: Record<string, unknown> | null;
  /** Preview while pending, immutable change record once applied. */
  changes: Record<string, { from: unknown; to: unknown }> | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Partial terms update. Send at least one attribute. Null clears nullable
 * fields; on a pending amendment it drops that field from the delta instead.
 * The API returns all validation problems with stable field/error codes.
 */
export interface DocumentContractInput {
  /** Closed states are accepted on creation; subsequent writes use draft/active. */
  status?: ContractStatus;
  /** At most 255 characters. */
  counterparty_name?: string | null;
  /** Valid CPF/CNPJ, formatted or unformatted. */
  counterparty_taxpayer_id?: string | null;
  /** 0–9999999999999.99, at most two decimal places. */
  value?: number | null;
  /** Three-letter currency code; defaults to BRL when a value is set. */
  currency?: string | null;
  /** YYYY-MM-DD, year 1000 or later. */
  start_date?: string | null;
  /** YYYY-MM-DD on or after start_date. Changing this advances term. */
  end_date?: string | null;
  auto_renew?: boolean | null;
  /** 1–600 months; the server uses 12 when unset. */
  renewal_term_months?: number | null;
  /** 0–3650 days; null disables the renewal notice. */
  notice_period_days?: number | null;
  /** An active member of the workspace, or null. */
  owner_id?: string | null;
  /** Up to 50 keys (1–40 letters/digits/_.-), each containing up to 500 text characters. */
  metadata?: Record<string, string> | null;
  /** Replaces the whole list; [] or null clears it. */
  external_references?: ContractExternalReference[] | null;
  /** Link to any document in the root family; null unlinks a pending instrument. */
  parent_document_id?: string | null;
  /** Required on the first link; limits which terms the instrument may change. */
  relation_type?: ContractRelationType;
  /** Read timestamp precondition; a changed contract/link returns 409 ContractChanged. */
  updated_at?: string | null;
}

/** Filters for contract listing; time windows use Brasília calendar days. */
export interface ListContractsQuery {
  status?: ContractStatus | ContractStatus[] | string;
  counterparty?: string;
  search?: string;
  end_date_from?: string;
  end_date_to?: string;
  /** 0–3650, inclusive; 0 selects today. */
  ending_within_days?: number;
  external_system?: string;
  external_id?: string;
  sort?: "end_date" | "-end_date" | "updated_at" | "-updated_at";
  expand?: "document";
  page?: number;
  perPage?: number;
}

/** Name the current term or the later end date to prevent duplicate renewal. */
export type RenewContractInput = (
  | { term: number; end_date?: string | null }
  | { end_date: string; term?: number }
) & {
  /** Omit to preserve the amount; null clears it. */
  value?: number | null;
  updated_at?: string;
};

/** Optional termination reason and timestamp precondition. */
export interface TerminateContractInput {
  /** Up to 500 characters; HTML is stripped and the reason stays in the event. */
  reason?: string | null;
  updated_at?: string;
}

/** A remaining resource balance; null indicates an unlimited balance or limit. */
export interface Balance {
  balance: number | null;
  limit: number | null;
  spent: number;
}

/** Workspace usage, unavailable to third-party OAuth applications. */
export interface AccountUsage {
  type?: "plan" | "custom_contract";
  features?: Array<{ id: string; code: string; name: string }>;
  plan: string | null;
  documents_renewal_date: string | null;
  balances: { documents: Balance; credits: Balance };
}

/** Per-user phone push preferences, independent of e-mail preferences. */
export interface PushPreferences {
  SignerViewed: boolean;
  SignerSigned: boolean;
  DocumentCompleted: boolean;
  SignerDeclined: boolean;
  DocumentAboutToExpire: boolean;
  DocumentExpired: boolean;
  SignerIdentityReviewRequired: boolean;
  SignerWhatsappFailed: boolean;
}

/** Workspace event switches across e-mail and push. Identity-review e-mail is always sent. */
export type NotificationPolicyEvents =
  Omit<NotificationPreferences, "PlanLimitNear" | "PlanLimitReached"> & PushPreferences;

/** Workspace notification rules. Only owners may change them. */
export interface NotificationPolicy {
  editable: boolean;
  owners_receive_all: boolean;
  events: NotificationPolicyEvents;
}

/** Partial policy update; omitted keys retain their values. */
export interface UpdateNotificationPolicyInput {
  owners_receive_all?: boolean;
  events?: Partial<NotificationPolicyEvents>;
}

/** Invitation links are null for WhatsApp-only and embedded signers. */
export interface SigningUrl {
  signer_id: string;
  url: string | null;
  embedded?: boolean;
}

/** Whether a signer can request another certified copy. */
export interface CertifiedCopyAvailability {
  available: boolean;
  notification_method: "Email" | "Whatsapp" | null;
  resends_left: number | null;
}

/** Delivery result; sent_to is a masked contact, never a new recipient. */
export interface CertifiedCopyResult extends CertifiedCopyAvailability {
  sent_to: string;
}

/** Closed signer codes return a compact document without workspace fields or artifacts. */
export interface SigningDocument extends Partial<Pick<Document,
  "resource" | "account_id" | "template_id" | "artifacts" | "is_closed" |
  "has_contract" | "envelope_id" | "envelope" | "signing_url" |
  "verification_code" | "verification_url" | "decline_reason" | "declined_by" |
  "tags" | "created_at" | "updated_at" | "pages" | "team_id" | "awaiting_certification"
>> {
  id: string;
  name: string;
  status: DocumentStatusCode;
  /** Only this signer's items; workspace signer lists and summary are omitted. */
  assignment?: Pick<Assignment,
    "resource" | "id" | "document_id" | "sender_email" | "method" | "status" |
    "expiration" | "expires_at" | "message" | "items" | "completed_at" |
    "created_at" | "updated_at"
  > | null;
  current_signer: Partial<Signer> & {
    id: string;
    verification_method: VerificationMethod;
    notification_methods: NotificationMethod[] | null;
    completed: boolean;
    /** Present only for an approver, who approves or rejects instead of signing. */
    role?: "approver";
    /** Present only when the sender lets this signer pass the document on. */
    allow_handoff?: true;
  };
  require_scroll_to_end?: boolean;
  is_signer_access_closed: boolean;
  certified_copy: CertifiedCopyAvailability;
}
