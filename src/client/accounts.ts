/**
 * Accounts resource — workspace accounts (organizations): profile, theme, logo.
 *
 * An account is the top-level container every other resource is scoped to. The
 * authenticated principal (API key or bearer token) may belong to one or more
 * accounts; {@link AccountsResource.list} enumerates them.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { idempotencyHeaders, pageQuery, toUploadBlob } from "./internal.js";
import type {
  Account,
  AccountTheme,
  AccountIdentity,
  UpdateAccountIdentityInput,
  AccountLogo,
  AccountUsage,
  NotificationPolicy,
  UpdateNotificationPolicyInput,
  CreateAccountInput,
  DeleteAccountInput,
  DocumentRetention,
  DocumentRetentionSetting,
  DocumentStatsQuery,
  DocumentStatsRow,
  HiddenDocument,
  IdempotencyOptions,
  Page,
  UpdateAccountInput,
} from "./types.js";

const paths = {
  collection: () => `/accounts`,
  item: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}`,
  theme: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/theme`,
  logo: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/logo`,
  stats: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/stats`,
  retention: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/document-retention`,
};

/** Input for uploading an account logo via multipart/form-data. */
export interface UploadAccountLogoInput {
  filename: string;
  body: Blob | ArrayBuffer | Uint8Array;
  contentType?: string;
}

/** CRUD + branding for workspace accounts. */
export class AccountsResource {
  constructor(private readonly http: HttpClient) {}

  /** List the workspace accounts the authenticated principal belongs to. */
  list(): Promise<Account[]> {
    return this.http.get<Account[]>(paths.collection());
  }

  /** Create a workspace owned by the authenticated user. An idempotency key makes a manual retry return it again. */
  async create(input: CreateAccountInput, options: IdempotencyOptions = {}): Promise<Account> {
    const { name, primary_color, secondary_color, notification_sender_type } = input;
    return this.http.post<Account>(paths.collection(),
      { name, primary_color, secondary_color, notification_sender_type }, idempotencyHeaders(options));
  }

  /** Fetch a single workspace account by id. */
  async get(accountId: string, query: { expand?: "signing_features" } = {}): Promise<Account> {
    return this.http.get<Account>(withQuery(paths.item(accountId), { expand: query.expand }));
  }

  /** Read the workspace identity, including its address. Owner only, unavailable to OAuth apps. */
  getCustomer(accountId: string): Promise<AccountIdentity> {
    return this.http.get(`${paths.item(accountId)}/customer`);
  }

  /**
   * Save the workspace identity as its owner, outside OAuth. The first save requires
   * name, taxpayer_id, phone_number, email and address with line1, house_number,
   * neighborhood and postal_code. Later saves accept partial changes.
   */
  async updateCustomer(accountId: string, input: UpdateAccountIdentityInput): Promise<AccountIdentity> {
    const { name, taxpayer_id, phone_number, email, municipal_inscription, state_inscription, company, address } = input;
    const { line1, line2, house_number, neighborhood, city, state, postal_code } = address ?? {};
    return this.http.put(`${paths.item(accountId)}/customer`, {
      name, taxpayer_id, phone_number, email, municipal_inscription, state_inscription, company,
      address: address && { line1, line2, house_number, neighborhood, city, state, postal_code },
    });
  }

  /** Plan and remaining balances. Third-party OAuth applications receive 403. */
  getUsage(accountId: string): Promise<AccountUsage> {
    return this.http.get<AccountUsage>(`${paths.item(accountId)}/usage`);
  }

  /** Read the workspace policy, including whether the current member can edit it. */
  getNotificationPolicy(accountId: string): Promise<NotificationPolicy> {
    return this.http.get<NotificationPolicy>(`${paths.item(accountId)}/notification-policy`);
  }

  /** Merge owner-controlled alerts. Unknown event codes are rejected by the API. */
  async updateNotificationPolicy(accountId: string, input: UpdateNotificationPolicyInput): Promise<NotificationPolicy> {
    const { owners_receive_all, events } = input;
    return this.http.put<NotificationPolicy>(`${paths.item(accountId)}/notification-policy`, { owners_receive_all, events });
  }

  /** Update a workspace account's profile. */
  async update(accountId: string, input: UpdateAccountInput): Promise<Account> {
    const { name, primary_color, secondary_color, notification_sender_type, require_mfa } = input;
    return this.http.put<Account>(paths.item(accountId),
      { name, primary_color, secondary_color, notification_sender_type, require_mfa });
  }

  /**
   * Delete a workspace account.
   *
   * By default the API responds `400` when the workspace has an active paid
   * subscription. Pass `{ force: true }` to cancel any active paid subscription
   * automatically and delete immediately.
   */
  async remove(accountId: string, options: DeleteAccountInput = {}): Promise<void> {
    const init: RequestInit =
      options.force === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify({ force: options.force }) };
    await this.http.delete<unknown>(paths.item(accountId), init);
  }

  /** Get the account theme (branding name, colors, and logo URL). */
  getTheme(accountId: string): Promise<AccountTheme> {
    return this.http.get<AccountTheme>(paths.theme(accountId));
  }

  /** Return monthly or daily document-funnel statistics for this account. */
  async getStats(accountId: string, query: DocumentStatsQuery = {}): Promise<DocumentStatsRow[]> {
    return this.http.get<DocumentStatsRow[]>(withQuery(paths.stats(accountId), {
      granularity: query.granularity,
      month: query.month,
    }));
  }

  /** Download the account logo as an image `Response`. */
  downloadLogo(accountId: string): Promise<Response> {
    return this.http.rawRequest(paths.logo(accountId));
  }

  /** Upload or replace the account logo: PNG, JPEG or WebP. Returns the stored file's type and version. */
  async uploadLogo(accountId: string, input: UploadAccountLogoInput): Promise<AccountLogo> {
    const form = new FormData();
    const blob = toUploadBlob(input.body, input.contentType, "image/png");
    form.append("file", blob, input.filename);
    return (await this.http.request<AccountLogo>(paths.logo(accountId), { method: "POST", body: form })).data;
  }

  /** Delete the account logo. */
  async deleteLogo(accountId: string): Promise<void> {
    await this.http.delete<unknown>(paths.logo(accountId));
  }

  /**
   * `GET /accounts/{accountId}/document-retention` — `{ period }`, or a null
   * period when finished documents are kept. Owners only, on a plan with its
   * own retention period (`403 PlanRestricted` otherwise).
   */
  getDocumentRetention(accountId: string): Promise<DocumentRetentionSetting> {
    return this.http.get(paths.retention(accountId));
  }

  /**
   * `PUT /accounts/{accountId}/document-retention` — `{ period }` of `P3M`,
   * `P6M`, `P12M`, `P24M` or `P60M`; null turns retention off. Applies to
   * documents already finished: owners are emailed seven days before a document
   * is hidden, and its files and signer data are erased thirty days after that.
   * Changing the period withdraws hidings already announced.
   */
  async updateDocumentRetention(accountId: string, input: DocumentRetentionSetting): Promise<DocumentRetentionSetting> {
    const { period } = input;
    return this.http.put(paths.retention(accountId), { period });
  }

  /** `GET .../document-retention/hidden` — hidden documents not erased yet, newest first; up to 100 a page. Owners only, on any plan. */
  async listHiddenDocuments(accountId: string, query: { page?: number; perPage?: number } = {}): Promise<Page<HiddenDocument>> {
    return this.http.getPage(withQuery(`${paths.retention(accountId)}/hidden`, pageQuery(query.page, query.perPage, 100)));
  }

  /** `PUT .../document-retention/hidden/{documentId}/restore` — bring a hidden document back and keep it. `410` once its erasure started. */
  restoreHiddenDocument(accountId: string, documentId: string): Promise<DocumentRetention> {
    return this.http.put(`${paths.retention(accountId)}/hidden/${encodeURIComponent(documentId)}/restore`);
  }
}
