/**
 * Signer resource — represents a person who can be asked to sign a document.
 *
 * All account-scoped signer endpoints require either an API key or a bearer
 * token. The public signer-flow endpoints (self-lookup, accept-terms, post
 * signature image) are exposed via {@link SignatureResource} instead — they
 * take an unauthenticated `signer-access-code` query parameter.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { idempotencyHeaders, pageQuery, signerTransport, withAccessCode } from "./internal.js";
import type {
  CreateSignerInput,
  IdempotencyOptions,
  ListSignersQuery,
  Page,
  Signer,
  SignerSelfConfirmDataInput,
  UpdateSignerInput,
} from "./types.js";

/**
 * Build URLs for the signers resource. Kept as a small helper so the test
 * suite can verify URL shapes without going through the client.
 */
const paths = {
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/signers`,
  item: (accountId: string, signerId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/signers/${encodeURIComponent(signerId)}`,
  selfConfirmData: (documentId: string) =>
    `/documents/${encodeURIComponent(documentId)}/signers/confirm-data`,
};

/** Authenticated CRUD for signers under a specific account. */
export class SignersResource {
  /** Credential-free transport for the signer-facing confirm-data operation. */
  private readonly signer: HttpClient;

  constructor(private readonly http: HttpClient) {
    this.signer = signerTransport(http);
  }

  /**
   * `GET /accounts/{accountId}/signers` — query `search`, `sort`, `page`,
   * `per-page`. Response: `Page<Signer>` (`{ resource, id, full_name, email,
   * whatsapp_phone_number, government_id, has_accepted_terms }`).
   */
  async list(accountId: string, query: ListSignersQuery = {}): Promise<Page<Signer>> {
    return this.http.getPage<Signer>(
      withQuery(paths.collection(accountId), {
        search: query.search,
        sort: query.sort,
        ...pageQuery(query.page, query.perPage),
      }),
    );
  }

  /** Page through every signer of {@link list} lazily (50 per request by default). */
  async *iterate(accountId: string, query: ListSignersQuery = {}): AsyncIterableIterator<Signer> {
    let page = query.page ?? 1;
    const perPage = query.perPage ?? 50;
    while (true) {
      const result = await this.list(accountId, { ...query, page, perPage });
      for (const signer of result.data) yield signer;
      if (page >= result.pagination.pageCount) return;
      page++;
    }
  }

  /**
   * `POST /accounts/{accountId}/signers` — request `{ full_name, email?,
   * whatsapp_phone_number?, government_id? }`. Response: the new {@link Signer}.
   * An undeliverable email returns `400` with code `InvalidEmail`. An idempotency
   * key makes a manual retry return the original signer.
   */
  async create(accountId: string, input: CreateSignerInput, options: IdempotencyOptions = {}): Promise<Signer> {
    const { full_name, email, whatsapp_phone_number, government_id } = input;
    return this.http.post<Signer>(paths.collection(accountId),
      { full_name, email, whatsapp_phone_number, government_id }, idempotencyHeaders(options));
  }

  /** `GET /accounts/{accountId}/signers/{signerId}` — one {@link Signer}. */
  get(accountId: string, signerId: string): Promise<Signer> {
    return this.http.get<Signer>(paths.item(accountId, signerId));
  }

  /**
   * `PUT /accounts/{accountId}/signers/{signerId}` — request `{ full_name?,
   * email?, whatsapp_phone_number?, government_id?, cancel_previous_links? }`.
   * Response: the updated {@link Signer}. Null clears a contact field.
   * `cancel_previous_links: true` with a new email or number also stops the links
   * already sent that open a document without a code; resend to deliver new ones.
   */
  async update(accountId: string, signerId: string, input: UpdateSignerInput): Promise<Signer> {
    const { full_name, email, whatsapp_phone_number, government_id, cancel_previous_links } = input;
    return this.http.put<Signer>(paths.item(accountId, signerId),
      { full_name, email, whatsapp_phone_number, government_id, cancel_previous_links });
  }

  /** `DELETE /accounts/{accountId}/signers/{signerId}` — resolves on success. */
  async remove(accountId: string, signerId: string): Promise<void> {
    await this.http.delete<unknown>(paths.item(accountId, signerId));
  }

  /**
   * `PUT /documents/{documentId}/signers/confirm-data` — the signer confirms
   * or updates their data before signing, authenticated by the access code
   * alone (a missing or blank code rejects before any request).
   *
   * Request sent: `{ email?, whatsapp_phone_number?, has_accepted_terms? }`. Response: the
   * {@link Signer} (`{ resource, id, full_name, email, whatsapp_phone_number,
   * government_id, has_accepted_terms }`).
   *
   * Supply the contact for the signer's verification/notification channel.
   * `has_accepted_terms: true` accepts terms in the same request, before
   * digital-certificate signers open `signature.signContext`. Legacy
   * `full_name` and `government_id` inputs are ignored; update those through
   * the workspace signer resource.
   */
  async confirmDataForDocument(
    documentId: string,
    accessCode: string,
    input: SignerSelfConfirmDataInput,
  ): Promise<Signer> {
    const { email, whatsapp_phone_number, has_accepted_terms } = input;
    return this.signer.put<Signer>(
      withAccessCode(paths.selfConfirmData(documentId), accessCode),
      { email, whatsapp_phone_number, has_accepted_terms },
    );
  }
}
