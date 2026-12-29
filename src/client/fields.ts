/**
 * Field-definition resource.
 *
 * Field definitions describe signer-entered values used by collect
 * assignments. The validation endpoints check values against a definition
 * using workspace credentials or a signer access code.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { idempotencyHeaders, workspaceOrSigner } from "./internal.js";
import type {
  CreateFieldInput,
  FieldDefinition,
  FieldType,
  FieldValidationResult,
  IdempotencyOptions,
  ListFieldsQuery,
  Page,
  UpdateFieldInput,
  ValidateFieldEntry,
} from "./types.js";

const paths = {
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/fields`,
  item: (accountId: string, fieldId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/fields/${encodeURIComponent(fieldId)}`,
  validate: (accountId: string, fieldId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/fields/${encodeURIComponent(fieldId)}/validate`,
  validateMultiple: (accountId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/fields/validate-multiple`,
  types: () => "/field-types",
};

/** Account-scoped field-definition endpoints. */
export class FieldsResource {
  constructor(private readonly http: HttpClient) {}

  /**
   * `POST /accounts/{accountId}/fields` — create a field definition.
   * Request sent: `{ name, type, choices?, display?, regex?, is_required?, is_active? }`. Response:
   * {@link FieldDefinition}. An idempotency key makes a manual retry return the original.
   */
  async create(accountId: string, input: CreateFieldInput, options: IdempotencyOptions = {}): Promise<FieldDefinition> {
    return this.http.post<FieldDefinition>(paths.collection(accountId), fieldBody(input), idempotencyHeaders(options));
  }

  /**
   * `GET /accounts/{accountId}/fields` — list field definitions. Query:
   * `include_inactive`, `include_standard`. Response: `Page<FieldDefinition>`.
   */
  list(accountId: string, query: ListFieldsQuery = {}): Promise<Page<FieldDefinition>> {
    return this.http.getPage<FieldDefinition>(
      withQuery(paths.collection(accountId), {
        include_inactive: query.include_inactive,
        include_standard: query.include_standard,
      }),
    );
  }

  /** `GET /accounts/{accountId}/fields/{fieldId}` — one {@link FieldDefinition}. */
  get(accountId: string, fieldId: string): Promise<FieldDefinition> {
    return this.http.get<FieldDefinition>(paths.item(accountId, fieldId));
  }

  /**
   * `PUT /accounts/{accountId}/fields/{fieldId}` — update a field definition.
   * Request sent: `{ name?, type?, choices?, display?, regex?, is_required?, is_active? }`; omitted fields are left
   * unchanged. Response: {@link FieldDefinition}.
   */
  async update(accountId: string, fieldId: string, input: UpdateFieldInput): Promise<FieldDefinition> {
    return this.http.put<FieldDefinition>(paths.item(accountId, fieldId), fieldBody(input));
  }

  /** `DELETE /accounts/{accountId}/fields/{fieldId}` — the API rejects fields already used by documents. */
  async remove(accountId: string, fieldId: string): Promise<void> {
    await this.http.delete<unknown>(paths.item(accountId, fieldId));
  }

  /**
   * `POST /accounts/{accountId}/fields/{fieldId}/validate` — validate one
   * value. Request: `{ value }`. Response:
   * `{ type, success, error_message }`.
   *
   * Pass `options.accessCode` to validate as the signer without workspace credentials.
   */
  async validate(
    accountId: string,
    fieldId: string,
    value: unknown,
    options: { accessCode?: string } = {},
  ): Promise<FieldValidationResult> {
    const { http, path } = workspaceOrSigner(this.http, paths.validate(accountId, fieldId), options);
    return http.post(path, { value });
  }

  /**
   * `POST /accounts/{accountId}/fields/validate-multiple` — validate several
   * values. Request: `[{ field_id, value }]`.
   * Response: `[{ field_id, type, success, error_message }]`. Accepts
   * `options.accessCode` like {@link validate}.
   */
  async validateMultiple(
    accountId: string,
    entries: ValidateFieldEntry[],
    options: { accessCode?: string } = {},
  ): Promise<FieldValidationResult[]> {
    const { http, path } = workspaceOrSigner(this.http, paths.validateMultiple(accountId), options);
    return http.post(path, entries.map(({ field_id, value }) => ({ field_id, value })));
  }

  /** `GET /field-types` — supported field types: `[{ type, name }]`. */
  listTypes(): Promise<FieldType[]> {
    return this.http.get<FieldType[]>(paths.types());
  }
}

function fieldBody({ name, type, choices, display, regex, is_required, is_active }: UpdateFieldInput) {
  return { name, type, choices, display, regex, is_required, is_active };
}
