/**
 * Documents resource — upload, list, fetch, download, delete.
 *
 * Documents are the core object in Assinafy: a PDF (or other supported file)
 * that has been uploaded and may pass through statuses such as
 * `metadata_ready` → `pending_signature` → `certificated`.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { ConfigurationError } from "./errors.js";
import { anonymousTransport, csv, idempotencyHeaders, pageQuery, toUploadBlob, workspaceOrSigner } from "./internal.js";
import type {
  Document,
  Signer,
  SignerDocument,
  DocumentActivity,
  DocumentArtifactName,
  DocumentRetention,
  DocumentStatus,
  DocumentVerificationResult,
  IdempotencyOptions,
  ListDocumentsQuery,
  Page,
  PublicDocument,
  RenameDocumentInput,
  SearchDocumentsQuery,
  SendPublicTokenInput,
  SendPublicTokenResult,
  UploadDocumentInput,
} from "./types.js";

interface DocumentReadOptions {
  expand?: "envelope_id" | "envelope" | Array<"envelope_id" | "envelope">;
}

/** Signed renders are available to workspace callers only. */
type RenderOptions =
  | { artifact?: "certificated"; accessCode?: never }
  | { accessCode: string; artifact?: never };

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const paths = {
  statuses: () => `/documents/statuses`,
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/documents`,
  search: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/documents/search`,
  item: (documentId: string) => `/documents/${encodeURIComponent(documentId)}`,
  download: (documentId: string, artifact: string) =>
    `/documents/${encodeURIComponent(documentId)}/download/${encodeURIComponent(artifact)}`,
  thumbnail: (documentId: string) => `/documents/${encodeURIComponent(documentId)}/thumbnail`,
  page: (documentId: string, pageId: string) =>
    `/documents/${encodeURIComponent(documentId)}/pages/${encodeURIComponent(pageId)}/download`,
  verify: (signatureHash: string) => `/documents/${encodeURIComponent(signatureHash)}/verify`,
  activities: (documentId: string) => `/documents/${encodeURIComponent(documentId)}/activities`,
  publicGet: (documentId: string) => `/public/documents/${encodeURIComponent(documentId)}`,
  sendToken: (documentId: string) =>
    `/public/documents/${encodeURIComponent(documentId)}/send-token`,
};

/** Document upload, listing, artifacts, verification and the public document routes (`client.documents`). */
export class DocumentsResource {
  private readonly anonymous: HttpClient;

  constructor(private readonly http: HttpClient) {
    this.anonymous = anonymousTransport(http);
  }

  /** `GET /documents/statuses` — `[{ code, deletable }]` for every document status. */
  statuses(): Promise<DocumentStatus[]> {
    return this.http.get<DocumentStatus[]>(paths.statuses());
  }

  /**
   * `GET /accounts/{accountId}/documents` — query `status`, `method`,
   * `search`, `envelope_id`, `tags`, `sort`, `page`, `per-page` (array filters are joined
   * with commas). Response: `Page<Document>`.
   */
  async list(accountId: string, query: ListDocumentsQuery = {}): Promise<Page<Document>> {
    return this.http.getPage<Document>(
      withQuery(paths.collection(accountId), {
        status: csv(query.status),
        envelope_id: query.envelope_id,
        method: query.method,
        search: query.search,
        tags: csv(query.tags),
        sort: query.sort,
        ...pageQuery(query.page, query.perPage),
      }),
    );
  }

  /**
   * `GET /accounts/{accountId}/documents/search` — query `search`, `status`,
   * `envelope_id`, `method`, `tags`, `expand`, `sort`, `page`, `per-page`. Returns a compact
   * document representation (no expanded assignment/pages) — cheaper than
   * {@link list} when you only need to resolve names/ids.
   * `expand: "awaiting_certification"` adds that flag to each document.
   */
  async search(accountId: string, query: SearchDocumentsQuery = {}): Promise<Page<Document>> {
    return this.http.getPage<Document>(
      withQuery(paths.search(accountId), {
        search: query.search,
        status: csv(query.status),
        envelope_id: query.envelope_id,
        method: query.method,
        tags: csv(query.tags),
        expand: query.expand,
        sort: query.sort,
        ...pageQuery(query.page, query.perPage),
      }),
    );
  }

  /** File a document under a team. Only owners may pass null. Envelope documents move together. */
  setTeam(documentId: string, teamId: string | null): Promise<Document> {
    return this.http.put(`${paths.item(documentId)}/team`, { team_id: teamId });
  }

  /** Page through every document of {@link list} lazily (50 per request by default). */
  async *iterate(accountId: string, query: ListDocumentsQuery = {}): AsyncIterableIterator<Document> {
    let page = query.page ?? 1;
    const perPage = query.perPage ?? 50;
    while (true) {
      const result = await this.list(accountId, { ...query, page, perPage });
      for (const doc of result.data) yield doc;
      if (page >= result.pagination.pageCount) return;
      page++;
    }
  }

  /**
   * `POST /accounts/{accountId}/documents` — upload a document as
   * `multipart/form-data` with `file` and optional `team_id`. Response: the new
   * {@link Document} (status `uploaded`, then `metadata_processing` →
   * `metadata_ready`).
   *
   * Assinafy accepts PDF, DOC, DOCX and ODT files up to 25 MB and 2,000 pages.
   * Supply `options.idempotencyKey` to retrieve the original document on a
   * manual retry after a lost response; the SDK never retries the upload.
   * The body can be a Blob (Browser / Bun), an ArrayBuffer, or a Uint8Array
   * (Node). For Node, prefer reading the file with `fs.readFile` and passing
   * the resulting Buffer (Buffers are Uint8Arrays).
   */
  async upload(accountId: string, input: UploadDocumentInput, options: IdempotencyOptions = {}): Promise<Document> {
    const size = input.body instanceof Blob ? input.body.size : input.body.byteLength;
    if (size > MAX_UPLOAD_BYTES) {
      throw new ConfigurationError("DocumentsResource.upload accepts files up to 25 MB");
    }
    const form = new FormData();
    const blob = toUploadBlob(input.body, input.contentType, "application/pdf");
    form.append("file", blob, input.filename);
    if (input.team_id !== undefined) form.append("team_id", input.team_id);
    // `request` rather than `post`: the body is multipart, so the runtime must
    // generate the boundary and set `content-type` itself.
    const response = await this.http.request<Document>(paths.collection(accountId), {
      method: "POST",
      body: form,
      ...idempotencyHeaders(options),
    });
    return response.data;
  }

  /** Read a signer's document with only their assignment items. */
  get(documentId: string, query: { accessCode: string }): Promise<SignerDocument>;
  /** Read a workspace document, optionally expanding its envelope ID and name. */
  get(documentId: string, query?: DocumentReadOptions): Promise<Document>;
  async get(documentId: string, query: DocumentReadOptions & { accessCode?: string } = {}): Promise<Document | SignerDocument> {
    const { http, path } = workspaceOrSigner(this.http, paths.item(documentId), query);
    return http.get(withQuery(path, { expand: csv(query.expand) }));
  }

  /**
   * `PATCH /documents/{documentId}` — request `{ name }`; response: the
   * renamed {@link Document}. Only allowed before any assignment exists (status
   * `uploaded` or `metadata_ready` with no signers); once the signature process
   * has started or the document is certificated, the name is locked. The API
   * normalizes the name (diacritics removed, unsupported characters replaced
   * with dashes).
   */
  rename(documentId: string, name: string): Promise<Document> {
    return this.http.patch<Document>(paths.item(documentId), { name } satisfies RenameDocumentInput);
  }

  /**
   * `DELETE /documents/{documentId}` — delete the document. By default an
   * assigned document is cancelled first; use `unassignedOnly` to refuse that
   * side effect with `409 DocumentAssigned`.
   */
  async remove(documentId: string, options: { unassignedOnly?: boolean } = {}): Promise<void> {
    await this.http.delete<unknown>(withQuery(paths.item(documentId), {
      unassigned_only: options.unassignedOnly,
    }));
  }

  /** `GET /documents/{documentId}/retention` — `{ deletes_on, kept }` under the workspace's retention period. Owners only, plan permitting. */
  getRetention(documentId: string): Promise<DocumentRetention> {
    return this.http.get(`${paths.item(documentId)}/retention`);
  }

  /** `PUT /documents/{documentId}/retention/keep` — never hide or erase this document for retention; withdraws an announced hiding. Owners only. */
  keep(documentId: string): Promise<DocumentRetention> {
    return this.http.put(`${paths.item(documentId)}/retention/keep`);
  }

  /** `PUT /documents/{documentId}/cancel` — cancel an open document and return its final state. */
  cancel(documentId: string): Promise<Document> {
    return this.http.put<Document>(`${paths.item(documentId)}/cancel`);
  }

  /**
   * `GET /documents/{documentId}/download/{artifactName}` — download an
   * artifact: `original`, `certificated`, `certificate-page`, `pades` or `bundle`.
   * With `options.accessCode` only `original` is available.
   * Returns a `Response` so callers can stream, buffer, or pipe as they like.
   */
  async download(documentId: string, artifactName: DocumentArtifactName, options: { accessCode?: string } = {}): Promise<Response> {
    const { http, path } = workspaceOrSigner(this.http, paths.download(documentId, artifactName), options);
    return http.rawRequest(path);
  }

  /** `GET /documents/{documentId}/thumbnail` — raw image; `artifact: "certificated"` renders the signed version. */
  async thumbnail(documentId: string, query: RenderOptions = {}): Promise<Response> {
    const { http, path } = workspaceOrSigner(this.http, paths.thumbnail(documentId), query);
    return http.rawRequest(withQuery(path, { artifact: query.artifact }));
  }

  /** `GET /documents/{documentId}/pages/{pageId}/download` — raw page image; signed rendering requires `artifact: "certificated"`. */
  async downloadPage(documentId: string, pageId: string, query: RenderOptions = {}): Promise<Response> {
    const { http, path } = workspaceOrSigner(this.http, paths.page(documentId, pageId), query);
    return http.rawRequest(withQuery(path, { artifact: query.artifact }));
  }

  /**
   * `GET /documents/{documentId}/activities` — one page of the activity log:
   * `[{ id, event, message, payload, origin, created_at }]` (`origin` holds the request IP).
   * Use {@link activitiesPage} to read the pagination headers too.
   */
  async activities(documentId: string, query: { sort?: string; page?: number; perPage?: number } = {}): Promise<DocumentActivity[]> {
    return (await this.activitiesPage(documentId, query)).data;
  }

  /** `GET /documents/{documentId}/activities` — activities plus pagination metadata; newest first unless `sort: "id"`. */
  async activitiesPage(documentId: string, query: { sort?: string; page?: number; perPage?: number } = {}): Promise<Page<DocumentActivity>> {
    return this.http.getPage<DocumentActivity>(withQuery(paths.activities(documentId), {
      sort: query.sort, ...pageQuery(query.page, query.perPage),
    }));
  }

  /** `GET /documents/{documentId}/watchers` — ordered contacts following the document; OAuth applications are refused. */
  listWatchers(documentId: string): Promise<Signer[]> {
    return this.http.get(`${paths.item(documentId)}/watchers`);
  }

  /**
   * `PUT /documents/{documentId}/watchers` — replace with up to ten
   * workspace contact IDs, each with email. [] clears them. Returns Signer[].
   * Watchers receive a terminal-status email without a link or file. Closed
   * documents reject changes; OAuth applications cannot manage watchers.
   */
  setWatchers(documentId: string, watcherIds: string[]): Promise<Signer[]> {
    return this.http.put(`${paths.item(documentId)}/watchers`, { watcher_ids: watcherIds });
  }

  /**
   * `GET /documents/{documentSignatureHash}/verify` — public verification.
   * Response: `{ hash, id, agreement_code, status, page_count, signer_count,
   * completed_count, completed_at, verified_at, is_valid, message }`.
   */
  verify(signatureHash: string): Promise<DocumentVerificationResult> {
    return this.anonymous.get<DocumentVerificationResult>(paths.verify(signatureHash));
  }

  /** `GET /public/documents/{documentId}` — public read of a document (used by signer UIs). */
  publicGet(documentId: string): Promise<Document | PublicDocument> {
    return this.anonymous.get<Document | PublicDocument>(paths.publicGet(documentId));
  }

  /**
   * `PUT /public/documents/{documentId}/send-token` — email a one-time access
   * token to a signer of a pending public document. Public: no credential.
   *
   * Request: `{ channel: "email", recipient: "<signer email>" }` — both
   * required; `email` is the only channel, and `recipient` must be a signer of
   * the document who has not signed yet. The deprecated `{ email }` form is
   * sent as `{ channel: "email", recipient: email }`. Response:
   * `{ document: { resource, id, name, page_count, created_by }, channel,
   * recipient }`.
   */
  async sendPublicToken(documentId: string, input: SendPublicTokenInput): Promise<SendPublicTokenResult> {
    const recipient = input && ("email" in input ? input.email : input.recipient);
    const channel = input && ("email" in input ? "email" : input.channel);
    if (channel !== "email") {
      throw new ConfigurationError('sendPublicToken supports only channel "email"');
    }
    if (typeof recipient !== "string" || recipient.trim() === "") {
      throw new ConfigurationError("sendPublicToken requires the signer's email as recipient");
    }
    return this.anonymous.put<SendPublicTokenResult>(paths.sendToken(documentId), { channel, recipient });
  }
}
