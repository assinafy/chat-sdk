/**
 * Signer-flow endpoints — used by signers themselves (not the account holder).
 * The signer proves identity with the `signer-access-code` Assinafy delivered
 * out-of-band (by email or WhatsApp). Every method taking `accessCode` rejects
 * a missing or blank code with {@link ConfigurationError} before any request
 * and sends the code alone: the client's API key or bearer token is never
 * attached. Workspace access to a signer's documents goes through the separate
 * {@link SignatureResource.listDocumentsAsWorkspace} and
 * {@link SignatureResource.searchDocumentsAsWorkspace} methods.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { ConfigurationError } from "./errors.js";
import { csv, pageQuery, signerTransport, toUploadBlob, withAccessCode } from "./internal.js";
import type {
  Document,
  AccountTheme,
  CertifiedCopyResult,
  SigningDocument,
  DocumentArtifactName,
  IdentityVerification,
  IdentityVerificationSession,
  ListSignerDocumentsQuery,
  Page,
  SearchSignerDocumentsQuery,
  SignFieldEntry,
  SignerSelf,
  SignerHandoffInput,
  SignerWorkflow,
  Language,
  StartIdentityVerificationInput,
} from "./types.js";

/** Signature image kind: `signature` or `initial`. */
export type SignatureType = "signature" | "initial" | (string & {});

type SigningExpansion = "envelope" | "require_scroll_to_end";

const paths = {
  self: () => `/signers/self`,
  theme: () => "/sign/theme",
  logo: () => "/sign/logo",
  certifiedCopy: () => "/sign/certified-copy",
  copyDownload: (token: string) => `/signers/downloads/${encodeURIComponent(token)}`,
  identityVerification: () => `/signers/identity-verification`,
  acceptTerms: () => `/signers/accept-terms`,
  workflow: () => "/signers/workflow",
  handoff: () => "/signers/handoff",
  approve: () => "/signers/approve",
  language: () => "/signers/language",
  stopReminders: () => "/signers/stop-reminders",
  verify: () => `/verify`,
  upload: () => `/signature`,
  get: (type: string) => `/signature/${encodeURIComponent(type)}`,
  sign: () => "/sign",
  signerDocument: (signerId: string) => `/signers/${encodeURIComponent(signerId)}/document`,
  signerDocuments: (signerId: string) => `/signers/${encodeURIComponent(signerId)}/documents`,
  signerDocumentsSearch: (signerId: string) =>
    `/signers/${encodeURIComponent(signerId)}/documents/search`,
  signerDownload: (signerId: string, documentId: string, artifact: string) =>
    `/signers/${encodeURIComponent(signerId)}/documents/${encodeURIComponent(documentId)}/download/${encodeURIComponent(artifact)}`,
  signMultiple: () => "/signers/documents/sign-multiple",
  declineMultiple: () => "/signers/documents/decline-multiple",
  submitAssignment: (documentId: string, assignmentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}`,
  declineAssignment: (documentId: string, assignmentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/assignments/${encodeURIComponent(assignmentId)}/reject`,
};

/** Signer-facing signing flow (`client.signature`), authenticated by the signer access code. */
export class SignatureResource {
  /** Credential-free transport: signer operations send the access code only. */
  private readonly signer: HttpClient;

  constructor(private readonly http: HttpClient) {
    this.signer = signerTransport(http);
  }

  /**
   * `GET /signers/self` — the signer's own record.
   *
   * Response: `{ resource, id, full_name, email, whatsapp_phone_number,
   * government_id, language, has_accepted_terms, has_signature, has_initial,
   * is_signature_reusable, verification_method }`.
   */
  async self(accessCode: string): Promise<SignerSelf> {
    return this.signer.get<SignerSelf>(withAccessCode(paths.self(), accessCode));
  }

  /**
   * `GET /signers/workflow` — `{ role, handoff }` for a verified participant.
   * An `approver` calls {@link approve} or {@link decline} instead of signing.
   * `handoff` is null unless the signer may pass the documents on.
   */
  async getWorkflow(accessCode: string): Promise<SignerWorkflow> {
    return this.signer.get(withAccessCode(paths.workflow(), accessCode));
  }

  /**
   * `POST /signers/handoff` — pass the pending documents to another person, when
   * the sender allowed it. Send every `handoff.documents[].id` in order, with
   * contact details for each of `handoff.channels`; an existing workspace contact
   * is refused. The current links stop working and the new person is invited.
   * A document can be handed off once. Never retried automatically.
   */
  async handoff(accessCode: string, input: SignerHandoffInput): Promise<void> {
    const { document_ids, full_name, reason, email, whatsapp_phone_number } = input;
    await this.signer.post(withAccessCode(paths.handoff(), accessCode), {
      document_ids, full_name, reason, email, whatsapp_phone_number,
    });
  }

  /**
   * `POST /signers/approve` — approve the current document as a verified
   * approver, without signing it. Send `scrolled_to_end: true` only after the
   * approver reaches the end of a document that requires it. `409` when the
   * code is not an approver's or the review is no longer pending.
   */
  async approve(accessCode: string, options: { scrolled_to_end?: boolean } = {}): Promise<void> {
    const { scrolled_to_end } = options;
    assertScrolled(scrolled_to_end);
    await this.signer.post(withAccessCode(paths.approve(), accessCode),
      scrolled_to_end === undefined ? undefined : { scrolled_to_end });
  }

  /** Choose the signing page and message language before verification. Persists in this workspace. */
  async setLanguage(accessCode: string, language: Language): Promise<{ language: Language }> {
    return this.signer.put(withAccessCode(paths.language(), accessCode), { language });
  }

  /** Workspace branding for the signer, available before verification and after deletion. */
  async getTheme(accessCode: string): Promise<AccountTheme> {
    return this.signer.get<AccountTheme>(withAccessCode(paths.theme(), accessCode));
  }

  /** Download workspace branding with signer credentials only. No logo answers 404. */
  async downloadLogo(accessCode: string): Promise<Response> {
    return this.signer.rawRequest(withAccessCode(paths.logo(), accessCode));
  }

  /**
   * Send the certified copy to the original signing contact, also for closed codes.
   * Optional document_id selects another signed document of the same envelope.
   * Email is limited to once per two minutes and ten per day; WhatsApp to one resend.
   */
  async sendCertifiedCopy(accessCode: string, input: { document_id?: string } = {}): Promise<CertifiedCopyResult> {
    return this.signer.post<CertifiedCopyResult>(withAccessCode(paths.certifiedCopy(), accessCode),
      input.document_id === undefined ? undefined : { document_id: input.document_id });
  }

  /**
   * Public certified PDF download by bearer link token; optional pades selects ICP-Brasil output.
   * Expired links answer 302 as ApiError; the transport never follows redirects with credentials.
   */
  async downloadCertifiedCopy(token: string, artifact?: "pades"): Promise<Response> {
    if (typeof token !== "string" || !token.trim()) throw new ConfigurationError("A download token is required");
    return this.signer.rawRequest(`${paths.copyDownload(token)}${artifact ? `/${encodeURIComponent(artifact)}` : ""}`);
  }

  /** Request a fresh copy using an expired download token. Uses the original contact and resend limits. */
  async resendCertifiedCopy(token: string): Promise<CertifiedCopyResult> {
    if (typeof token !== "string" || !token.trim()) throw new ConfigurationError("A download token is required");
    return this.signer.post<CertifiedCopyResult>(`${paths.copyDownload(token)}/resend`);
  }

  /**
   * `GET /signers/identity-verification` — `{ can_start, status, url,
   * expires_at, completed_at }`, using only the signer access code. Start a
   * capture only when `can_start` is true. `InReview` permits signing but
   * holds certification until the account approves the identity review.
   */
  async getIdentityVerification(accessCode: string): Promise<IdentityVerification> {
    return this.signer.get<IdentityVerification>(withAccessCode(paths.identityVerification(), accessCode));
  }

  /**
   * `POST /signers/identity-verification` — request `{ consent: true }`,
   * supplied explicitly by the signer. Response: `{ id, url, expires_at }`.
   * Open the bearer URL unchanged, including its fragment; never log it or
   * persist it in browser storage. Only no session or an `Expired` session
   * may start; `Declined`/`Abandoned` require a new document and assignment.
   * The request is never retried, and restarting an expired capture is not billed again.
   */
  async startIdentityVerification(
    accessCode: string,
    input: StartIdentityVerificationInput,
  ): Promise<IdentityVerificationSession> {
    const path = withAccessCode(paths.identityVerification(), accessCode);
    if (input?.consent !== true) {
      throw new ConfigurationError("Identity verification requires the signer's explicit biometric consent");
    }
    return this.signer.post<IdentityVerificationSession>(path, { consent: input.consent });
  }

  /** `PUT /signers/accept-terms` — accept the signer terms of use. No body; resolves on success. */
  async acceptTerms(accessCode: string): Promise<void> {
    await this.signer.put<unknown>(withAccessCode(paths.acceptTerms(), accessCode));
  }

  /**
   * `PUT /signers/stop-reminders` — stop automatic reminders for this signing
   * request, or its whole envelope. Manual and deadline reminders continue.
   * Calling it again has no additional effect.
   */
  async stopReminders(accessCode: string): Promise<void> {
    await this.signer.put<unknown>(withAccessCode(paths.stopReminders(), accessCode));
  }

  /**
   * `POST /verify` — check the one-time code (Email or WhatsApp) sent to the
   * signer. Request: `{ "verification-code": string }`. Rejects with
   * {@link ApiError} `400` on a wrong code; resolves on success.
   */
  async verify(accessCode: string, verificationCode: string): Promise<void> {
    await this.signer.post<unknown>(withAccessCode(paths.verify(), accessCode), {
      "verification-code": verificationCode,
    });
  }

  /**
   * `POST /signature` — upload a signature or initials image as the raw
   * request body (`image/png` or `image/jpeg`). `type` selects the image
   * kind; `reuse`, when supplied, updates the signer's reusable-signature
   * preference. Resolves on success.
   */
  upload(
    accessCode: string,
    image: Blob | ArrayBuffer | Uint8Array,
    contentType?: string,
    reuse?: boolean,
  ): Promise<void>;
  upload(
    accessCode: string,
    type: SignatureType | undefined,
    image: Blob | ArrayBuffer | Uint8Array,
    contentType?: string,
    reuse?: boolean,
  ): Promise<void>;
  async upload(
    accessCode: string,
    ...args:
      | [Blob | ArrayBuffer | Uint8Array, string?, boolean?]
      | [SignatureType | undefined, Blob | ArrayBuffer | Uint8Array, string?, boolean?]
  ): Promise<void> {
    const hasType = typeof args[0] === "string" || args[0] === undefined;
    const type = hasType ? args[0] : undefined;
    const image = (hasType ? args[1] : args[0]) as Blob | ArrayBuffer | Uint8Array;
    const contentType = (hasType ? args[2] : args[1]) as string | undefined;
    const reuse = (hasType ? args[3] : args[2]) as boolean | undefined;
    const body = toUploadBlob(image, contentType, "image/png");
    await this.signer.request<unknown>(withAccessCode(paths.upload(), accessCode, { type, reuse }), {
      method: "POST",
      body,
      headers: { "content-type": body.type },
    });
  }

  /** `GET /signature/{signatureType}` — download a previously uploaded image as a raw `Response`. */
  async download(accessCode: string, type: SignatureType): Promise<Response> {
    return this.signer.rawRequest(withAccessCode(paths.get(type), accessCode));
  }

  /**
   * `GET /sign` — the signer-facing {@link SigningDocument} context; marks the
   * document as viewed. A `409` means the document is still being prepared;
   * retry with backoff.
   *
   * Digital-certificate signers must confirm their data and accept the terms
   * before this request (`SignersResource.confirmDataForDocument` with
   * `has_accepted_terms: true`, or {@link acceptTerms}); the query option here
   * is too late to satisfy that gate.
   */
  async signContext(
    accessCode: string,
    options: { hasAcceptedTerms?: boolean; expand?: SigningExpansion | SigningExpansion[]; document_id?: string } = {},
  ): Promise<SigningDocument> {
    return this.signer.get<SigningDocument>(
      withAccessCode(paths.sign(), accessCode, { has_accepted_terms: options.hasAcceptedTerms, expand: csv(options.expand), document_id: options.document_id }),
    );
  }

  /** `GET /signers/{signerId}/document` — the {@link SigningDocument}, compact once the code closes. */
  async currentDocument(signerId: string, accessCode: string, options: { expand?: "envelope" } = {}): Promise<SigningDocument> {
    return this.signer.get<SigningDocument>(withAccessCode(paths.signerDocument(signerId), accessCode, { expand: options.expand }));
  }

  /**
   * `GET /signers/{signerId}/documents` as the signer — the documents the
   * signer is party to, paginated via `X-Pagination-*`.
   *
   * Query sent: `status`, `method`, `envelope_id`, `search`, `tags`, `sort`, `page`,
   * `per-page`. The API ignores `tags` with a signer code. `is_readable` tells
   * whether this code can open each document now.
   */
  async listDocuments(
    signerId: string,
    accessCode: string,
    query: ListSignerDocumentsQuery = {},
  ): Promise<Page<Document>> {
    return this.signer.getPage<Document>(
      withAccessCode(paths.signerDocuments(signerId), accessCode, signerDocumentsQuery(query)),
    );
  }

  /**
   * `GET /signers/{signerId}/documents` with the client's workspace
   * credentials (API key or bearer token) instead of an access code. The
   * signer must belong to that workspace. Same query and response as
   * {@link listDocuments}.
   */
  async listDocumentsAsWorkspace(
    signerId: string,
    query: ListSignerDocumentsQuery = {},
  ): Promise<Page<Document>> {
    return this.http.getPage<Document>(withQuery(paths.signerDocuments(signerId), signerDocumentsQuery(query)));
  }

  /**
   * `GET /signers/{signerId}/documents/search` as the signer — lightweight
   * search over the signer's documents, with the filters of {@link listDocuments}.
   * A string remains accepted as shorthand for `{ search }`. Returns compact
   * {@link Document} objects.
   */
  async searchDocuments(
    signerId: string,
    accessCode: string,
    query: string | SearchSignerDocumentsQuery = {},
  ): Promise<Page<Document>> {
    return this.signer.getPage<Document>(
      withAccessCode(paths.signerDocumentsSearch(signerId), accessCode, searchDocumentsQuery(query)),
    );
  }

  /**
   * `GET /signers/{signerId}/documents/search` with the client's workspace
   * credentials instead of an access code. Same query and response as
   * {@link searchDocuments}.
   */
  async searchDocumentsAsWorkspace(
    signerId: string,
    query: string | SearchSignerDocumentsQuery = {},
  ): Promise<Page<Document>> {
    return this.http.getPage<Document>(
      withQuery(paths.signerDocumentsSearch(signerId), searchDocumentsQuery(query)),
    );
  }

  /**
   * `POST /documents/{documentId}/assignments/{assignmentId}` — submit
   * signer-filled values. Request: `[{ itemId, fieldId, pageId, value? }]`.
   * Send `scrolled_to_end: true` only after the signer reaches the end.
   * Virtual assignments require confirmed signer data first;
   * digital-certificate signers use the certificate flow instead (`400`).
   */
  async sign(
    documentId: string,
    assignmentId: string,
    accessCode: string,
    entries: SignFieldEntry[],
    options: { scrolled_to_end?: boolean } = {},
  ): Promise<void> {
    await this.signer.post<unknown>(
      signingPath(paths.submitAssignment(documentId, assignmentId), accessCode, options.scrolled_to_end),
      entries.map(({ itemId, fieldId, pageId, value }) => ({ itemId, fieldId, pageId, value })),
    );
  }

  /**
   * `PUT /documents/{documentId}/assignments/{assignmentId}/reject` — decline
   * one assignment. Request: `{ decline_reason: string }`.
   */
  async decline(
    documentId: string,
    assignmentId: string,
    accessCode: string,
    declineReason: string,
  ): Promise<void> {
    await this.signer.put<unknown>(
      withAccessCode(paths.declineAssignment(documentId, assignmentId), accessCode),
      { decline_reason: declineReason },
    );
  }

  /** `PUT /signers/documents/sign-multiple` — sign several virtual documents. Request: `{ document_ids: string[] }`. */
  async signMultiple(accessCode: string, documentIds: string[], options: { scrolled_to_end?: boolean } = {}): Promise<void> {
    await this.signer.put<unknown>(signingPath(paths.signMultiple(), accessCode, options.scrolled_to_end), {
      document_ids: documentIds,
    });
  }

  /**
   * `PUT /signers/documents/decline-multiple` — decline several documents.
   * Request: `{ document_ids: string[], decline_reason: string }`.
   */
  async declineMultiple(accessCode: string, documentIds: string[], declineReason: string): Promise<void> {
    await this.signer.put<unknown>(withAccessCode(paths.declineMultiple(), accessCode), {
      document_ids: documentIds,
      decline_reason: declineReason,
    });
  }

  /**
   * `GET /signers/{signerId}/documents/{documentId}/download/{artifactName}` —
   * download the original while signing. Other artifacts return 403.
   * Omitting the code for a legacy link yields a 302 ApiError without following the redirect.
   */
  async downloadDocument(
    signerId: string,
    documentId: string,
    artifactName: DocumentArtifactName,
    accessCode?: string,
  ): Promise<Response> {
    const path = paths.signerDownload(signerId, documentId, artifactName);
    return this.signer.rawRequest(accessCode === undefined ? path : withAccessCode(path, accessCode));
  }
}

/** The declaration is recorded on the certificate page, so only a real boolean is accepted. */
function assertScrolled(scrolled: unknown): void {
  if (scrolled !== undefined && typeof scrolled !== "boolean") {
    throw new ConfigurationError("scrolled_to_end must be a boolean");
  }
}

function signingPath(path: string, code: string, scrolled?: boolean): string {
  assertScrolled(scrolled);
  return withAccessCode(path, code, { scrolled_to_end: scrolled });
}

/** Filters shared by the signer-document list and search operations. */
function signerDocumentsQuery(query: ListSignerDocumentsQuery): Record<string, unknown> {
  return {
    status: csv(query.status), method: query.method, envelope_id: query.envelope_id, search: query.search,
    tags: csv(query.tags), sort: query.sort, ...pageQuery(query.page, query.perPage),
  };
}

/** A string is shorthand for `{ search }`. */
function searchDocumentsQuery(query: string | SearchSignerDocumentsQuery): Record<string, unknown> {
  return signerDocumentsQuery(typeof query === "string" ? { search: query } : query);
}
