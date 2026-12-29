/**
 * Templates resource — reusable document templates that can be instantiated
 * into new documents with a pre-defined set of fields and signer slots.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { csv, idempotencyHeaders, pageQuery } from "./internal.js";
import type {
  CostEstimate,
  CreateDocumentFromTemplateInput,
  Document,
  EstimateTemplateCostInput,
  IdempotencyOptions,
  Page,
  Template,
  TemplateCostSignerInput,
} from "./types.js";

const paths = {
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/templates`,
  item: (accountId: string, templateId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/templates/${encodeURIComponent(templateId)}`,
  instantiate: (accountId: string, templateId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/templates/${encodeURIComponent(templateId)}/documents`,
  estimate: (accountId: string, templateId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/templates/${encodeURIComponent(templateId)}/documents/estimate-cost`,
};

/** Query accepted by {@link TemplatesResource.list}: `search`, `status`, `tags`, `sort`, `expand`, `page`, `per-page`. */
export interface ListTemplatesQuery {
  status?: string | string[];
  search?: string;
  tags?: string | string[];
  sort?: string;
  /** Add `default_document_tags` to each template. */
  expand?: "default_document_tags";
  page?: number;
  perPage?: number;
}

/** Templates and template instantiation (`client.templates`). */
export class TemplatesResource {
  constructor(private readonly http: HttpClient) {}

  /**
   * `GET /accounts/{accountId}/templates` — the account's templates. Query
   * sent: `search`, `status`, `tags`, `sort`, `expand`, `page`, `per-page`. Response: `Page<Template>`.
   */
  async list(accountId: string, query: ListTemplatesQuery = {}): Promise<Page<Template>> {
    return this.http.getPage<Template>(
      withQuery(paths.collection(accountId), {
        search: query.search,
        status: csv(query.status),
        tags: csv(query.tags),
        sort: query.sort,
        expand: query.expand,
        ...pageQuery(query.page, query.perPage),
      }),
    );
  }

  /**
   * `GET /accounts/{accountId}/templates/{templateId}` (live, but not in the
   * published OpenAPI document) — one {@link Template}. Unlike {@link list}, the detail response
   * always includes `default_document_tags` and the full page/field/role layout.
   */
  get(accountId: string, templateId: string): Promise<Template> {
    return this.http.get<Template>(paths.item(accountId, templateId));
  }

  /**
   * `PUT /accounts/{accountId}/templates/{templateId}/team` — move a template
   * and set the team inherited by future documents. Owners can pass null to
   * make it workspace-wide. Sends `{ team_id }` and returns the updated template.
   * OAuth requires `templates:write`.
   */
  setTeam(accountId: string, templateId: string, teamId: string | null): Promise<Template> {
    return this.http.put(`${paths.item(accountId, templateId)}/team`, { team_id: teamId });
  }

  /**
   * `POST /accounts/{accountId}/templates/{templateId}/documents` — create a
   * document from a template.
   *
   * Request sent: `{ signers: [{ role_id, id?, email?, name?, whatsapp_phone_number?, verification_method?,
   * notification_methods?, embedded?, step?, sign_as? }], editor_fields?: [{ field_id, value }],
   * name?, message?, expires_at?, tags?, team_id?, require_signature_image?,
   * hide_signers?, hide_signer_count?, max_total_credits? }`. Bind every Signer role; CopyReceiver
   * bindings are optional and Editor roles use only `editor_fields`. Send a
   * signer `id` or `email`; `id` wins when both are supplied. Email reuses an
   * account signer or creates one using `name` and `whatsapp_phone_number`. A
   * keyed `editor_fields` object (deprecated) is sent as the array form.
   * Response: the new {@link Document}. Supply `options.idempotencyKey` to
   * retrieve the original document on a manual retry after a lost response;
   * the key belongs to the template and does not expire, including when its
   * document fails. A deleted document returns 404. No automatic retries.
   */
  async instantiate(
    accountId: string,
    templateId: string,
    input: CreateDocumentFromTemplateInput,
    options: IdempotencyOptions = {},
  ): Promise<Document> {
    const {
      signers, editor_fields, name, message, expires_at, tags, team_id, max_total_credits,
      require_signature_image, hide_signers, hide_signer_count,
    } = input;
    return this.http.post<Document>(paths.instantiate(accountId, templateId), {
      signers: signers.map(({ role_id, id, email, name, whatsapp_phone_number, verification_method, notification_methods, embedded, step, sign_as }) => ({
        role_id,
        id,
        email,
        name,
        whatsapp_phone_number,
        verification_method,
        notification_methods,
        embedded,
        step,
        sign_as,
      })),
      editor_fields:
        editor_fields === undefined || Array.isArray(editor_fields)
          ? editor_fields?.map(({ field_id, value }) => ({ field_id, value }))
          : Object.entries(editor_fields).map(([field_id, value]) => ({
              field_id, value: value === true ? value : String(value),
            })),
      name,
      message,
      expires_at,
      tags,
      team_id,
      max_total_credits,
      require_signature_image,
      hide_signers,
      hide_signer_count,
    }, idempotencyHeaders(options));
  }

  /**
   * `POST /accounts/{accountId}/templates/{templateId}/documents/estimate-cost`
   * — price a template instantiation without creating the document. Request:
   * `{ signers: [{ role_id, verification_method?, notification_methods?, sign_as?, step?,
   * embedded? }], hide_signers?, hide_signer_count? }` (an array is wrapped). Other creation
   * settings do not affect the price or its checks and are not sent. Response: {@link CostEstimate}.
   */
  async estimateCost(
    accountId: string,
    templateId: string,
    input: EstimateTemplateCostInput | TemplateCostSignerInput[],
  ): Promise<CostEstimate> {
    const { signers, hide_signers, hide_signer_count } = Array.isArray(input) ? { signers: input } : input;
    return this.http.post<CostEstimate>(paths.estimate(accountId, templateId), {
      signers: signers.map(({ role_id, verification_method, notification_methods, sign_as, step, embedded }) => ({
        role_id, verification_method, notification_methods, sign_as, step, embedded,
      })),
      hide_signers,
      hide_signer_count,
    });
  }
}
