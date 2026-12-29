/**
 * Assignments resource — connects a document to one or more signers and
 * triggers the signature workflow.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { ConfigurationError } from "./errors.js";
import { collectEntries, idempotencyHeaders, pageQuery } from "./internal.js";
import { SignatureResource } from "./signature.js";
import type {
  Assignment,
  AssignmentSignerCapacity,
  ScheduleAssignmentInput,
  ScheduledSend,
  SignerNotificationHistory,
  CostEstimate,
  CreateAssignmentInput,
  EstimateAssignmentCostInput,
  EstimateAssignmentSignerInput,
  IdempotencyOptions,
  ListAssignmentsQuery,
  IdentityReviewImage,
  Page,
  ResendCostEstimate,
  ResendNotificationResult,
  ReplaceSignerInput,
  ReviewSignerIdentityInput,
  SignFieldEntry,
  SignerIdentityReview,
  SignerReplacementPreview,
  WhatsAppNotification,
} from "./types.js";

const paths = {
  document: (documentId: string) => `/documents/${encodeURIComponent(documentId)}`,
  replacement: (documentId: string, signerId: string) =>
    `/documents/${encodeURIComponent(documentId)}/signers/${encodeURIComponent(signerId)}/replacement`,
  scheduled: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/scheduled-sends`,
  list: () => `/assignments`,
  collection: (documentId: string) => `/documents/${encodeURIComponent(documentId)}/assignments`,
  estimate: (documentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/estimate-cost`,
  signerResend: (documentId: string, assignmentId: string, signerId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/signers/${encodeURIComponent(signerId)}/resend`,
  signerResendEstimate: (documentId: string, assignmentId: string, signerId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/signers/${encodeURIComponent(signerId)}/estimate-resend-cost`,
  resetExpiration: (documentId: string, assignmentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/reset-expiration`,
  whatsappNotifications: (documentId: string, assignmentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/whatsapp-notifications`,
  identityVerification: (documentId: string, assignmentId: string, signerId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/signers/${encodeURIComponent(signerId)}/identity-verification`,
};

const DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL = "DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL";

/** Signature requests: create, price, resend, re-expire and inspect assignments (workspace credentials). */
export class AssignmentsResource {
  /** Signer-facing operations reached through {@link sign} and {@link decline}. */
  private readonly signature: SignatureResource;

  constructor(private readonly http: HttpClient) {
    this.signature = new SignatureResource(http);
  }

  /**
   * `GET /assignments` — the workspace's assignments. Pass `accountId` unless
   * using OAuth, which selects its connected workspace. Query: `accountId`,
   * `sort`, `page`, `per-page` (1–50). Returns {@link Assignment}
   * objects with `X-Pagination-*` metadata.
   */
  async list(query: ListAssignmentsQuery = {}): Promise<Page<Assignment>> {
    return this.http.getPage<Assignment>(
      withQuery(paths.list(), {
        accountId: query.accountId,
        sort: query.sort,
        ...pageQuery(query.page, query.perPage),
      }),
    );
  }

  /**
   * `POST /documents/{documentId}/assignments` — request signatures.
   *
   * Request: `{ method?: "virtual" | "collect", signers?: [{ id,
   * verification_method?: "Email" | "Whatsapp" | "DigitalCertificate" | "IdDocumentFaceMatchBasic",
   * notification_methods?: ("Email" | "Whatsapp")[], embedded?, sign_as?, step? }], entries?,
   * message?, expires_at?, copy_receiver_ids?, reminder?, require_scroll_to_end?, require_signature_image?,
   * approvers?: [{ id, verification_method? }], allow_handoff?, hide_signers?, hide_signer_count?,
   * max_total_credits? }`. `entries` (page placements) is
   * required for `collect`, which can infer signers from fields. The `signerIds`/`signer_ids` aliases are
   * normalized into `signers`. `DigitalCertificate` signers require
   * `method: "virtual"`. Response: the created {@link Assignment}, including
   * `signing_urls`. Approvers review before the first signing step; approvers,
   * handoff and hidden signers need a paid plan. Supply
   * `options.idempotencyKey` to retrieve the original assignment on a manual
   * retry after a lost response. The SDK never retries creation.
   */
  async create(documentId: string, input: CreateAssignmentInput, options: IdempotencyOptions = {}): Promise<Assignment> {
    const body = normalizeAssignmentInput(input);
    assertDigitalCertificateMethod(input.method ?? "virtual", body.signers);
    if (input.method === "collect") {
      if (!input.entries?.some((entry) => entry.fields?.length)) {
        throw new ConfigurationError("Collect assignments require at least one field entry");
      }
    } else if (!body.signers?.length) {
      throw new ConfigurationError("AssignmentsResource.create requires at least one signer");
    }
    return this.http.post<Assignment>(paths.collection(documentId), {
      ...body,
      entries: collectEntries(input.entries, "assignment"),
    }, idempotencyHeaders(options));
  }

  /**
   * `POST /documents/{documentId}/assignments/estimate-cost` — price an
   * assignment without creating it.
   *
   * Send the same signer settings as creation. IDs are optional, but the
   * same contact signing in two explicit capacities is priced once by ID.
   * `signers` is required with either method and checked before the request;
   * `entries` matter only for a contact signing in two capacities. An omitted
   * method defaults to `virtual`, including certificate estimates.
   * Response: {@link CostEstimate} — `documents`, `credits`,
   * `needs_extra_document`, `extra_document_cost`, `total_credits`,
   * `breakdown[]`, `document_balance`, `credit_balance`,
   * `has_sufficient_resources`, `blocking_reason`, `message`.
   */
  async estimateCost(documentId: string, input: EstimateAssignmentCostInput): Promise<CostEstimate> {
    const { signers, approvers, allow_handoff, hide_signers, hide_signer_count } = normalizeAssignmentInput(input);
    if (!signers?.length) {
      throw new ConfigurationError("AssignmentsResource.estimateCost requires at least one signer");
    }
    assertDigitalCertificateMethod(input.method ?? "virtual", signers);
    return this.http.post<CostEstimate>(paths.estimate(documentId), {
      method: input.method,
      signers,
      entries: collectEntries(input.entries, "assignment"),
      approvers,
      allow_handoff,
      hide_signers,
      hide_signer_count,
    });
  }

  /**
   * `GET /documents/{documentId}/signers/{signerId}/replacement` — the pending
   * documents, invitation channels and credits involved in replacing a signer.
   * Only the member who sent the document may replace, on a paid plan, a pending
   * Email or WhatsApp signer who is not embedded. OAuth applications are refused.
   */
  previewSignerReplacement(documentId: string, signerId: string): Promise<SignerReplacementPreview> {
    return this.http.get(paths.replacement(documentId, signerId));
  }

  /**
   * `POST /documents/{documentId}/signers/{signerId}/replacement` — give the
   * signer's pending documents to another workspace contact and invite them.
   * Send every `documents[].id` of the preview in order, and its `credits` as
   * `max_total_credits`. `409` means the list, recipient or price changed and
   * nothing was replaced. Never retried automatically.
   */
  async replaceSigner(documentId: string, signerId: string, input: ReplaceSignerInput): Promise<void> {
    const { document_ids, signer_id, reason, max_total_credits } = input;
    await this.http.post(paths.replacement(documentId, signerId), { document_ids, signer_id, reason, max_total_credits });
  }

  /** `GET /documents/{documentId}/signer-capacities` — signer IDs and capacities, or [] before assignment. */
  getSignerCapacities(documentId: string): Promise<AssignmentSignerCapacity[]> {
    return this.http.get(`${paths.document(documentId)}/signer-capacities`);
  }

  /** `GET /documents/{documentId}/notification-history` — delivery/open times per signer, nullable until recorded. */
  getNotificationHistory(documentId: string): Promise<SignerNotificationHistory[]> {
    return this.http.get(`${paths.document(documentId)}/notification-history`);
  }

  /**
   * `POST /documents/{documentId}/scheduled-sends` — retain an assignment
   * until send_at (ISO time or Unix seconds, one hour to 90 days ahead). Returns ScheduledSend. Sends and
   * charges nothing now; the five-minute worker checks permissions and balances
   * again at dispatch. A document may have only one pending/processing send.
   */
  async schedule(documentId: string, input: ScheduleAssignmentInput): Promise<ScheduledSend> {
    const body = normalizeAssignmentInput(input);
    assertDigitalCertificateMethod(input.method ?? "virtual", body.signers);
    return this.http.post(`${paths.document(documentId)}/scheduled-sends`, {
      ...body, entries: collectEntries(input.entries, "assignment"), send_at: input.send_at,
    });
  }

  /** `GET /accounts/{accountId}/scheduled-sends` — assignments and envelopes, newest first; OAuth requires documents:write. */
  async listScheduledSends(
    accountId: string,
    query: { document_id?: string; page?: number; perPage?: number } = {},
  ): Promise<Page<ScheduledSend>> {
    return this.http.getPage(withQuery(paths.scheduled(accountId), {
      document_id: query.document_id, ...pageQuery(query.page, query.perPage),
    }));
  }

  /** `PUT .../scheduled-sends/{scheduledSendId}/cancel` — cancel pending only; other states return 409. No charge or notification. */
  cancelScheduledSend(accountId: string, scheduledSendId: string): Promise<ScheduledSend> {
    return this.http.put(`${paths.scheduled(accountId)}/${encodeURIComponent(scheduledSendId)}/cancel`);
  }

  /**
   * `PUT .../scheduled-sends/{scheduledSendId}/send` — dispatch now as
   * the original scheduling member, charging and notifying as creation does.
   * A refused dispatch stays pending; cancel it to prevent the later attempt.
   * Never retried automatically. Non-pending sends return 409.
   */
  sendScheduledNow(accountId: string, scheduledSendId: string): Promise<ScheduledSend> {
    return this.http.put(`${paths.scheduled(accountId)}/${encodeURIComponent(scheduledSendId)}/send`);
  }

  /**
   * `PUT /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/resend`
   * — resend the signature request on the signer's notification channel
   * (Email or WhatsApp). Response: `{ is_sent, document_id, signer_id }`.
   */
  resendToSigner(
    documentId: string,
    assignmentId: string,
    signerId: string,
  ): Promise<ResendNotificationResult> {
    return this.http.put<ResendNotificationResult>(paths.signerResend(documentId, assignmentId, signerId));
  }

  /**
   * `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/estimate-resend-cost`
   * — price a resend before sending it. Response: {@link ResendCostEstimate},
   * with `total`, `breakdown`, nullable `credit_balance` and
   * `has_sufficient_credits`. A resend consumes no document.
   */
  estimateResendCost(
    documentId: string,
    assignmentId: string,
    signerId: string,
  ): Promise<ResendCostEstimate> {
    return this.http.post<ResendCostEstimate>(paths.signerResendEstimate(documentId, assignmentId, signerId));
  }

  /**
   * `PUT /documents/{documentId}/assignments/{assignmentId}/reset-expiration`
   * — send `{ expires_at }` as an ISO date, date-time or Unix seconds at least
   * one hour ahead. Null, zero or empty text clears it. Not allowed once the
   * document is closed. Response: the updated {@link Assignment}.
   */
  async resetExpiration(
    documentId: string,
    assignmentId: string,
    expiresAt: string | number | null,
  ): Promise<Assignment> {
    if (expiresAt !== null && typeof expiresAt !== "string" && !Number.isSafeInteger(expiresAt)) {
      throw new ConfigurationError("resetExpiration requires an ISO date, Unix seconds or null");
    }
    return this.http.put<Assignment>(paths.resetExpiration(documentId, assignmentId), {
      expires_at: expiresAt,
    });
  }

  /**
   * Alias of {@link SignatureResource.sign}: submit signer-filled values with
   * the signer's access code (never the workspace credentials).
   */
  sign(
    documentId: string, assignmentId: string, accessCode: string, entries: SignFieldEntry[],
    options?: { scrolled_to_end?: boolean },
  ): Promise<void> {
    return this.signature.sign(documentId, assignmentId, accessCode, entries, options);
  }

  /**
   * Alias of {@link SignatureResource.decline}: decline with the signer's
   * access code (never the workspace credentials).
   */
  decline(documentId: string, assignmentId: string, accessCode: string, declineReason: string): Promise<void> {
    return this.signature.decline(documentId, assignmentId, accessCode, declineReason);
  }

  /**
   * `GET /documents/{documentId}/assignments/{assignmentId}/whatsapp-notifications`
   * — the WhatsApp messages sent for an assignment, as rendered. Response:
   * `[{ sent_at, header, body, buttons: [{ text }], phone_number, signer_id }]`.
   * Some deployments include button URLs with signer access and verification
   * codes. Treat any returned URLs as credentials.
   */
  whatsappNotifications(documentId: string, assignmentId: string): Promise<WhatsAppNotification[]> {
    return this.http.get<WhatsAppNotification[]>(paths.whatsappNotifications(documentId, assignmentId));
  }

  /**
   * `GET /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification`
   * — the account's {@link SignerIdentityReview}, including evidence summaries
   * and available image names. Uses workspace credentials, never a signer code.
   */
  getSignerIdentityReview(documentId: string, assignmentId: string, signerId: string): Promise<SignerIdentityReview> {
    return this.http.get<SignerIdentityReview>(paths.identityVerification(documentId, assignmentId, signerId));
  }

  /**
   * `GET .../identity-verification/images/{name}` — raw JPEG, PNG or PDF
   * `Response`, sent with `Cache-Control: no-store`. Choose a name from the
   * review's `images`. Available only during `InReview`; after a decision,
   * the API returns `404`. Do not persist biometric evidence.
   */
  downloadSignerIdentityReviewImage(
    documentId: string, assignmentId: string, signerId: string, name: IdentityReviewImage,
  ): Promise<Response> {
    return this.http.rawRequest(
      `${paths.identityVerification(documentId, assignmentId, signerId)}/images/${encodeURIComponent(name)}`,
    );
  }

  /**
   * `POST .../identity-verification/review` — `{ decision: "Approved" |
   * "Rejected", note?: string | null }`; returns {@link SignerIdentityReview}.
   * Requires `InReview` and a document awaiting signatures or identity review.
   * Approval releases certification after every signer finishes and all reviews
   * pass. Rejection cancels the document and notifies signers/copy receivers.
   * The optional note (at most 2,000 characters) is never shown to signers.
   */
  async reviewSignerIdentity(
    documentId: string, assignmentId: string, signerId: string, input: ReviewSignerIdentityInput,
  ): Promise<SignerIdentityReview> {
    const { decision, note } = input;
    if (decision !== "Approved" && decision !== "Rejected") {
      throw new ConfigurationError('Identity review decision must be "Approved" or "Rejected"');
    }
    if (note !== undefined && note !== null && (typeof note !== "string" || [...note].length > 2000)) {
      throw new ConfigurationError("Identity review note must be null or a string of at most 2,000 characters");
    }
    return this.http.post<SignerIdentityReview>(
      `${paths.identityVerification(documentId, assignmentId, signerId)}/review`, { decision, note },
    );
  }
}

function assertDigitalCertificateMethod(
  method: CreateAssignmentInput["method"] | EstimateAssignmentCostInput["method"],
  signers: EstimateAssignmentSignerInput[] | undefined,
): void {
  if (method !== "virtual" && signers?.some(({ verification_method }) => verification_method === "DigitalCertificate")) {
    throw new ConfigurationError('DigitalCertificate signers require method: "virtual"', {
      code: DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL,
    });
  }
}

/**
 * Normalize convenience aliases to the canonical assignment request shape,
 * merging signer ids with explicit signer settings and mapping `expiration`
 * to `expires_at`.
 */
function normalizeAssignmentInput(
  input: CreateAssignmentInput | EstimateAssignmentCostInput | ScheduleAssignmentInput,
): Record<string, unknown> & { signers?: EstimateAssignmentSignerInput[] } {
  const { signerIds, signer_ids, signers, method } = input;
  const {
    expiration, expires_at, message, copy_receiver_ids, copy_receivers, reminder, require_scroll_to_end, max_total_credits,
    allow_handoff, approvers, require_signature_image, hide_signers, hide_signer_count,
  } = input as CreateAssignmentInput;
  const ids = [...(signer_ids ?? []), ...(signerIds ?? [])];
  const explicit = signers ?? [];
  const seen = new Set(explicit.map((s) => s.id).filter(Boolean));
  const fromIds: EstimateAssignmentSignerInput[] = ids.flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id }];
  });
  const merged = [...explicit, ...fromIds].map((signer) => {
    const { id, step, verification_method, notification_methods, embedded, sign_as } = signer;
    return { id, step, verification_method, notification_methods, embedded, sign_as };
  });
  return {
    method,
    message,
    copy_receiver_ids: copy_receiver_ids ?? copy_receivers,
    reminder,
    require_scroll_to_end,
    require_signature_image,
    allow_handoff,
    approvers: approvers?.map(({ id, verification_method }) => ({ id, verification_method })),
    hide_signers,
    hide_signer_count,
    max_total_credits,
    expires_at: expires_at === undefined ? expiration : expires_at,
    ...(merged.length > 0 ? { signers: merged } : {}),
  };
}
