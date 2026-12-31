# Assinafy Chat SDK API reference

This is the reference for the public surface of `@assinafy/chat-sdk`.
The REST contracts follow the official OpenAPI document at
[`https://api.assinafy.com.br/v1/docs/openapi.json`](https://api.assinafy.com.br/v1/docs/openapi.json)
and all 175 published operations are indexed in the
[API operation index](./API_COVERAGE.md).

The client exposes the API operations plus pagination helpers, deprecated
aliases, and other SDK conveniences. Every public resource method is indexed
below with its request and return type.

## Runtime and imports

Use Node.js 26 LTS for server applications and the examples in this repository.
Node.js 24 remains supported and is also verified in CI.
The focused client entry point is also suitable for modern browser runtimes that
provide `fetch`, `Blob`, `FormData`, `Headers`, `Response`, and `URLSearchParams`:

```ts
import { AssinafyClient, ApiError } from "@assinafy/chat-sdk/client";

const client = new AssinafyClient({
  apiKey: process.env.ASSINAFY_API_KEY,
  accountId: process.env.ASSINAFY_ACCOUNT_ID,
  baseUrl: "https://api.assinafy.com.br/v1",
});
```

The package root also exports chat, card, adapter, state, and client primitives,
but imports Node's cryptography module for webhook verification. Browser bundles
that only need the REST client should import `@assinafy/chat-sdk/client`.

## Conventions

### Authentication labels

| Label | Wire credential |
| --- | --- |
| `account` | Either `X-Api-Key: …` or `Authorization: Bearer …`, as declared by the operation |
| `bearer` | `Authorization: Bearer …`; the API needs a logged-in user's context |
| `signer code` | `signer-access-code=…` query parameter |
| `public` | No API credential |

`AssinafyClient` sends one configured account credential. Passing both `apiKey`
and `accessToken` throws `ConfigurationError`. Public methods use a
credential-free transport even when the client has an account credential;
signer-code methods send only the access code.

Signer access codes and URLs containing them are bearer credentials. Send them
only over HTTPS; keep them out of logs, analytics, exception messages, source
control, and third-party redirect URLs. A signer-facing web page should use a
restrictive `Referrer-Policy` such as `no-referrer`. Store an access code only
when the signing workflow requires it, protect it like an API key, and delete it
when the workflow ends.

### Unwrapped JSON, pagination, raw responses, and `void`

For JSON endpoints, the transport removes the server envelope:

```json
{
  "status": 200,
  "message": "Success",
  "data": { "id": "resource-id" }
}
```

The method returns only `{ "id": "resource-id" }`; a valid envelope with no
`data` resolves `undefined`. Paginated methods return the following SDK object,
assembled from the unwrapped array and `X-Pagination-*` headers:

```json
{
  "data": [{ "id": "resource-id" }],
  "pagination": {
    "currentPage": 1,
    "pageCount": 1,
    "perPage": 20,
    "totalCount": 1
  }
}
```

Pagination uses positive integer `page` values and `perPage` values from 1 to
50, or 100 for `accounts.listHiddenDocuments`. Promise-returning methods reject invalid arguments asynchronously, including
pagination and assignment validation. The SDK rejects values outside those bounds before transport and encodes
`perPage` as `per-page`.

Download methods return the native `Response` without parsing its body:

```ts
const response = await client.documents.download(documentId, "certificated");
const bytes = new Uint8Array(await response.arrayBuffer());
```

The body is unparsed, but transport behavior is unchanged: a non-2xx download
throws `ApiError` before a `Response` is returned.

Document artifact names have canonical completions `original`, `certificated`,
`certificate-page`, `pades`, and `bundle`; the type also accepts server-defined
strings. Thumbnails and individual pages have dedicated methods.

Methods documented as `void` consume a successful response and resolve with
`undefined`, regardless of whether the server used `200`, `202`, or `204`.

### Errors, retries, and metadata

Every non-2xx response throws `ApiError`. Its public fields are `status`, `body`,
`path`, `method`, `wwwAuthenticate`, `rateLimit` (parsed `X-Rate-Limit-Limit`,
`-Remaining` and `-Reset`, when present) and `retryAfterSeconds` (the
`Retry-After` header the API sends with `429 Too Many Requests`); signer access
codes, embed-session tokens and certified-copy download tokens in `path` are redacted. Network errors,
`408`, `425`, `429`, and selected `5xx` responses may be retried according to
`maxRetries` and `retryBaseDelayMs`, but only for safe `GET`, `HEAD`, and
`OPTIONS` requests. Mutating requests are never retried by the transport. Use
`onRateLimit` to receive parsed `X-Rate-Limit-*` metadata; observer exceptions
are ignored so they cannot change a request result. A server `Retry-After` of up
to 60 seconds replaces the client's own backoff. A longer one is not waited for:
the request throws, with the delay in `retryAfterSeconds`. Aborting `RequestInit.signal` also cancels an
active retry wait.

```ts
try {
  await client.documents.remove(documentId);
} catch (error) {
  if (error instanceof ApiError && error.status === 429) {
    // Mutating requests are not retried automatically: wait, then retry once.
    await new Promise((resolve) => setTimeout(resolve, (error.retryAfterSeconds ?? 1) * 1000));
    await client.documents.remove(documentId);
  } else {
    throw error;
  }
}
```

| Error class | Added fields / use |
| --- | --- |
| `AssinafyError` | Base class for SDK-defined errors |
| `ConfigurationError` | Invalid client URL, credential combination, transport setting, or request option; `code` identifies documented, branchable request errors |
| `ApiError` | `status`, parsed `body`, redacted `path`, and uppercase `method` |
| `OAuthError` | Extends `ApiError`; `error`, `errorDescription`, and optional `scope` |
| `NotImplementedError` | Unsupported adapter `adapter` and `operation` |
| `WebhookSignatureError` | Invalid or stale webhook signature |

For a typical API failure, `ApiError.body` preserves the server's complete error
envelope rather than unwrapping it:

```json
{
  "status": 400,
  "message": "The request payload is invalid",
  "data": null
}
```

Non-JSON error bodies are exposed as text; an unreadable body is `undefined`.
A `400` about a field also lists it in `errors`, each entry with `field`, `code`
(`Required`, `UnknownField`, `Invalid` or a contract code) and `message`.

Branch on `body.code`, never on `message`, which is translated and may change:

| Status | `code` | What to do |
| --- | --- | --- |
| 400 | `SignerDataUnconfirmed` | Confirm the signer's data with `signers.confirmDataForDocument`, then retry |
| 400 | `EmailVerificationRequired`, `WhatsappVerificationRequired` | The signer enters their code first (`signature.verify`) |
| 400 | `IdentityVerificationRequired` | The signer's identity check is not approved yet |
| 400 | `DigitalCertificateRequired` | Send the certificate signer to the signing page |
| 400 | `TermsNotAccepted` | Call `signature.acceptTerms` first |
| 400 | `SignatureImageInvalid`, `SignatureImageBlank` | Upload another PNG or JPEG |
| 400 | `SignatureMissing`, `InitialsMissing` | The signer creates the image with `signature.upload`, then retries |
| 400 | `ScrollToEndRequired` | The signer or approver reaches the end of the document first |
| 400 | `InsufficientDocuments`, `InsufficientCredits` | Buy documents or credits; do not retry |
| 400 | `InvalidEmail` | Ask for another address |
| 403 | `PlanRestricted`, `FreePlanSignerLimit` | Upgrade the plan or use fewer signers; do not retry |
| 403 | `FreeWorkspaceLimit` | The owner has no free workspace left to create; do not retry |
| 403 | `InsufficientScope` | Ask for consent again with the scope named in `wwwAuthenticate` |
| 403 | `InactiveWorkspaceMember`, `UserInactive` | The member or user was deactivated |
| 409 | `DocumentNotReady` | Still being prepared, reviewed or certificated: read its status |
| 409 | `DocumentClosed`, `EnvelopeClosed` | Finished; do not retry |
| 409 | `DocumentAssigned` | A guarded deletion found an assignment; nothing was deleted |
| 409 | `EnvelopeOpen` | Cancel the envelope first |
| 409 | `CreditCeilingExceeded` | Nothing was charged; estimate again |
| 409 | `IdempotencyKeyInUse` | The first request is still running; retry in a moment |
| 409 | `TagInUse` | Detach the tag or pass `force` |
| 409 | `ContractChanged` | Read the contract again |
| 409 | `OwnerMfaRequired` | Enable MFA on the owner's account first |
| 429 | `FreePlanEmailLimit` | Wait for `retryAfterSeconds` |
| 429 | `FreePlanEmailLimitExceeded` | Send to fewer signers at a time; do not retry |

### Idempotent creation

These methods accept a last argument `{ idempotencyKey }`, sent as the
`Idempotency-Key` header: `accounts.create`, `documents.upload`,
`fields.create`, `signers.create`, `tags.create`, `teams.create`,
`assignments.create`, `envelopes.create` and `templates.instantiate`.

```ts
const idempotencyKey = crypto.randomUUID(); // store it with the operation
const document = await client.documents.upload(accountId, input, { idempotencyKey });
```

Use a new value for each thing you mean to create. When a response is lost,
repeating the call with the same key returns what the first request created, as
it stands now, whatever the new body says. It sends and charges nothing again.
A key is case-sensitive and an empty one counts as none. `409 IdempotencyKeyInUse`
means the first request is still running; `404` means the original was deleted.
An assignment key belongs to its document. The SDK never repeats a creation itself.

## Resource method index

Each row links its request and unwrapped SDK response to a complete representative
payload below. “Path/query only” means there is no HTTP request body. Identifiers
such as `accountId`, `documentId`, `assignmentId`, `signerId`, and `fieldId` are
method arguments substituted into the displayed path.

All resource classes are exported for advanced composition and accept a single
`HttpClient` constructor argument. Most applications should use the instances
created by `AssinafyClient`.

### Accounts

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="accounts-list"></a>`accounts.list()` | `GET /accounts` | account | path/query only | [`Account[]`](#account-response) |
| <a id="accounts-create"></a>`accounts.create(input, options?)` | `POST /accounts` | account | [`CreateAccountInput`](#create-account-request) | [`Account`](#account-response) |
| <a id="accounts-get"></a>`accounts.get(accountId, query?)` | `GET /accounts/{accountId}` | account | optional [`expand: "signing_features"`](#workspace-features-and-usage) query | [`Account`](#account-response) |
| <a id="accounts-update"></a>`accounts.update(accountId, input)` | `PUT /accounts/{accountId}` | account | [`UpdateAccountInput`](#update-account-request) | [`Account`](#account-response) |
| <a id="accounts-remove"></a>`accounts.remove(accountId, options?)` | `DELETE /accounts/{accountId}` | account | [`DeleteAccountInput`](#delete-account-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="accounts-get-theme"></a>`accounts.getTheme(accountId)` | `GET /accounts/{accountId}/theme` | account | path/query only | [`AccountTheme`](#account-theme-response) |
| <a id="accounts-get-stats"></a>`accounts.getStats(accountId, query?)` | `GET /accounts/{accountId}/stats` | account | [`DocumentStatsQuery`](#document-stats-query) | [`DocumentStatsRow[]`](#document-stats-response) |
| <a id="accounts-download-logo"></a>`accounts.downloadLogo(accountId)` | `GET /accounts/{accountId}/logo` | account | path/query only | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="accounts-upload-logo"></a>`accounts.uploadLogo(accountId, input)` | `POST /accounts/{accountId}/logo` | account | [`multipart/form-data`](#logo-upload-request) | [`AccountLogo`](#logo-upload-response) |
| <a id="accounts-delete-logo"></a>`accounts.deleteLogo(accountId)` | `DELETE /accounts/{accountId}/logo` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="accounts-get-document-retention"></a>`accounts.getDocumentRetention(accountId)` | `GET /accounts/{accountId}/document-retention` | account, owner only, no OAuth | path/query only | [`DocumentRetentionSetting`](#document-retention) |
| <a id="accounts-update-document-retention"></a>`accounts.updateDocumentRetention(accountId, input)` | `PUT /accounts/{accountId}/document-retention` | account, owner only, no OAuth | [`DocumentRetentionSetting`](#document-retention) | [`DocumentRetentionSetting`](#document-retention) |
| <a id="accounts-list-hidden-documents"></a>`accounts.listHiddenDocuments(accountId, query?)` | `GET /accounts/{accountId}/document-retention/hidden` | account, owner only, no OAuth | optional `page`, `perPage` (1–100) | [`Page<HiddenDocument>`](#hidden-documents) |
| <a id="accounts-restore-hidden-document"></a>`accounts.restoreHiddenDocument(accountId, documentId)` | `PUT /accounts/{accountId}/document-retention/hidden/{documentId}/restore` | account, owner only, no OAuth | path/query only | [`DocumentRetention`](#document-retention) |

### Authentication

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="auth-login"></a>`auth.login(input)` | `POST /login` | public | [`LoginInput`](#login-request) | [`LoginResponse \| MfaChallenge`](#login-response) |
| <a id="auth-verify-mfa"></a>`auth.verifyMfa(input)` | `POST /authentication/mfa/verify` | public | [`VerifyMfaInput`](#mfa-verify-request) | [`LoginResponse`](#login-response) |
| <a id="auth-social-login"></a>`auth.socialLogin(input)` | `POST /authentication/social-login` | public | [`SocialLoginInput`](#social-login-request) | [`LoginResponse`](#login-response) |
| <a id="auth-link-social-login"></a>`auth.linkSocialLogin(input)` | `POST /auth/link-social-login` | account | [`LinkSocialLoginInput`](#link-social-login-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="auth-get-api-key"></a>`auth.getApiKey()` | `GET /users/api-keys` | account | path/query only | [`ApiKeyRecord \| null`](#api-key-response) |
| <a id="auth-list-api-keys"></a>`auth.listApiKeys()` | SDK convenience over `GET /users/api-keys` | account | path/query only | [`ApiKeyRecord[]`](#api-key-response) |
| <a id="auth-delete-api-key"></a>`auth.deleteApiKey()` | `DELETE /users/api-keys` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="auth-revoke-api-keys"></a>`auth.revokeApiKeys()` | deprecated alias of `deleteApiKey()` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="auth-change-password"></a>`auth.changePassword(input)` | `PUT /authentication/change-password` | account | [`ChangePasswordInput`](#change-password-request) | [`EmailResult & { access_token? }`](#email-result-response) |
| <a id="auth-request-password-reset"></a>`auth.requestPasswordReset(input)` | `PUT /authentication/request-password-reset` | public | [`RequestPasswordResetInput`](#password-reset-requests) | [`EmailResult`](#email-result-response) |
| <a id="auth-reset-password"></a>`auth.resetPassword(input)` | `PUT /authentication/reset-password` | public | [`ResetPasswordInput`](#password-reset-requests) | [`EmailResult`](#email-result-response) |
| <a id="auth-list-mfa-methods"></a>`auth.listMfaMethods()` | `GET /users/self/mfa` | account | path/query only | [`MfaMethods`](#mfa-methods-response) |
| <a id="auth-start-totp"></a>`auth.startTotp(label?)` | `POST /users/self/mfa/totp` | account | [`{ label? }`](#totp-enrollment) | [`TotpEnrollment`](#totp-enrollment) |
| <a id="auth-confirm-totp"></a>`auth.confirmTotp(input)` | `PUT /users/self/mfa/totp/confirm` | account | [`ConfirmTotpInput`](#totp-confirmation) | [`RecoveryCodes`](#totp-confirmation) |
| <a id="auth-regenerate-recovery-codes"></a>`auth.regenerateRecoveryCodes(proof)` | `POST /users/self/mfa/recovery-codes` | account | [`MfaReauthInput`](#mfa-re-authentication) | [`RecoveryCodes`](#totp-confirmation) |
| <a id="auth-delete-mfa-method"></a>`auth.deleteMfaMethod(methodId, proof)` | `DELETE /users/self/mfa/{methodId}` | account | [`MfaReauthInput`](#mfa-re-authentication) | [`{ is_mfa_enabled }`](#mfa-re-authentication) |

The documented social-login provider is `google`.

The current OpenAPI document publishes `login` and the three password routes.
The remaining authentication methods in this table are live compatibility
routes and are listed separately in the operation index.

When the user has two-factor authentication, `login` resolves to an
[`MfaChallenge`](#login-response) instead of a session; narrow with
`"mfa_token" in result` and call `verifyMfa` within five minutes. The MFA
enrollment methods act on the authenticated user, so they need a user's bearer
token or API key, never an OAuth application's token.

**Migrating to 2.4.0.** `login` is typed `LoginResponse | MfaChallenge`; narrow
before reading `access_token`.

**Migrating to 2.4.1.** Signer-facing methods reject a missing or blank access
code and no longer attach the client's API key or bearer token; read a signer's
documents with workspace credentials through
`signature.listDocumentsAsWorkspace`/`searchDocumentsAsWorkspace`.
`documents.sendPublicToken` requires `{ channel: "email", recipient }`.
See [signer document access](#signer-document-access) for field validation credentials.

### OAuth

For applications that act inside **other people's** workspaces. Automating your
own workspace needs none of this — keep using an API key.

The token, revocation and userinfo endpoints answer with a flat JSON object
rather than the API's `{ status, message, data }` envelope, so standard OAuth
libraries work unchanged. A failure carries `{ error, error_description }` and
reaches the caller as `OAuthError`, a subclass of `ApiError` that adds `error`,
`errorDescription`, and — for an `insufficient_scope` challenge — `scope`.

`createAuthorizationUrl` and `readAuthorizationCallback` add no HTTP operation
of their own: the first builds the consent URL the browser is sent to, the
second validates the redirect the browser comes back on.

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="oauth-get-protected-resource-metadata"></a>`oauth.getProtectedResourceMetadata()` | `GET /.well-known/oauth-protected-resource` | public | path/query only | [`OAuthProtectedResourceMetadata`](#protected-resource-metadata-response) |
| <a id="oauth-get-authorization-server-metadata"></a>`oauth.getAuthorizationServerMetadata(issuer?)` | `GET {issuer}/.well-known/oauth-authorization-server` | public | path/query only | [`OAuthAuthorizationServerMetadata`](#authorization-server-metadata-response) |
| <a id="oauth-create-authorization-url"></a>`oauth.createAuthorizationUrl(options)` | builds `GET {authorization_endpoint}` | public | [`CreateAuthorizationUrlOptions`](#authorization-url-options) | [`OAuthAuthorizationRequest`](#authorization-request-result) |
| <a id="oauth-read-authorization-callback"></a>`oauth.readAuthorizationCallback(params, expected)` | validates your own redirect | public | [`AuthorizationCallbackParams`](#authorization-callback-parameters) | [`OAuthAuthorizationCallback`](#authorization-callback-result) |
| <a id="oauth-exchange-code"></a>`oauth.exchangeCode(options)` | `POST /oauth/token` | public | [`authorization_code` body](#token-exchange-request) | [`OAuthTokenResponse`](#token-response) |
| <a id="oauth-refresh-token"></a>`oauth.refreshToken(options)` | `POST /oauth/token` | public | [`refresh_token` body](#token-refresh-request) | [`OAuthTokenResponse`](#token-response) |
| <a id="oauth-revoke-token"></a>`oauth.revokeToken(options)` | `POST /oauth/revoke` | public | [revocation body](#token-revocation-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="oauth-get-user-info"></a>`oauth.getUserInfo(accessToken?)` | `GET /oauth/userinfo` | bearer | path/query only | [`OAuthUserInfo`](#userinfo-response) |

`getUserInfo` rejects an explicitly blank token with `ConfigurationError`; omitting
it uses the configured credential.

An access token belongs to exactly one workspace and lives one hour. Refresh
tokens rotate on every use, and replaying a retired one ends the connection. A
refresh token is valid for 30 days and every refresh returns a new one with a
fresh 30 days, so the connection only expires after 30 days without a refresh.

**Migrating to 2.3.0.** `readAuthorizationCallback` refuses a callback without
`iss`, `?error=` returns included, with `OAuthError` `invalid_request`; when the
object passed has no `issuer`, `iss` must be `https://auth.assinafy.com.br`.
Store the whole [authorization request](#authorization-request-result) and pass
it back, not only its `state`. `refreshToken` raises `OAuthError`
`invalid_grant` for a `2xx` without a new `refresh_token`.

### Users

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="users-get-current"></a>`users.getCurrent()` | `GET /users/self` | account | path/query only | [`AuthenticatedUser`](#authenticated-user-response) |
| <a id="users-get-stats"></a>`users.getStats(query?)` | `GET /users/self/stats` | account | [`DocumentStatsQuery`](#document-stats-query) | [`DocumentStatsRow[]`](#document-stats-response) |
| <a id="users-get-notification-preferences"></a>`users.getNotificationPreferences()` | `GET /users/self/notification-preferences` | account | path/query only | [`NotificationPreferences`](#notification-preferences) |
| <a id="users-update-notification-preferences"></a>`users.updateNotificationPreferences(preferences)` | `PUT /users/self/notification-preferences` | account | [`UpdateNotificationPreferences`](#notification-preferences) | [`NotificationPreferences`](#notification-preferences) |

### Signers

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="signers-list"></a>`signers.list(accountId, query?)` | `GET /accounts/{accountId}/signers` | account | [`ListSignersQuery`](#signer-list-query) | [`Page<Signer>`](#signer-response) |
| <a id="signers-iterate"></a>`signers.iterate(accountId, query?)` | SDK paginator over signer list | account | [`ListSignersQuery`](#signer-list-query) | `AsyncIterableIterator<Signer>`; each item is [`Signer`](#signer-response) |
| <a id="signers-create"></a>`signers.create(accountId, input, options?)` | `POST /accounts/{accountId}/signers` | account | [`CreateSignerInput`](#create-signer-request) | [`Signer`](#signer-response) |
| <a id="signers-get"></a>`signers.get(accountId, signerId)` | `GET /accounts/{accountId}/signers/{signerId}` | account | path/query only | [`Signer`](#signer-response) |
| <a id="signers-update"></a>`signers.update(accountId, signerId, input)` | `PUT /accounts/{accountId}/signers/{signerId}` | account | [`UpdateSignerInput`](#update-signer-request) | [`Signer`](#signer-response) |
| <a id="signers-remove"></a>`signers.remove(accountId, signerId)` | `DELETE /accounts/{accountId}/signers/{signerId}` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signers-confirm-data-for-document"></a>`signers.confirmDataForDocument(documentId, accessCode, input)` | `PUT /documents/{documentId}/signers/confirm-data` | signer code | [`SignerSelfConfirmDataInput`](#confirm-signer-data-request) | [`Signer`](#signer-response) |

### Contracts

Contract state is independent of document signing. Reads need OAuth
`documents:read`; writes need `documents:write` and contract tracking on the plan.

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="contracts-list"></a>`contracts.list(accountId, query?)` | `GET /accounts/{accountId}/contracts` | account | [Contract list query](#contract-list-query) | [`Page<DocumentContract>`](#contract-list-response) |
| <a id="contracts-get"></a>`contracts.get(accountId, documentId)` | `GET /accounts/{accountId}/documents/{documentId}/contract` | account | path/query only | [`DocumentContract \| DocumentContractAmendment`](#contract-response) |
| <a id="contracts-update"></a>`contracts.update(accountId, documentId, input)` | `PUT /accounts/{accountId}/documents/{documentId}/contract` | account | [Contract update request](#contract-update-request) | [`DocumentContract \| DocumentContractAmendment`](#contract-response) |
| <a id="contracts-related"></a>`contracts.related(accountId, documentId, query?)` | `GET /accounts/{accountId}/documents/{documentId}/contract/related` | account | optional [`expand: "document"`](#document-expansions-renders-and-guarded-creation) query | [`DocumentContract`](#contract-response) |
| <a id="contracts-renew"></a>`contracts.renew(accountId, documentId, input)` | `POST /accounts/{accountId}/documents/{documentId}/contract/renew` | account | [Contract renewal request](#contract-renewal-request) | [`DocumentContract`](#contract-renewal-response) |
| <a id="contracts-terminate"></a>`contracts.terminate(accountId, documentId, input?)` | `POST /accounts/{accountId}/documents/{documentId}/contract/terminate` | account | [Contract termination request](#contract-termination-request) | [`DocumentContract`](#contract-termination-response) |

### Documents

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="documents-statuses"></a>`documents.statuses()` | `GET /documents/statuses` | account | path/query only | [`DocumentStatus[]`](#document-status-response) |
| <a id="documents-list"></a>`documents.list(accountId, query?)` | `GET /accounts/{accountId}/documents` | account | [`ListDocumentsQuery`](#document-list-query) | [`Page<Document>`](#document-response) |
| <a id="documents-search"></a>`documents.search(accountId, query?)` | `GET /accounts/{accountId}/documents/search` | account | [`SearchDocumentsQuery`](#document-search-query) | [`Page<Document>`](#document-response) |
| <a id="documents-iterate"></a>`documents.iterate(accountId, query?)` | SDK paginator over document list | account | [`ListDocumentsQuery`](#document-list-query) | `AsyncIterableIterator<Document>`; each item is [`Document`](#document-response) |
| <a id="documents-upload"></a>`documents.upload(accountId, input, options?)` | `POST /accounts/{accountId}/documents` | account | [`multipart/form-data`](#document-upload-request) | [`Document`](#document-response) |
| <a id="documents-get"></a>`documents.get(documentId, query?)` | `GET /documents/{documentId}` | account or [signer code](#signer-document-access) | optional [`expand`](#document-expansions-renders-and-guarded-creation) query | [`Document`](#document-response) or [`SignerDocument`](#signer-document-access) |
| <a id="documents-rename"></a>`documents.rename(documentId, name)` | `PATCH /documents/{documentId}` | account | [`{ name }`](#rename-document-request) | [`Document`](#document-response) |
| <a id="documents-remove"></a>`documents.remove(documentId, options?)` | `DELETE /documents/{documentId}` | account | optional [`unassignedOnly`](#document-deletion-request) query | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="documents-cancel"></a>`documents.cancel(documentId)` | `PUT /documents/{documentId}/cancel` | account | path/query only | [`Document`](#document-response) |
| <a id="documents-download"></a>`documents.download(documentId, artifactName, options?)` | `GET /documents/{documentId}/download/{artifactName}` | account or [signer code](#signer-document-access) | optional `accessCode` | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="documents-thumbnail"></a>`documents.thumbnail(documentId, query?)` | `GET /documents/{documentId}/thumbnail` | account or [signer code](#signer-document-access) | optional [`artifact: "certificated"`](#document-expansions-renders-and-guarded-creation) query | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="documents-download-page"></a>`documents.downloadPage(documentId, pageId, query?)` | `GET /documents/{documentId}/pages/{pageId}/download` | account or [signer code](#signer-document-access) | optional [`artifact: "certificated"`](#document-expansions-renders-and-guarded-creation) query | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="documents-activities"></a>`documents.activities(documentId, query?)` | `GET /documents/{documentId}/activities` | account | `{ sort?, page?, perPage? }` | [`DocumentActivity[]`](#document-activity-response) |
| <a id="documents-activities-page"></a>`documents.activitiesPage(documentId, query?)` | `GET /documents/{documentId}/activities` | account | `{ sort?, page?, perPage? }` | `Page<DocumentActivity>`; same activity payload with pagination |
| <a id="documents-verify"></a>`documents.verify(signatureHash)` | `GET /documents/{documentSignatureHash}/verify` | public | path/query only | [`DocumentVerificationResult`](#document-verification-response) |
| <a id="documents-get-retention"></a>`documents.getRetention(documentId)` | `GET /documents/{documentId}/retention` | account, owner only, no OAuth | path/query only | [`DocumentRetention`](#document-retention) |
| <a id="documents-keep"></a>`documents.keep(documentId)` | `PUT /documents/{documentId}/retention/keep` | account, owner only, no OAuth | path/query only | [`DocumentRetention`](#document-retention) |
| <a id="documents-public-get"></a>`documents.publicGet(documentId)` | `GET /public/documents/{documentId}` | public | path/query only | [`Document \| PublicDocument`](#public-document-response) |
| <a id="documents-send-public-token"></a>`documents.sendPublicToken(documentId, input)` | `PUT /public/documents/{documentId}/send-token` | public | [`SendPublicTokenInput`](#send-public-token-request) | [`SendPublicTokenResult`](#send-public-token-response) |

### Tags

Attach tags to documents by **name**; detach them by ID.

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="tags-list"></a>`tags.list(accountId, query?)` | `GET /accounts/{accountId}/tags` | account | [`ListTagsQuery`](#tag-list-query) | [`Page<Tag>`](#tag-response) |
| <a id="tags-create"></a>`tags.create(accountId, input, options?)` | `POST /accounts/{accountId}/tags` | account | [`CreateTagInput`](#create-tag-request) | [`Tag`](#tag-response) |
| <a id="tags-update"></a>`tags.update(accountId, tagId, input)` | `PUT /accounts/{accountId}/tags/{tagId}` | account | [`UpdateTagInput`](#update-tag-request) | [`Tag`](#tag-response) |
| <a id="tags-remove"></a>`tags.remove(accountId, tagId, options?)` | `DELETE /accounts/{accountId}/tags/{tagId}` | account | query [`force`](#delete-tag-request) | [`DeleteTagResult`](#tag-mutation-responses) |
| <a id="tags-list-for-document"></a>`tags.listForDocument(accountId, documentId, query?)` | `GET /accounts/{accountId}/documents/{documentId}/tags` | account | optional [`expand`](#tag-list-query) | [`Tag[]`](#tag-response) |
| <a id="tags-set-for-document"></a>`tags.setForDocument(accountId, documentId, tagNames)` | `PUT /accounts/{accountId}/documents/{documentId}/tags` | account | [`{ tags: tagNames }`](#document-tags-request) | [`Tag[]`](#tag-response) |
| <a id="tags-add-to-document"></a>`tags.addToDocument(accountId, documentId, tagNames)` | `POST /accounts/{accountId}/documents/{documentId}/tags` | account | [`{ tags: tagNames }`](#document-tags-request) | [`Tag[]`](#tag-response) |
| <a id="tags-remove-from-document"></a>`tags.removeFromDocument(accountId, documentId, tagId)` | `DELETE /accounts/{accountId}/documents/{documentId}/tags/{tagId}` | account | path/query only | [`DetachTagResult`](#tag-mutation-responses) |

### Templates

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="templates-list"></a>`templates.list(accountId, query?)` | `GET /accounts/{accountId}/templates` | account | [`ListTemplatesQuery`](#template-list-query) | [`Page<Template>`](#template-response) |
| <a id="templates-set-team"></a>`templates.setTeam(accountId, templateId, teamId)` | `PUT /accounts/{accountId}/templates/{templateId}/team` | account, OAuth `templates:write` | [Destination](#filing-documents-and-envelopes) | [`Template`](#template-response) |
| <a id="templates-get"></a>`templates.get(accountId, templateId)` | `GET /accounts/{accountId}/templates/{templateId}` (not in the published document — see [note](./API_COVERAGE.md#operation-outside-the-published-openapi-document)) | account | path/query only | [`Template`](#template-response) |
| <a id="templates-instantiate"></a>`templates.instantiate(accountId, templateId, input, options?)` | `POST /accounts/{accountId}/templates/{templateId}/documents` | account | [`CreateDocumentFromTemplateInput`](#instantiate-template-request) | [`Document`](#document-response) |
| <a id="templates-estimate-cost"></a>`templates.estimateCost(accountId, templateId, input)` | `POST /accounts/{accountId}/templates/{templateId}/documents/estimate-cost` | account | [`EstimateTemplateCostInput`](#estimate-template-cost-request) | [`CostEstimate`](#cost-estimate-response) |

### Assignments

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="assignments-list"></a>`assignments.list(query?)` | `GET /assignments` | account | [`ListAssignmentsQuery`](#assignment-list-query) | [`Page<Assignment>`](#assignment-response) |
| <a id="assignments-create"></a>`assignments.create(documentId, input, options?)` | `POST /documents/{documentId}/assignments` | account | [`CreateAssignmentInput`](#create-assignment-request) | [`Assignment`](#assignment-response) |
| <a id="assignments-estimate-cost"></a>`assignments.estimateCost(documentId, input)` | `POST /documents/{documentId}/assignments/estimate-cost` | account | [`EstimateAssignmentCostInput`](#estimate-assignment-cost-request) | [`CostEstimate`](#cost-estimate-response) |
| <a id="assignments-resend-to-signer"></a>`assignments.resendToSigner(documentId, assignmentId, signerId)` | `PUT /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/resend` | account | path/query only | [`ResendNotificationResult`](#resend-response) |
| <a id="assignments-estimate-resend-cost"></a>`assignments.estimateResendCost(documentId, assignmentId, signerId)` | `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/estimate-resend-cost` | account | path/query only | [`ResendCostEstimate`](#resend-cost-estimate-response) |
| <a id="assignments-reset-expiration"></a>`assignments.resetExpiration(documentId, assignmentId, expiresAt)` | `PUT /documents/{documentId}/assignments/{assignmentId}/reset-expiration` | account | [`{ expires_at }`](#reset-expiration-request) | [`Assignment`](#assignment-response) |
| <a id="assignments-sign"></a>`assignments.sign(documentId, assignmentId, accessCode, entries, options?)` | alias of `signature.sign()` | signer code | [`SignFieldEntry[]`](#sign-assignment-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="assignments-decline"></a>`assignments.decline(documentId, assignmentId, accessCode, declineReason)` | alias of `signature.decline()` | signer code | [`{ decline_reason }`](#decline-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="assignments-whatsapp-notifications"></a>`assignments.whatsappNotifications(documentId, assignmentId)` | `GET /documents/{documentId}/assignments/{assignmentId}/whatsapp-notifications` | account | path/query only | [`WhatsAppNotification[]`](#whatsapp-notification-response) |
| <a id="assignments-get-signer-identity-review"></a>`assignments.getSignerIdentityReview(documentId, assignmentId, signerId)` | `GET /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification` | account | path/query only | [`SignerIdentityReview`](#signer-identity-review-response) |
| <a id="assignments-download-signer-identity-review-image"></a>`assignments.downloadSignerIdentityReviewImage(documentId, assignmentId, signerId, name)` | `GET /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/images/{name}` | account | [`IdentityReviewImage`](#identity-review-image-request) | [`Response`](#identity-review-image-request) |
| <a id="assignments-review-signer-identity"></a>`assignments.reviewSignerIdentity(documentId, assignmentId, signerId, input)` | `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/review` | account | [`ReviewSignerIdentityInput`](#identity-review-decision-request) | [`SignerIdentityReview`](#signer-identity-review-response) |
| <a id="assignments-preview-signer-replacement"></a>`assignments.previewSignerReplacement(documentId, signerId)` | `GET /documents/{documentId}/signers/{signerId}/replacement` | account, sender only, no OAuth | path/query only | [`SignerReplacementPreview`](#signer-replacement) |
| <a id="assignments-replace-signer"></a>`assignments.replaceSigner(documentId, signerId, input)` | `POST /documents/{documentId}/signers/{signerId}/replacement` | account, sender only, no OAuth | [`ReplaceSignerInput`](#signer-replacement) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |

### Fields

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="fields-create"></a>`fields.create(accountId, input, options?)` | `POST /accounts/{accountId}/fields` | account | [`CreateFieldInput`](#create-field-request) | [`FieldDefinition`](#field-response) |
| <a id="fields-list"></a>`fields.list(accountId, query?)` | `GET /accounts/{accountId}/fields` | account | [`ListFieldsQuery`](#field-list-query) | [`Page<FieldDefinition>`](#field-response) |
| <a id="fields-get"></a>`fields.get(accountId, fieldId)` | `GET /accounts/{accountId}/fields/{fieldId}` | account | path/query only | [`FieldDefinition`](#field-response) |
| <a id="fields-update"></a>`fields.update(accountId, fieldId, input)` | `PUT /accounts/{accountId}/fields/{fieldId}` | account | [`UpdateFieldInput`](#update-field-request) | [`FieldDefinition`](#field-response) |
| <a id="fields-remove"></a>`fields.remove(accountId, fieldId)` | `DELETE /accounts/{accountId}/fields/{fieldId}` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="fields-validate"></a>`fields.validate(accountId, fieldId, value, options?)` | `POST /accounts/{accountId}/fields/{fieldId}/validate` | account or [signer code](#signer-document-access) | [`{ value }`](#validate-field-request) | [`FieldValidationResult`](#field-validation-response) |
| <a id="fields-validate-multiple"></a>`fields.validateMultiple(accountId, entries, options?)` | `POST /accounts/{accountId}/fields/validate-multiple` | account or [signer code](#signer-document-access) | [`ValidateFieldEntry[]`](#validate-multiple-fields-request) | [`FieldValidationResult[]`](#field-validation-response) |
| <a id="fields-list-types"></a>`fields.listTypes()` | `GET /field-types` | account | path/query only | [`FieldType[]`](#field-type-response) |

### Signer-facing signature flow

All signer-code examples use a placeholder. Treat the real value as a secret.

Methods requiring `accessCode` reject a missing or blank code with
`ConfigurationError` before sending anything, and send the code as the only
credential: the client's API key or bearer token is never attached to these
requests. To read a signer's documents with the workspace's own credentials,
use the separate `listDocumentsAsWorkspace` and `searchDocumentsAsWorkspace`
methods.

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="signature-self"></a>`signature.self(accessCode)` | `GET /signers/self` | signer code | path/query only | [`SignerSelf`](#signer-self-response) |
| <a id="signature-get-identity-verification"></a>`signature.getIdentityVerification(accessCode)` | `GET /signers/identity-verification` | signer code | path/query only | [`IdentityVerification`](#identity-verification-response) |
| <a id="signature-start-identity-verification"></a>`signature.startIdentityVerification(accessCode, input)` | `POST /signers/identity-verification` | signer code | [`StartIdentityVerificationInput`](#start-identity-verification-request) | [`IdentityVerificationSession`](#identity-verification-session-response) |
| <a id="signature-accept-terms"></a>`signature.acceptTerms(accessCode)` | `PUT /signers/accept-terms` | signer code | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-stop-reminders"></a>`signature.stopReminders(accessCode)` | `PUT /signers/stop-reminders` | signer code | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-get-workflow"></a>`signature.getWorkflow(accessCode)` | `GET /signers/workflow` | signer code | path/query only | [`SignerWorkflow`](#signer-workflow) |
| <a id="signature-handoff"></a>`signature.handoff(accessCode, input)` | `POST /signers/handoff` | signer code | [`SignerHandoffInput`](#signer-handoff) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-approve"></a>`signature.approve(accessCode, options?)` | `POST /signers/approve` | signer code | [`{ scrolled_to_end? }`](#approvals) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-verify"></a>`signature.verify(accessCode, verificationCode)` | `POST /verify` | signer code | [`verification-code`](#verify-otp-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-upload"></a>`signature.upload(accessCode, image, contentType?, reuse?)` or `signature.upload(accessCode, type, image, contentType?, reuse?)` | `POST /signature` | signer code | [raw image + query](#signature-upload-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-download"></a>`signature.download(accessCode, type)` | `GET /signature/{signatureType}` | signer code | path/query only | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-sign-context"></a>`signature.signContext(accessCode, options?)` | `GET /sign` | signer code | [`hasAcceptedTerms`, `expand`, `document_id`](#sign-context-query) | [`SigningDocument`](#signer-branding-and-closed-access) |
| <a id="signature-current-document"></a>`signature.currentDocument(signerId, accessCode, options?)` | `GET /signers/{signerId}/document` | signer code | optional [`expand: "envelope"`](#signer-branding-and-closed-access) query | [`SigningDocument`](#signer-branding-and-closed-access) |
| <a id="signature-list-documents"></a>`signature.listDocuments(signerId, accessCode, query?)` | `GET /signers/{signerId}/documents` | signer code | [`ListSignerDocumentsQuery`](#document-list-query) | [`Page<Document>`](#document-response) |
| <a id="signature-list-documents-as-workspace"></a>`signature.listDocumentsAsWorkspace(signerId, query?)` | `GET /signers/{signerId}/documents` | account (the signer must belong to the workspace) | [`ListSignerDocumentsQuery`](#document-list-query) | [`Page<Document>`](#document-response) |
| <a id="signature-search-documents"></a>`signature.searchDocuments(signerId, accessCode, query?)` | `GET /signers/{signerId}/documents/search` | signer code | [`SearchSignerDocumentsQuery`](#signer-document-search-query) | [`Page<Document>`](#document-response) |
| <a id="signature-search-documents-as-workspace"></a>`signature.searchDocumentsAsWorkspace(signerId, query?)` | `GET /signers/{signerId}/documents/search` | account (the signer must belong to the workspace) | [`SearchSignerDocumentsQuery`](#signer-document-search-query) | [`Page<Document>`](#document-response) |
| <a id="signature-sign"></a>`signature.sign(documentId, assignmentId, accessCode, entries, options?)` | `POST /documents/{documentId}/assignments/{assignmentId}` | signer code | [`SignFieldEntry[]`](#sign-assignment-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-decline"></a>`signature.decline(documentId, assignmentId, accessCode, declineReason)` | `PUT /documents/{documentId}/assignments/{assignmentId}/reject` | signer code | [`{ decline_reason }`](#decline-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-sign-multiple"></a>`signature.signMultiple(accessCode, documentIds, options?)` | `PUT /signers/documents/sign-multiple` | signer code | [`{ document_ids }`](#multiple-document-action-requests) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-decline-multiple"></a>`signature.declineMultiple(accessCode, documentIds, declineReason)` | `PUT /signers/documents/decline-multiple` | signer code | [`{ document_ids, decline_reason }`](#multiple-document-action-requests) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="signature-download-document"></a>`signature.downloadDocument(signerId, documentId, artifactName, accessCode?)` | `GET /signers/{signerId}/documents/{documentId}/download/{artifactName}` | signer code | [original download](#signer-document-access) | native [`Response`](#unwrapped-json-pagination-raw-responses-and-void) |

### Webhooks

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="webhooks-get-subscription"></a>`webhooks.getSubscription(accountId)` | `GET /accounts/{accountId}/webhooks/subscriptions` | account | path/query only | [`WebhookSubscription \| null`](#webhook-subscription-response) |
| <a id="webhooks-update-subscription"></a>`webhooks.updateSubscription(accountId, input)` | `PUT /accounts/{accountId}/webhooks/subscriptions` | account | [`WebhookSubscriptionInput`](#webhook-subscription-request) | [`WebhookSubscription`](#webhook-subscription-response) |
| <a id="webhooks-inactivate"></a>`webhooks.inactivate(accountId)` | `PUT /accounts/{accountId}/webhooks/inactivate` | account | path/query only | [`WebhookSubscription`](#webhook-subscription-response) |
| <a id="webhooks-list-event-types"></a>`webhooks.listEventTypes()` | `GET /webhooks/event-types` | account | path/query only | [`WebhookEventTypeInfo[]`](#webhook-event-type-response) |
| <a id="webhooks-list-dispatches"></a>`webhooks.listDispatches(accountId, query?)` | `GET /accounts/{accountId}/webhooks` | account | [`ListWebhookDispatchesQuery`](#webhook-dispatch-list-query) | [`Page<WebhookDispatch>`](#webhook-dispatch-response) |
| <a id="webhooks-retry-dispatch"></a>`webhooks.retryDispatch(accountId, dispatchId)` | `POST /accounts/{accountId}/webhooks/{historyId}/retry` | account | path/query only | [`WebhookDispatch`](#webhook-dispatch-response) |
| <a id="webhooks-list-endpoints"></a>`webhooks.listEndpoints(accountId, query?)` | `GET /accounts/{accountId}/webhooks/endpoints` | account | `{ url? }` | [`WebhookEndpoint[]`](#webhook-endpoint-response) |
| <a id="webhooks-create-endpoint"></a>`webhooks.createEndpoint(accountId, input)` | `POST /accounts/{accountId}/webhooks/endpoints` | account | [`CreateWebhookEndpointInput`](#webhook-endpoint-request) | [`WebhookEndpoint`](#webhook-endpoint-response) |
| <a id="webhooks-get-endpoint"></a>`webhooks.getEndpoint(accountId, endpointId)` | `GET /accounts/{accountId}/webhooks/endpoints/{endpointId}` | account | path/query only | [`WebhookEndpoint`](#webhook-endpoint-response) |
| <a id="webhooks-update-endpoint"></a>`webhooks.updateEndpoint(accountId, endpointId, input)` | `PUT /accounts/{accountId}/webhooks/endpoints/{endpointId}` | account | [`UpdateWebhookEndpointInput`](#webhook-endpoint-request) | [`WebhookEndpoint`](#webhook-endpoint-response) |
| <a id="webhooks-delete-endpoint"></a>`webhooks.deleteEndpoint(accountId, endpointId)` | `DELETE /accounts/{accountId}/webhooks/endpoints/{endpointId}` | account | path/query only | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="webhooks-delete-endpoint-by-url"></a>`webhooks.deleteEndpointByUrl(accountId, url)` | `DELETE /accounts/{accountId}/webhooks/endpoints` | account | [`url`](#delete-webhook-endpoint-by-url-request) | [`void`](#unwrapped-json-pagination-raw-responses-and-void) |
| <a id="webhooks-get-endpoint-secret"></a>`webhooks.getEndpointSecret(accountId, endpointId)` | `GET /accounts/{accountId}/webhooks/endpoints/{endpointId}/secret` | account, not OAuth | path/query only | [`WebhookEndpointSecret`](#webhook-endpoint-secret-response) |
| <a id="webhooks-rotate-endpoint-secret"></a>`webhooks.rotateEndpointSecret(accountId, endpointId, options?)` | `POST /accounts/{accountId}/webhooks/endpoints/{endpointId}/secret/rotate` | account | optional [`{ keep_previous }`](#webhook-rotation-overlap-and-test-delivery) body | [`WebhookEndpointSecret`](#webhook-rotation-overlap-and-test-delivery) |

An account has 1 webhook endpoint, or up to 3 on paid plans; creating one past
the limit answers `403`, and two endpoints of one account cannot share a `url`
(`400`). Every active endpoint subscribed to an event receives it,
independently. The `subscription` and `inactivate` methods act on the
account's **oldest** endpoint and remain for single-endpoint integrations.

## Request and response payloads

Examples use placeholder identifiers and secrets. Optional properties are shown
so consumers can see the complete SDK type; a deployment may omit optional
response properties rather than returning them as `null`.

### Account payloads

#### Create account request

```json
{
  "name": "Acme Brasil",
  "primary_color": "2563EB",
  "secondary_color": null,
  "notification_sender_type": "Account"
}
```

Only `name` is required. `notification_sender_type` accepts `"User"` or
`"Account"`. Colors are six hexadecimal digits without `#`, or null.

#### Update account request

```json
{
  "name": "Acme Brasil Ltda.",
  "primary_color": "1D4ED8",
  "secondary_color": null,
  "notification_sender_type": "User",
  "require_mfa": true
}
```

Send only changed fields. Owners can require MFA for first-party member logins.
Enabling it requires MFA on the owner account (`409 OwnerMfaRequired`).
API keys and third-party OAuth grants retain their access.

#### Delete account request

```json
{
  "force": true
}
```

The body is omitted when `options.force` is `undefined`.

When the workspace cannot be deleted yet, the call throws `ApiError` with status
`400`, and `error.body.restrictions` lists each blocker:

```json
{
  "status": 400,
  "message": "Cannot delete while restrictions are active.",
  "restrictions": [
    {
      "code": "ActivePaidSubscription",
      "message": "Account has an active paid subscription.",
      "account_ids": ["acc_01J00000000000000000000000"]
    }
  ]
}
```

`PendingDocuments` can accompany `ActivePaidSubscription`. Resolve each blocker,
or pass `force: true` to cancel the subscription and the pending documents.

#### Account response

```json
{
  "resource": "account",
  "id": "acc_01J00000000000000000000000",
  "name": "Acme Brasil",
  "primary_color": "#164E63",
  "secondary_color": "#22D3EE",
  "notification_sender_type": "Account",
  "require_mfa": true,
  "roles": [
    "Owner"
  ],
  "is_delete_allowed": true,
  "created_at": "2026-08-20T14:30:00Z",
  "limits": {
    "webhook_endpoints": 3
  }
}
```

#### Account theme response

```json
{
  "account_name": "Acme Brasil",
  "primary_color": "#164E63",
  "secondary_color": "#22D3EE",
  "logo": "https://api.assinafy.com.br/files/account-logo.png"
}
```

Colors and `logo` may be `null`.

#### Document stats query

Monthly totals (the default):

```json
{
  "granularity": "monthly"
}
```

Daily totals for one month:

```json
{
  "granularity": "daily",
  "month": "2026-08"
}
```

The SDK encodes these as query parameters. A daily query requires `month` in
`YYYY-MM` form.

#### Document stats response

```json
[
  {
    "period": "2026-08",
    "documents_uploaded": 24,
    "documents_sent": 20,
    "signature_requests": 32,
    "signature_requests_notification_email": 28,
    "signature_requests_notification_whatsapp": 7,
    "signature_requests_verification_email": 24,
    "signature_requests_verification_whatsapp": 3,
    "signature_requests_verification_digital_certificate": 4,
    "signature_requests_viewed": 29,
    "signature_requests_completed": 26,
    "documents_certified": 17
  }
]
```

`period` is `YYYY-MM` for monthly data and `YYYY-MM-DD` for daily data. The
series is zero-filled. Notification counters are independent channel counts, so
a request sent through both email and WhatsApp contributes to both counters.
The four verification counters are mutually exclusive and add up to
`signature_requests`.

#### Logo upload request

Wire representation:

```text
Content-Type: multipart/form-data; boundary=generated-by-runtime

file: binary image bytes; filename="logo.png"; Content-Type=image/png
```

SDK input:

```ts
import { readFile } from "node:fs/promises";

await client.accounts.uploadLogo(accountId, {
  filename: "logo.png",
  body: await readFile("logo.png"),
  contentType: "image/png",
});
```

The API accepts PNG, JPEG and WebP images.

#### Logo upload response

```json
{
  "mime_type": "image/png",
  "version": 3,
  "updated_at": "2026-12-20T12:00:00Z"
}
```

#### Document retention

Owners on a plan with its own retention period can hide finished documents after
3, 6, 12, 24 or 60 months. Request and response of the setting:

```json
{ "period": "P12M" }
```

`period` is `P3M`, `P6M`, `P12M`, `P24M`, `P60M` or null, which keeps every
document. It also applies to documents that finished before it was set. Owners
get an email seven days before a document is hidden. Thirty days after it is
hidden, its files and its signers' data are erased; hash verification keeps
answering with `erased_at`. Changing the period withdraws the hidings already
announced. Drafts, documents still being signed or reviewed, documents in open
envelopes and documents under contract tracking are never hidden.

`documents.getRetention`, `documents.keep` and `accounts.restoreHiddenDocument`
return the document's standing:

```json
{ "deletes_on": "2027-03-01", "kept": false }
```

`deletes_on` is the day the document is hidden, once announced, or null.
`documents.keep` exempts a document from any period and withdraws an announced
hiding. Without the plan feature these operations return `403 PlanRestricted`,
except listing hidden documents and restoring one.

#### Hidden documents

`accounts.listHiddenDocuments(accountId, { page: 1, perPage: 100 })` lists the
documents retention hid whose erasure has not started, newest first. They appear
in no other list. Each `data` item is:

```json
{
  "id": "doc_01J00000000000000000000000",
  "name": "Contract.pdf",
  "hidden_on": "2027-03-01",
  "erases_on": "2027-03-31"
}
```

`accounts.restoreHiddenDocument` brings one back and keeps it from then on. It
returns `410` once the erasure started, and `404` for a document a member deleted.

### Authentication and user payloads

#### Login request

```json
{
  "email": "owner@example.test",
  "password": "correct horse battery staple"
}
```

#### Social login request

```json
{
  "provider": "google",
  "token": "google-id-token",
  "has_accepted_terms": true
}
```

The SDK also types `token` as a provider-specific object. The documented
provider value is `google`.

#### Link social login request

```json
{
  "provider": "google",
  "token": "google-id-token"
}
```

#### Login response

```json
{
  "access_token": "bearer-token",
  "user": {
    "id": "usr_01J00000000000000000000000",
    "name": "Example Signer",
    "email": "owner@example.test",
    "telephone": "+5511999999999",
    "government_id": "12345678909",
    "is_email_verified": true,
    "has_accepted_terms": true,
    "created_at": "2026-08-20T14:30:00Z",
    "to_be_deleted_at": null
  },
  "accounts": [
    {
      "id": "acc_01J00000000000000000000000",
      "name": "Acme Brasil",
      "roles": ["Owner"],
      "is_delete_allowed": true,
      "created_at": "2026-08-20T14:30:00Z"
    }
  ],
  "expires_at": "2026-08-21T14:30:00Z"
}
```

`expires_at` is optional.

With two-factor authentication enabled, `login` resolves to an `MfaChallenge`
instead:

```json
{
  "mfa_required": true,
  "methods": ["Totp"],
  "mfa_token": "single-use-challenge-token"
}
```

Use a listed factor or recovery code within five minutes. The challenge token is single-use.

#### MFA verify request

```json
{
  "mfa_token": "single-use-challenge-token",
  "code": "123456"
}
```

`code` is a 6-digit authenticator code or an unused recovery code such as
`ABCD-EFGH-JKMN`. A wrong or used code answers `400`; an expired, used, or
brute-forced challenge answers `401`. The response is a
[`LoginResponse`](#login-response).

#### MFA methods response

```json
{
  "methods": [
    {
      "id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
      "type": "Totp",
      "label": "My phone",
      "confirmed_at": "2026-09-09T14:21:03Z",
      "last_used_at": "2026-09-09T18:02:44Z"
    }
  ],
  "recovery_codes_remaining": 8
}
```

#### TOTP enrollment

`startTotp("My phone")` sends `{ "label": "My phone" }` (or `{}` without a
label) and returns the shared secret once:

```json
{
  "id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  "secret": "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  "provisioning_uri": "otpauth://totp/owner%40example.test?issuer=Assinafy&secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
}
```

Render `provisioning_uri` as a QR code. Two-factor stays off until confirmed.

#### TOTP confirmation

```json
{
  "id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  "code": "123456"
}
```

When the confirmation replaces an already-confirmed method, add `password` or
`reauth_code` (a live code from the current device, or a recovery code).
`confirmTotp` and `regenerateRecoveryCodes` both return the codes, shown once:

```json
{
  "recovery_codes": ["ABCD-EFGH-JKMN", "PQRS-TUVW-XYZ2"]
}
```

#### MFA re-authentication

`regenerateRecoveryCodes` and `deleteMfaMethod` require one proof; a recovery
code sent here is consumed:

```json
{
  "password": "current-password"
}
```

```json
{
  "code": "123456"
}
```

`deleteMfaMethod` returns whether any method remains; removing the last one
also discards the recovery codes:

```json
{
  "is_mfa_enabled": false
}
```

#### API key response

```json
{
  "api_key": "assinafy-key-or-masked-value"
}
```

`api_key` itself may be `null`, and `getApiKey()` may return `null` when the
user has no record. `listApiKeys()` converts a missing record to `[]` and an
existing record to a one-element array; it does not make a different HTTP
request.

#### Change password request

```json
{
  "email": "owner@example.test",
  "password": "current-password",
  "new_password": "new-password"
}
```

#### Password reset requests

Request an email:

```json
{
  "email": "owner@example.test"
}
```

Complete the reset:

```json
{
  "email": "owner@example.test",
  "token": "reset-token-from-email",
  "new_password": "new-password"
}
```

`token` is optional in the SDK type because some deployments recover it from
request context.

#### Email result response

All three password-management methods return the email address from the
unwrapped response:

```json
{
  "email": "owner@example.test"
}
```

`changePassword` ends every login session of the user. When the request was made
with a login token, that token stops working and the response also carries its
replacement; create a new client with it. API keys and OAuth connections keep
working:

```json
{
  "email": "owner@example.test",
  "access_token": "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9"
}
```

`email` must be the authenticated user's own address: another one answers `403`,
and a wrong current password answers `401`.

#### Authenticated user response

```json
{
  "language": "pt-BR",
  "id": "usr_01J00000000000000000000000",
  "name": "Example Signer",
  "email": "owner@example.test",
  "telephone": "+5511999999999",
  "government_id": "12345678909",
  "is_email_verified": true,
  "has_accepted_terms": true,
  "is_password_set": true,
  "is_mfa_enabled": false,
  "created_at": "2026-08-20T14:30:00Z",
  "to_be_deleted_at": null
}
```

`is_password_set` is `false` for accounts created through social login only. `is_mfa_enabled` reports enrollment.

`login()` returns the same object as `LoginResponse.user`.

#### Notification preferences

The update request may contain any non-empty subset. The response always
contains all sixteen settings. `SignerEmailFailed`, the four `Contract*` and the two
`PlanLimit*` properties are optional in the SDK type to preserve compatibility
with older preference maps. The `PlanLimit*` notices are each owner's own choice.
These personal settings are unavailable to third-party OAuth applications (`403`).

```json
{
  "DocumentCompleted": true,
  "SignerDeclined": true,
  "DocumentCancelled": true,
  "DocumentAboutToExpire": true,
  "DocumentExpired": true,
  "DocumentExpirationReset": true,
  "DocumentProcessingFailed": true,
  "TemplateProcessingFailed": true,
  "SignerWhatsappFailed": true,
  "SignerEmailFailed": true,
  "ContractRenewalNotice": true,
  "ContractExpiring": true,
  "ContractExpired": true,
  "ContractRenewed": true,
  "PlanLimitNear": true,
  "PlanLimitReached": true
}
```

### OAuth payloads

#### Protected-resource metadata response

```json
{
  "resource": "https://api.assinafy.com.br",
  "authorization_servers": ["https://auth.assinafy.com.br"],
  "scopes_supported": [
    "documents:read",
    "documents:write",
    "templates:read",
    "templates:write",
    "account:read",
    "webhooks:write",
    "teams:read",
    "teams:write",
    "openid",
    "profile",
    "email"
  ],
  "bearer_methods_supported": ["header"]
}
```

`offline_access` is deliberately absent here: it asks the authorization server
for a refresh token rather than naming a permission this API enforces. The
authorization endpoint still accepts it.

#### Authorization-server metadata response

Served by the authorization host, not by this API, and therefore outside the
OpenAPI document.

```json
{
  "issuer": "https://auth.assinafy.com.br",
  "authorization_endpoint": "https://auth.assinafy.com.br/oauth/authorize",
  "token_endpoint": "https://api.assinafy.com.br/v1/oauth/token",
  "revocation_endpoint": "https://api.assinafy.com.br/v1/oauth/revoke",
  "userinfo_endpoint": "https://api.assinafy.com.br/v1/oauth/userinfo",
  "jwks_uri": "https://auth.assinafy.com.br/.well-known/jwks.json",
  "scopes_supported": [
    "documents:read",
    "documents:write",
    "templates:read",
    "templates:write",
    "account:read",
    "webhooks:write",
    "teams:read",
    "teams:write",
    "openid",
    "profile",
    "email",
    "offline_access"
  ],
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "code_challenge_methods_supported": ["S256"],
  "token_endpoint_auth_methods_supported": ["client_secret_post", "none"],
  "authorization_response_iss_parameter_supported": true
}
```

#### Scopes

| Scope | Grants |
| --- | --- |
| `documents:read` | Read documents, signers, and signing status |
| `documents:write` | Create documents and send them for signature. Spends the workspace's notification credits |
| `templates:read` | Read templates |
| `templates:write` | Create and change templates |
| `account:read` | Read the workspace's name and settings |
| `teams:read` | List workspace teams |
| `teams:write` | Manage teams, membership and bulk moves as an owner |
| `webhooks:write` | Configure and deactivate the workspace webhook subscription |
| `openid` | Receive an `id_token` identifying the user |
| `profile` | Read the user's name |
| `email` | Read the user's email address |
| `offline_access` | Receive a refresh token |

Billing, workspace membership, credentials, and platform administration are
never available to an application, whatever the scope.

#### Authorization URL options

Arguments to `oauth.createAuthorizationUrl`. Only the first three are required;
the endpoint and issuer are discovered when omitted.

```json
{
  "clientId": "01jd6m9x4k2p8v3r",
  "redirectUri": "https://myapp.example/oauth/callback",
  "scopes": ["documents:read", "documents:write", "offline_access"],
  "authorizationEndpoint": "https://auth.assinafy.com.br/oauth/authorize",
  "issuer": "https://auth.assinafy.com.br",
  "resource": "https://api.assinafy.com.br",
  "nonce": true,
  "prompt": "consent"
}
```

`redirectUri` must be `https://`, carry no fragment, and match a registered URI
character for character — `…/callback` and `…/callback/` are different.

#### Authorization request result

Store the whole object in the user's session: the callback is checked against
`state` and `issuer`, and the token exchange needs `codeVerifier`.

```json
{
  "url": "https://auth.assinafy.com.br/oauth/authorize?client_id=01jd6m9x4k2p8v3r&redirect_uri=https%3A%2F%2Fmyapp.example%2Foauth%2Fcallback&response_type=code&scope=documents%3Aread+offline_access&state=Ic1n7eJgQ2mQ2g6o4rKnNw&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256&resource=https%3A%2F%2Fapi.assinafy.com.br",
  "state": "Ic1n7eJgQ2mQ2g6o4rKnNw",
  "codeVerifier": "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
  "codeChallenge": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  "issuer": "https://auth.assinafy.com.br",
  "redirectUri": "https://myapp.example/oauth/callback",
  "scope": "documents:read offline_access"
}
```

A fresh `codeVerifier` and `state` are minted per call. Reusing either across
attempts defeats PKCE and CSRF protection.

#### Authorization callback parameters

`oauth.readAuthorizationCallback` accepts the query in whatever shape the web
framework produces: a full callback URL, a `URL`, a `URLSearchParams`, a bare
`code=…&state=…&iss=…` string (with or without a leading `?`), or a plain
object such as Express's `request.query`. URL values inside a query may be
percent-encoded or unescaped.

```json
{
  "code": "def5020089a1",
  "state": "Ic1n7eJgQ2mQ2g6o4rKnNw",
  "iss": "https://auth.assinafy.com.br"
}
```

A declined or failed consent arrives instead as:

```json
{
  "error": "access_denied",
  "error_description": "The user declined the request",
  "state": "Ic1n7eJgQ2mQ2g6o4rKnNw",
  "iss": "https://auth.assinafy.com.br"
}
```

#### Authorization callback result

```json
{
  "code": "def5020089a1",
  "state": "Ic1n7eJgQ2mQ2g6o4rKnNw",
  "issuer": "https://auth.assinafy.com.br"
}
```

`state` and `iss` have already been checked against the stored request — before
anything else, `?error=` returns included; `iss` must be present and defaults to
`https://auth.assinafy.com.br` when the stored request has no issuer. Anything
that fails — a `state` from another session, a missing or mismatched issuer, a
declined consent, a missing code — raises `OAuthError` with the reason in
`error`.

#### Token exchange request

Sent form-encoded (`application/x-www-form-urlencoded`), without any workspace
credential; the fields are shown as JSON. The code is single-use and expires 60
seconds after the redirect. Token requests are never retried.

```json
{
  "grant_type": "authorization_code",
  "code": "def5020089a1",
  "redirect_uri": "https://myapp.example/oauth/callback",
  "code_verifier": "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
  "client_id": "01jd6m9x4k2p8v3r",
  "client_secret": "the-application-secret",
  "resource": "https://api.assinafy.com.br"
}
```

Public applications send the same body without `client_secret`; they
authenticate with PKCE alone and are never issued one.

#### Token refresh request

Form-encoded, like the exchange. Send each refresh token once: after a timeout,
a dropped connection, or a `5xx`, the server may already have rotated it, so
never send it again — unless storage holds a newer one, the user reconnects.
Only a failure that provably happened before sending (a `ConfigurationError`, a
DNS failure, a refused connection, a TLS handshake error) may be retried.

```json
{
  "grant_type": "refresh_token",
  "refresh_token": "def50200f1e2",
  "client_id": "01jd6m9x4k2p8v3r",
  "client_secret": "the-application-secret",
  "resource": "https://api.assinafy.com.br"
}
```

#### Token response

Both grants return the same shape, flat rather than enveloped.

```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "documents:read documents:write",
  "refresh_token": "def50200a7c4",
  "id_token": "eyJraWQiOiIyIiwiYWxnIjoiUlMyNTYifQ"
}
```

`refresh_token` is present only when `offline_access` was granted, `id_token`
only with `openid`. Read `scope` rather than assuming the request was granted in
full; `offline_access` itself never appears in it, so test for `refresh_token`
instead. Persist a returned `refresh_token` **before** doing anything else with the
response: the previous one is already retired, and replaying it ends the
connection for the user. `refreshToken` raises `OAuthError` `invalid_grant` when
a `2xx` carries no new `refresh_token` — missing, empty, or the one sent.

#### Token revocation request

Form-encoded, like the token requests.

```json
{
  "token": "def50200f1e2",
  "token_type_hint": "refresh_token",
  "client_id": "01jd6m9x4k2p8v3r",
  "client_secret": "the-application-secret"
}
```

Every token outcome answers `200` — revoked, already revoked, unknown, or
malformed alike — so the endpoint cannot be used to probe whether a token
exists. Only failed client authentication is reported, as `invalid_client`.

#### Userinfo response

```json
{
  "sub": "d6zqpbyog2v3xvxerwn8la94",
  "name": "Example Signer",
  "email": "owner@example.test",
  "email_verified": true
}
```

`name` requires the `profile` scope and `email` requires `email`; both are
`null` without them.

#### OAuth error response

```json
{
  "error": "invalid_grant",
  "error_description": "The authorization code has expired"
}
```

| `error` | Raised when | Recovery |
| --- | --- | --- |
| `access_denied` | The user declined on the consent screen | Offer to try again |
| `invalid_grant` | Code expired, replayed, or verifier/redirect mismatch; refresh token already used or expired | Start a new authorization |
| `invalid_client` | Unknown `client_id`, wrong secret, or a disabled application | Fix the application credentials |
| `invalid_scope` | A permission the application is not registered for | Fix `scopes` or the registration |
| `invalid_target` | `resource` disagrees with the authorized value | Send the same `resource` throughout |
| `insufficient_scope` | The token lacks a permission; `OAuthError.scope` names it | Reconnect asking for that scope |

An expired or revoked access token answers `401` with a `WWW-Authenticate:
Bearer` challenge that carries no `error` parameter. That stays an ordinary
`ApiError`; branch on `status === 401` and read `wwwAuthenticate` when you need
the challenge itself.

### Signer payloads

#### Signer list query

SDK object and corresponding query string:

```json
{
  "search": "aline",
  "sort": "full_name",
  "page": 1,
  "perPage": 20
}
```

```text
?search=aline&sort=full_name&page=1&per-page=20
```

When supplied, `sort` is encoded as a query parameter under the API's
[common list parameters](./API_COVERAGE.md#common-list-parameters).

#### Create signer request

```json
{
  "full_name": "Example Signer",
  "email": "signer@example.test",
  "whatsapp_phone_number": "+5511999999999",
  "government_id": "12345678909"
}
```

Only `full_name` is required. `whatsapp_phone_number` is needed for WhatsApp
verification or notification and `government_id` (CPF/CNPJ) for
`DigitalCertificate` signers, or a valid CPF for `IdDocumentFaceMatchBasic`. Provide at least one reachable
notification destination before assigning the signer. A supplied email must be
deliverable; otherwise the API returns `400` with code `InvalidEmail`. The
reserved address above is documentation-only.

#### Update signer request

```json
{
  "full_name": "Example Signer",
  "email": "signer@example.test",
  "whatsapp_phone_number": "+5511988888888",
  "government_id": "12345678909",
  "cancel_previous_links": true
}
```

All fields are optional, and null clears `email`, `whatsapp_phone_number` or
`government_id`. The API normalizes `government_id`; CNPJ may include letters.
With a new email or number, `cancel_previous_links: true` also stops the links
already sent that open a document without a code. Resend to deliver new ones.

#### Confirm signer data request

```json
{
  "email": "signer@example.test",
  "whatsapp_phone_number": "+5511999999999",
  "has_accepted_terms": true
}
```

These are the only declared fields. The API confirms contact data and terms in
one request. Legacy `full_name` and `government_id` inputs are deprecated and
ignored; change the signer profile through workspace `signers.update`.

#### Signer response

```json
{
  "language": null,
  "resource": "signer",
  "id": "sig_01J00000000000000000000000",
  "full_name": "Example Signer",
  "email": "signer@example.test",
  "whatsapp_phone_number": "+5511999999999",
  "government_id": "12345678909",
  "has_accepted_terms": true,
  "has_signature": true,
  "has_initial": true,
  "completed": false,
  "notification_history": [
    {
      "event": "signature_request",
      "status": "sent",
      "error_code": null,
      "error_message": null,
      "sent_at": "2026-08-20T14:32:00Z",
      "failed_at": null
    }
  ],
  "verification_method": "Email",
  "notification_methods": [
    "Email"
  ],
  "step": 1,
  "notified": true,
  "identity_verification_status": null
}
```

Assignment-facing signer fields such as `completed` and
`notification_history` may be `null`. Each history entry contains `event`, a
`sent`/`delivered`/`opened`/`failed` status, nullable error details, and nullable sent/failed
timestamps as shown above. A failed delivery can report `MailboxFull`,
`AddressNotFound`, `AddressSuppressed`, `ContentRejected`, `MarkedAsSpam`,
`NotOnWhatsapp`, `RecipientRestricted`, `NotSent` or `Unknown`. Branch on
`error_code` and display the localized `error_message` to the operator.

#### Signer self response

```json
{
  "resource": "signer",
  "id": "sig_01J00000000000000000000000",
  "full_name": "Example Signer",
  "email": "signer@example.test",
  "whatsapp_phone_number": "+5511999999999",
  "government_id": "12345678909",
  "has_accepted_terms": true,
  "has_signature": true,
  "has_initial": true,
  "is_signature_reusable": true,
  "completed": false,
  "notification_history": [],
  "verification_method": "Email",
  "notification_methods": ["Email"],
  "step": 1,
  "notified": true
}
```

### Document payloads

#### Document status response

```json
[
  { "code": "uploading", "deletable": false },
  { "code": "uploaded", "deletable": true },
  { "code": "metadata_processing", "deletable": false },
  { "code": "metadata_ready", "deletable": true },
  { "code": "expired", "deletable": true },
  { "code": "certificating", "deletable": false },
  { "code": "certificated", "deletable": false },
  { "code": "rejected_by_signer", "deletable": true },
  { "code": "pending_signature", "deletable": false },
  { "code": "rejected_by_user", "deletable": true },
  { "code": "failed", "deletable": true }
]
```

Treat this endpoint as authoritative for current codes and deletion rules; the
API may add statuses.

#### Document list query

```json
{
  "status": ["pending_signature", "certificated"],
  "method": "virtual",
  "search": "contract",
  "envelope_id": "envelope1",
  "tags": ["tag_01J00000000000000000000000"],
  "sort": "updated_at",
  "page": 1,
  "perPage": 20
}
```

The SDK joins array-valued `status` and `tags` with commas and encodes
`perPage` as `per-page`. The published sort fields are `name` and `updated_at`.
`signature.listDocuments` and `listDocumentsAsWorkspace` accept the same object;
the API ignores `tags` with a signer code.

#### Document search query

```json
{
  "search": "contract",
  "envelope_id": "envelope1",
  "status": [
    "pending_signature",
    "certificated"
  ],
  "method": "virtual",
  "tags": ["tag1", "tag2"],
  "expand": "awaiting_certification",
  "page": 1,
  "perPage": 20,
  "sort": "-updated_at"
}
```

Search responses are compact `Document` objects and may omit expanded pages and
assignment data. `tags` takes tag IDs. `expand: "awaiting_certification"` adds
that boolean, true while a document only waits to be certificated.

#### Document upload request

Wire representation:

```text
Content-Type: multipart/form-data; boundary=generated-by-runtime

file: binary document bytes; filename="contract.pdf"; Content-Type=application/pdf
team_id: team1
```

SDK input:

```ts
import { readFile } from "node:fs/promises";

await client.documents.upload(accountId, {
  filename: "contract.pdf",
  body: await readFile("contract.pdf"),
  team_id: "team1",
  contentType: "application/pdf",
});
```

The optional `team_id` text part restricts access at upload. The deprecated
`tags` input is ignored. Attach tag names with `tags.addToDocument`. The API
accepts PDF, DOC, DOCX and ODT. Files larger than 25 MB are
rejected before transport; the API enforces the 2,000-page limit.

#### Rename document request

```json
{
  "name": "signed-services-contract.pdf"
}
```

#### Document deletion request

```json
{
  "unassignedOnly": true
}
```

The SDK encodes this option as `unassigned_only=true`. It atomically deletes
only an unassigned document; an assignment returns `409 DocumentAssigned` and
the document remains unchanged. With the option omitted or false, the API may
cancel an active assignment, notify its participants, record the cancellation,
and then delete the document. A pending scheduled send is not an assignment and
does not prevent deletion.

#### Document cancellation response

`documents.cancel(documentId)` sends `PUT /documents/{documentId}/cancel` with
no request body. It is valid while a document is awaiting signatures or an
identity decision and returns the complete [document payload](#document-response)
with `status: "rejected_by_user"`, `is_closed: true`, and its assignment,
files, pages, signers and history preserved.

The API returns 400 for a state that cannot be cancelled and 409 when its
envelope is open or the document is already closed.

#### Document response

This example includes the nested assignment, item, page, signer, summary, and
signing URL objects; envelope fields appear only when requested through `expand`:

```json
{
  "team_id": "team1",
  "resource": "document",
  "id": "doc_01J00000000000000000000000",
  "account_id": "acc_01J00000000000000000000000",
  "template_id": null,
  "name": "contract.pdf",
  "status": "pending_signature",
  "artifacts": {
    "original": "https://api.assinafy.com.br/files/original.pdf",
    "thumbnail": "https://api.assinafy.com.br/files/thumbnail.png",
    "certificated": "https://api.assinafy.com.br/files/certificated.pdf",
    "certificate-page": "https://api.assinafy.com.br/files/certificate-page.pdf",
    "pades": "https://api.assinafy.com.br/files/pades.pdf",
    "bundle": "https://api.assinafy.com.br/files/bundle.zip"
  },
  "is_closed": false,
  "signing_url": "https://app.assinafy.com.br/sign/doc_01J00000000000000000000000",
  "decline_reason": null,
  "declined_by": null,
  "tags": [
    {
      "resource": "tag",
      "id": "tag_01J00000000000000000000000",
      "name": "Legal",
      "color": "2563EB",
      "created_at": "2026-08-20T14:30:00Z",
      "updated_at": "2026-08-20T14:30:00Z"
    }
  ],
  "created_at": "2026-08-20T14:30:00Z",
  "updated_at": "2026-08-20T14:31:00Z",
  "current_signer": {
    "id": "sig_01J00000000000000000000000",
    "full_name": "Example Signer",
    "email": "signer@example.test",
    "has_accepted_terms": true,
    "completed": false
  },
  "pages": [
    {
      "id": "pag_01J00000000000000000000000",
      "number": 1,
      "height": 1651,
      "width": 1275,
      "download_url": "https://api.assinafy.com.br/files/page-1.png"
    }
  ],
  "assignment": {
    "resource": "assignment",
    "id": "asn_01J00000000000000000000000",
    "document_id": "doc_01J00000000000000000000000",
    "sender_email": "owner@example.test",
    "method": "collect",
    "status": "pending",
    "expiration": "2026-09-20T23:59:59Z",
    "expires_at": "2026-09-20T23:59:59Z",
    "message": "Please sign by Friday.",
    "signers": [
      {
        "id": "sig_01J00000000000000000000000",
        "full_name": "Example Signer",
        "email": "signer@example.test",
        "whatsapp_phone_number": "+5511999999999",
        "government_id": "12345678909",
        "has_accepted_terms": true,
        "has_signature": true,
        "has_initial": true,
        "completed": false,
        "notification_history": [],
        "verification_method": "Email",
        "notification_methods": [
          "Email"
        ],
        "step": 1,
        "notified": true
      }
    ],
    "copy_receivers": [
      {
        "id": "sig_01J00000000000000000000001",
        "full_name": "Copy Recipient",
        "email": "copy@example.test",
        "has_accepted_terms": false
      }
    ],
    "items": [
      {
        "id": "itm_01J00000000000000000000000",
        "page": {
          "id": "pag_01J00000000000000000000000",
          "number": 1,
          "height": 1651,
          "width": 1275,
          "download_url": "https://api.assinafy.com.br/files/page-1.png"
        },
        "signer": {
          "id": "sig_01J00000000000000000000000",
          "full_name": "Example Signer",
          "email": "signer@example.test",
          "has_accepted_terms": true
        },
        "field": {
          "id": "fld_01J00000000000000000000000",
          "name": "Approval note",
          "type": "text",
          "is_active": true
        },
        "display_settings": {
          "left": 120,
          "top": 300,
          "width": 260,
          "height": 48,
          "fontSize": 16,
          "fontFamily": "Arial",
          "backgroundColor": "#FFFFFF"
        },
        "value": "Approved",
        "completed": false
      }
    ],
    "summary": {
      "signer_count": 1,
      "completed_count": 0,
      "signers": [
        {
          "id": "sig_01J00000000000000000000000",
          "full_name": "Example Signer",
          "email": "signer@example.test",
          "whatsapp_phone_number": "+5511999999999",
          "has_accepted_terms": true,
          "completed": false
        }
      ]
    },
    "signing_urls": [
      {
        "signer_id": "sig_01J00000000000000000000000",
        "url": "https://api.assinafy.com.br/v1/sign/doc_01J00000000000000000000000?email=signer@example.test",
        "embedded": false
      }
    ],
    "completed_at": null,
    "created_at": "2026-08-20T14:31:00Z",
    "updated_at": "2026-08-20T14:31:00Z"
  },
  "has_contract": false,
  "verification_code": null,
  "verification_url": null
}
```

Document lists, signer document lists and `documents.get()` include `assignment`
and `pages`; search responses omit both. `current_signer` belongs to the
signer-facing context. Artifact keys and
activity-specific properties can grow without an SDK release.

#### Document activity response

```json
[
  {
    "id": 4812,
    "event": "signer_viewed_document",
    "type": "SignerViewedDocument",
    "message": "Example Signer viewed contract.pdf",
    "payload": {
      "document_id": "doc_01J00000000000000000000000",
      "signer_id": "sig_01J00000000000000000000000"
    },
    "origin": {
      "ip": "203.0.113.10",
      "user-agent": "Example Browser",
      "location": {
        "city": "Florianópolis",
        "region": "Santa Catarina",
        "region_code": "SC",
        "postal_code": "88000",
        "country": "BR",
        "continent": "SA",
        "latitude": "-27.5945",
        "longitude": "-48.5477",
        "timezone": "America/Sao_Paulo",
        "metro_code": "000"
      }
    },
    "actor": { "id": "sig_01J00000000000000000000000", "type": "signer" },
    "metadata": { "user_agent": "Example Browser" },
    "created_at": "2026-08-20T15:00:00Z"
  }
]
```

Activity fields are event-dependent, and every `location` key is optional. Unknown fields remain available on the raw
object.

#### Document verification response

```json
{
  "hash": "sha256-signature-hash",
  "id": "doc_01J00000000000000000000000",
  "agreement_code": "550E8400-E29B-41D4-A716-446655440000",
  "status": "certificated",
  "page_count": 3,
  "signer_count": 2,
  "completed_count": 2,
  "completed_at": "2026-08-20T16:00:00Z",
  "certificated_at": "2026-08-20T16:01:00Z",
  "erased_at": null,
  "verified_at": "2026-08-20T16:05:00Z",
  "is_valid": true,
  "message": "Document signature is valid"
}
```

`agreement_code` is the code printed on the document certificate; some responses omit it. For an unknown/invalid hash, `id`, `agreement_code`,
`status`, counts, and completion time may be `null`; inspect `is_valid` and
`message`. Counts are also null when the sender hid the number of signers.
`erased_at` is the day retention erased the document, which stays verifiable.

#### Public document response

`publicGet()` returns `Document | PublicDocument`. `PublicDocument` is the
compact member of that return union:

```json
{
  "resource": "document",
  "id": "doc_01J00000000000000000000000",
  "name": "contract.pdf",
  "page_count": 3,
  "created_by": "Example Signer"
}
```

#### Send public token request

Both fields are required and `email` is the only channel:

```json
{
  "channel": "email",
  "recipient": "signer@example.test"
}
```

`recipient` must be the email of a signer of the document who has not signed
yet, and the document must be pending signature. The SDK rejects a missing
input, a blank `recipient` or any other channel with `ConfigurationError` before
sending. The deprecated `{ email }` input is sent as `{ "channel": "email",
"recipient": email }`. A rejected request is never retried.

#### Send public token response

```json
{
  "document": {
    "resource": "document",
    "id": "doc_01J00000000000000000000000",
    "name": "contract.pdf",
    "page_count": 3,
    "created_by": "Example Signer"
  },
  "channel": "email",
  "recipient": "signer@example.test"
}
```

Some responses serialize `page_count` as a string (`"3"`).

### Tag payloads

#### Tag list query

```json
{
  "search": "legal",
  "expand": ["in_use", "documents_count", "templates_count", "default_for_templates_count"],
  "sort": "name",
  "page": 1,
  "perPage": 20
}
```

The string overload `tags.list(accountId, "legal")` is shorthand for
`{ search: "legal" }`. `expand` adds the named usage fields to each tag, and
`tags.listForDocument` accepts it too. When supplied, `sort`, `page`, and `perPage` are encoded
as query parameters under the API's
[common list parameters](./API_COVERAGE.md#common-list-parameters).

#### Create tag request

```json
{
  "name": "Legal",
  "color": "#2563EB"
}
```

`color` is optional and may be `null`.

#### Update tag request

```json
{
  "name": "Legal review",
  "color": "#1D4ED8"
}
```

Both fields are optional.

#### Delete tag request

The SDK places `force` in the query string, not the body:

```text
?force=true
```

#### Document tags request

Both replace (`PUT`) and add (`POST`) use tag names, not IDs:

```json
{
  "tags": ["Legal", "Finance"]
}
```

A name the workspace does not have becomes a new tag, so an ID sent here creates
a tag named after it. Replacing with an empty list removes every tag from the
document. `tags.removeFromDocument` takes the tag's ID.

#### Tag response

```json
{
  "resource": "tag",
  "in_use": true,
  "documents_count": 2,
  "templates_count": 1,
  "default_for_templates_count": 1,
  "id": "tag_01J00000000000000000000000",
  "name": "Legal",
  "color": "2563EB",
  "created_at": "2026-08-20T14:30:00Z",
  "updated_at": "2026-08-20T14:35:00Z"
}
```

Usage flags and counts appear only in expanded responses.
List methods wrap an array of these objects in the SDK pagination object.
Document-tag mutations return an unwrapped array of these objects.
Responses normalize colors to six hexadecimal characters without a leading
`#`; create requests accept either form.

#### Tag mutation responses

Tag deletion:

```json
{
  "deleted": true
}
```

Removing one tag from a document:

```json
{
  "detached": true
}
```

### Template payloads

#### Template list query

```json
{
  "search": "NDA",
  "status": ["Ready", "Processing"],
  "tags": ["tag1", "tag2"],
  "sort": "-updated_at",
  "expand": "default_document_tags",
  "page": 1,
  "perPage": 20
}
```

The SDK joins arrays with commas. A matching template has any listed status
and all listed tag IDs. Valid statuses are New, Uploading, Uploaded, Processing,
Ready and Failed. Sort by `name` or `updated_at` with an optional descending
`-` prefix. The response is a [page](#unwrapped-json-pagination-raw-responses-and-void)
of templates.

#### Template response

```json
{
  "resource": "template",
  "team_id": "team1",
  "id": "tpl_01J00000000000000000000000",
  "name": "Mutual NDA",
  "document_name": "NDA - {{signer}}.pdf",
  "message": "Please review and sign.",
  "status": "Ready",
  "pages": [
    {
      "id": "tpg_01J00000000000000000000000",
      "number": 1,
      "height": 1651,
      "width": 1275,
      "download_url": "https://api.assinafy.com.br/files/template-page-1.png",
      "fields": [
        {
          "id": "tfd_01J00000000000000000000000",
          "field_id": "fld_01J00000000000000000000000",
          "role_id": "rol_01J00000000000000000000000",
          "name": "Signature",
          "label": "Signer signature",
          "type": "signature",
          "display_settings": {
            "left": 120,
            "top": 1000,
            "width": 300,
            "height": 80,
            "fontSize": 16
          },
          "is_required": true,
          "created_at": "2026-08-20T14:30:00Z",
          "updated_at": "2026-08-20T14:35:00Z"
        }
      ]
    }
  ],
  "roles": [
    {
      "id": "rol_01J00000000000000000000000",
      "name": "Contractor",
      "assignment_type": "Signer",
      "created_at": "2026-08-20T14:30:00Z",
      "updated_at": "2026-08-20T14:35:00Z"
    }
  ],
  "tags": [
    {
      "id": "tag_01J00000000000000000000000",
      "name": "Legal",
      "color": "2563EB"
    }
  ],
  "default_document_tags": [
    {
      "id": "tag_01J00000000000000000000000",
      "name": "Legal"
    }
  ],
  "created_at": "2026-08-20T14:30:00Z",
  "updated_at": "2026-08-20T14:35:00Z"
}
```

List responses may omit the detail-only page, field, role, and default-tag
properties.

#### Instantiate template request

```json
{
  "signers": [
    {
      "role_id": "rol_01J00000000000000000000000",
      "sign_as": "Witness",
      "id": "sig_01J00000000000000000000000",
      "step": 1,
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "embedded": false
    }
  ],
  "editor_fields": [
    {
      "field_id": "fld_01J00000000000000000000001",
      "value": "Purchase order 1234"
    }
  ],
  "name": "NDA - Example Signer.pdf",
  "team_id": "team1",
  "message": "Please review and sign.",
  "expires_at": "2026-09-20T23:59:59Z",
  "tags": ["Legal"],
  "require_signature_image": false,
  "hide_signers": false,
  "hide_signer_count": false,
  "max_total_credits": 0
}
```

An editor value is text, a number, or `true` for a checkbox. The last four
settings work as in [assignment creation](#approvers-handoff-and-hidden-signers).
`signers` is required. Each binding needs `role_id` and either an existing
signer `id` or an `email`. Bind every role with `assignment_type: "Signer"`;
`CopyReceiver` bindings are optional and `Editor` roles use `editor_fields`.
An email binding may also supply `name` and `whatsapp_phone_number`:

```json
{
  "signers": [{ "role_id": "role_example", "email": "signer@example.com", "name": "Example Signer", "whatsapp_phone_number": "+5511999999999" }]
}
```

`tags` contains names; missing names are created and merged with template defaults.
The published `editor_fields` form is the array shown above. A deprecated keyed
object is converted to that array. Deprecated `full_name` is ignored; use `name`.
The zero credit ceiling allows only creation whose computed credit cost is zero.
Pass an optional fourth argument `{ idempotencyKey: "unique-attempt-key" }`
to set `Idempotency-Key`; see the [creation rules](#document-expansions-renders-and-guarded-creation).

#### Estimate template cost request

```json
{
  "signers": [
    {
      "role_id": "rol_01J00000000000000000000000",
      "sign_as": "Witness",
      "step": 1,
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "embedded": false
    }
  ],
  "hide_signers": false,
  "hide_signer_count": false
}
```

Include a binding for every `Signer` role returned by `templates.get()`, not just
`roles[0]`; `CopyReceiver` is optional and `Editor` roles are not signers. Supply required
editor values through `editor_fields` when instantiating. Passing the signer array
directly is an SDK shorthand; the wire body is always the object above.

#### Cost estimate response

```json
{
  "documents": 1,
  "credits": 0.45,
  "needs_extra_document": false,
  "extra_document_cost": 0,
  "total_credits": 0.45,
  "breakdown": [
    {
      "code": "SignatureDigitalCertificate",
      "name": "Digital certificate signature",
      "cost": 0.45,
      "quantity": 1,
      "unit_cost": 0.45
    }
  ],
  "document_balance": 90,
  "credit_balance": 100,
  "has_sufficient_resources": true,
  "blocking_reason": null,
  "message": null,
  "total": 0.45,
  "currency": "BRL"
}
```

This example prices one digital-certificate signer with email notification: the
signature costs 0.45 credit and the notification is free. WhatsApp notification
adds 0.45 credit. Read the returned breakdown for the selected methods and plan.

`CostEstimate` covers assignment and template estimation; its fields are optional
because those operations can return different subsets.

#### Resend cost estimate response

```json
{
  "total": 0.45,
  "breakdown": [{ "code": "NotificationWhatsappResend", "name": "WhatsApp resend", "cost": 0.45 }],
  "credit_balance": 100,
  "has_sufficient_credits": true
}
```

`assignments.estimateResendCost` returns `ResendCostEstimate`. `credit_balance`
may be null. Legacy estimate properties remain optional for compatibility.

### Contract payloads

#### Contract list query

```json
{
  "status": ["active", "expired"],
  "counterparty": "Example Organization",
  "search": "Service agreement",
  "end_date_from": "2026-11-01",
  "end_date_to": "2027-10-31",
  "ending_within_days": 30,
  "external_system": "crm",
  "external_id": "record-123",
  "sort": "-updated_at",
  "expand": "document",
  "page": 1,
  "perPage": 20
}
```

All filters are optional and combine to narrow the result. `status` also accepts
comma-separated text; `perPage` becomes `per-page`. `ending_within_days` accepts
0–3650; zero means today in Brasília. Sort is `end_date`, `-end_date`,
`updated_at` or `-updated_at` (the default); absent end dates sort last.
`expand: "document"` adds the [full document](#document-response).

#### Contract update request

```json
{
  "status": "active",
  "counterparty_name": "Example Organization",
  "counterparty_taxpayer_id": null,
  "value": 12000.5,
  "currency": "BRL",
  "start_date": "2026-11-01",
  "end_date": "2027-10-31",
  "auto_renew": false,
  "renewal_term_months": 12,
  "notice_period_days": 30,
  "owner_id": null,
  "metadata": { "crm_stage": "won" },
  "external_references": [{ "system": "crm", "id": "record-123" }],
  "updated_at": "2026-10-28T12:00:00Z"
}
```

Every attribute is optional, but send at least one. Omit `updated_at` on creation;
send the exact timestamp read on updates to protect against lost changes.
A stale timestamp returns `409` with `code: "ContractChanged"`; the SDK preserves
the complete error body in `ApiError.body` and never retries a mutation.

Only supplied fields change. Null clears nullable fields; clearing `currency`
restores `BRL` while a value remains. `external_references` replaces the entire
list; `[]` or null clears it. The API validates CPF/CNPJ, dates (YYYY-MM-DD,
year 1000 onward), nonnegative amounts with at most two decimals, renewal terms
of 1–600 months, notice periods of 0–3650 days and active workspace owners.
Metadata accepts at most 50 keys of 1–40 letters, digits, underscores, hyphens or
periods, each with at most 500 text characters. External references accept at
most 20 `{ system, id }` pairs; system is at most 64 letters/digits/_.-, and id
at most 255 characters without emoji or other four-byte characters.

`expired` and `terminated` may register already-ended contracts on creation.
Subsequent status writes use `draft` or `active`; an active contract cannot go
back to draft. The lifecycle closes contracts, and renewal reopens an expired
contract. Cancelled, declined and expired documents cannot receive new terms,
but existing terms remain editable. Changing `end_date` advances the term.

To link another uploaded document as an instrument, update that document:

```json
{
  "parent_document_id": "document_contract_example",
  "relation_type": "amendment",
  "value": 14000,
  "end_date": "2028-10-31"
}
```

A first link requires `relation_type`: `amendment`, `renewal` or `termination`.
The parent may be any document in the family; the API resolves the root.
Amendments may change value, currency, dates, auto-renewal, renewal months,
notice period, counterparty fields and metadata. Renewal instruments may change
only end date and value; termination instruments only end date.
A pending link merges new terms; null drops a delta key. To unlink it, send
`{ "parent_document_id": null }`. Use the link's own `updated_at` for its
precondition. Applied instruments are read-only.

#### Contract response

`get` and `update` return either the contract or its amendment. Narrow by
`resource`. `related` always returns the root contract with its family, even
when called using an amendment document id.

```json
{
  "resource": "document_contract",
  "document_id": "document_contract_example",
  "status": "active",
  "counterparty_name": "Example Organization",
  "counterparty_taxpayer_id": null,
  "value": 12000.5,
  "currency": "BRL",
  "start_date": "2026-11-01",
  "end_date": "2027-10-31",
  "auto_renew": false,
  "renewal_term_months": 12,
  "notice_period_days": 30,
  "term": 1,
  "owner_id": null,
  "metadata": { "crm_stage": "won" },
  "external_references": [{ "system": "crm", "id": "record-123" }],
  "amendments": [],
  "created_at": "2026-10-28T12:00:00Z",
  "updated_at": "2026-10-28T12:00:00Z"
}
```

Single-contract and related reads include `amendments`. Each amendment, also
returned directly when reading or updating that instrument's document, has:

```json
{
  "resource": "document_contract_amendment",
  "document_id": "document_amendment_example",
  "document_name": "Amendment.pdf",
  "parent_document_id": "document_contract_example",
  "relation_type": "amendment",
  "number": null,
  "status": "pending",
  "document_status": "metadata_ready",
  "apply_error": null,
  "currency": "BRL",
  "terms": { "value": 14000, "end_date": "2028-10-31" },
  "changes": {
    "value": { "from": 12000.5, "to": 14000 },
    "end_date": { "from": "2027-10-31", "to": "2028-10-31" },
    "term": { "from": 1, "to": 2 }
  },
  "applied_at": null,
  "created_at": "2026-10-28T12:00:00Z",
  "updated_at": "2026-10-28T12:00:00Z"
}
```

Certification applies the delta in signing order. Applied instruments carry
`status: "applied"`, a sequential `number` and `applied_at`; their `changes`
become a fixed record. `apply_error` explains a blocked application. The hourly
run retries blocked instruments; a blocked earlier instrument holds later ones.
An instrument signed before one already applied cannot overwrite it: unlink
the pending link and record the remaining change in a new instrument.

#### Contract list response

```json
{
  "data": [
    {
      "resource": "document_contract",
      "document_id": "document_contract_example",
      "status": "active",
      "counterparty_name": "Example Organization",
      "counterparty_taxpayer_id": null,
      "value": 12000.5,
      "currency": "BRL",
      "start_date": "2026-11-01",
      "end_date": "2027-10-31",
      "auto_renew": false,
      "renewal_term_months": 12,
      "notice_period_days": 30,
      "term": 1,
      "owner_id": null,
      "metadata": { "crm_stage": "won" },
      "external_references": [{ "system": "crm", "id": "record-123" }],
      "created_at": "2026-10-28T12:00:00Z",
      "updated_at": "2026-10-28T12:00:00Z"
    }
  ],
  "pagination": { "currentPage": 1, "pageCount": 1, "perPage": 20, "totalCount": 1 }
}
```

#### Contract renewal request

```json
{ "term": 1, "value": null, "updated_at": "2026-10-28T12:00:00Z" }
```

Or choose a later end date explicitly:

```json
{ "end_date": "2028-10-31", "value": 14000, "updated_at": "2026-10-28T12:00:00Z" }
```

Supply the current `term` or a nonblank `end_date`; the SDK rejects a request
with neither before fetch. Without an explicit date, the API advances by
`renewal_term_months` (12 when unset) until the new date is in the future.
Omitting value preserves it; null clears it. Repeating the same term/date cannot
renew twice: the API refuses it with `400`, or `409` if its timestamp is stale.
An expired contract may reopen; a terminated contract returns `400`.

#### Contract renewal response

```json
{
  "resource": "document_contract",
  "document_id": "document_contract_example",
  "status": "active",
  "counterparty_name": "Example Organization",
  "counterparty_taxpayer_id": null,
  "value": 14000,
  "currency": "BRL",
  "start_date": "2026-11-01",
  "end_date": "2028-10-31",
  "auto_renew": false,
  "renewal_term_months": 12,
  "notice_period_days": 30,
  "term": 2,
  "owner_id": null,
  "metadata": { "crm_stage": "won" },
  "external_references": [{ "system": "crm", "id": "record-123" }],
  "created_at": "2026-10-28T12:00:00Z",
  "updated_at": "2026-10-28T12:05:00Z"
}
```

#### Contract termination request

```json
{ "reason": "Agreement ended", "updated_at": "2026-10-28T12:05:00Z" }
```

Both fields are optional; omission sends `{}`. Reason accepts null or up to 500
characters; the API removes HTML and records it in the termination event.

#### Contract termination response

```json
{
  "resource": "document_contract",
  "document_id": "document_contract_example",
  "status": "terminated",
  "counterparty_name": "Example Organization",
  "counterparty_taxpayer_id": null,
  "value": 14000,
  "currency": "BRL",
  "start_date": "2026-11-01",
  "end_date": "2028-10-31",
  "auto_renew": false,
  "renewal_term_months": 12,
  "notice_period_days": 30,
  "term": 2,
  "owner_id": null,
  "metadata": { "crm_stage": "won" },
  "external_references": [{ "system": "crm", "id": "record-123" }],
  "created_at": "2026-10-28T12:00:00Z",
  "updated_at": "2026-10-28T12:10:00Z"
}
```

Termination stops the contract's lifecycle alerts; it does not cancel the
signing document. Activity records are available through `documents.activities`.
Validation errors use `400` and an `errors` array of `{ field, code, message }`;
a plan without contract tracking returns `403` on writes. Reads remain available.

### Assignment payloads

#### Assignment list query

```json
{
  "page": 1,
  "perPage": 20,
  "accountId": "account_example",
  "sort": "-created_at"
}
```

The SDK encodes `perPage` as `per-page`.

With an API key, `accountId` is required to select the workspace. OAuth selects
its connected workspace; the explicit filter may be omitted.

#### Create assignment request

Virtual signature request:

```json
{
  "method": "virtual",
  "signers": [
    {
      "id": "sig_01J00000000000000000000000",
      "step": 1,
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "embedded": false
    }
  ],
  "message": "Please sign by Friday.",
  "require_scroll_to_end": true,
  "require_signature_image": true,
  "approvers": [{ "id": "sig_01J00000000000000000000002", "verification_method": "Email" }],
  "allow_handoff": true,
  "hide_signers": true,
  "hide_signer_count": false,
  "expires_at": "2026-09-20T23:59:59Z",
  "copy_receiver_ids": ["sig_01J00000000000000000000001"],
  "reminder": "weekly",
  "max_total_credits": 0
}
```

Collect assignment with a positioned field:

```json
{
  "method": "collect",
  "signers": [
    {
      "id": "sig_01J00000000000000000000000",
      "step": 1,
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "embedded": false
    }
  ],
  "entries": [
    {
      "page_id": "pag_01J00000000000000000000000",
      "fields": [
        {
          "signer_id": "sig_01J00000000000000000000000",
          "field_id": "fld_01J00000000000000000000000",
          "field_name": "Job title",
          "field_required": false,
          "display_settings": {
            "left": 120,
            "top": 300,
            "width": 260,
            "height": 48,
            "fontSize": 16,
            "fontFamily": "Arial",
            "backgroundColor": "#FFFFFF"
          }
        }
      ]
    }
  ],
  "message": "Complete the field and sign.",
  "expires_at": "2026-09-20T23:59:59Z",
  "copy_receiver_ids": [],
  "reminder": null,
  "max_total_credits": 0
}
```

SDK-only input aliases `signerIds`, `signer_ids`, `expiration`, and the deprecated
`copy_receivers` are normalized to `signers: [{ id }]`, `expires_at`, and
`copy_receiver_ids` before the request is sent. A virtual assignment requires a signer and defaults to
`virtual` if the method is omitted. For `collect`, the SDK requires at least
one placed field. You can omit `signers` and use the signer IDs on the fields.
Any explicitly listed signer must own a field. Creation accepts an ISO date
or date-time or Unix seconds for `expires_at`. An omitted value, null, zero or
empty text means no expiration. A null credit ceiling leaves spending uncapped.
Each
`copy_receiver_ids` value is the ID of an existing signer record.
The zero credit ceiling permits only a zero-credit assignment; estimate before
setting a ceiling for paid verification or notification methods.

`reminder` is `daily`, `weekly`, or null/omitted. Automatic reminders are email
only, run on the service's weekday schedule, and stop after the signer signs,
stops them through the reminder link, or the document closes or expires. The
service limits them to five per signer and may restrict them by plan.

`DigitalCertificate` signers require `method: "virtual"`. Their Web PKI flow
completes a virtual signing item, while the ordinary signing endpoint refuses
certificate signers, so a `collect` assignment cannot be completed. Creation
and cost estimation reject a non-virtual method before transport with a
`ConfigurationError` whose stable `code` is
`DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL`. A template with placed signer fields is
also a collect assignment and must not bind a `DigitalCertificate` signer.

`field_name` replaces the field's name on this document only, and `field_required`
overrides its definition's `is_required`. Neither applies to signature, initials
or signature-date fields, and null keeps the definition.

#### Approvers, handoff and hidden signers

| Setting | Effect | Where |
| --- | --- | --- |
| `approvers` | Distinct workspace contacts, verified by `Email` (default) or `Whatsapp`, who must all approve before the first signing step. A rejection stops the document. At least one signer is still required | assignments |
| `allow_handoff` | A verified Email or WhatsApp signer may pass each document to another person once | assignments, envelopes |
| `hide_signers` | Signers do not see each other in what their codes read, their messages and their certified copies. Not with `DigitalCertificate` signers | assignments, envelopes, templates |
| `hide_signer_count` | Also hides how many signers there are, and makes public verification return null counts. Requires `hide_signers: true` | assignments, envelopes, templates |
| `require_signature_image` | Refuses a signature with `400 SignatureMissing` until the signer has a signature image | assignments, envelopes, templates |

All but `require_signature_image` need a paid plan (`403 PlanRestricted`). They
are set at creation or scheduling only. Pass them to the estimate too, which
reports a plan refusal before anything is sent; `require_signature_image` does
not affect it.

#### Signer replacement

The member who sent a document can give a pending signer's place to another
workspace contact. Read the preview first:

```json
{
  "documents": [{ "id": "doc_01J00000000000000000000000", "name": "Contract.pdf" }],
  "channels": ["Email"],
  "credits": 0
}
```

`documents` lists every pending document that moves, which for an envelope is all
of the signer's. The new contact needs an address for each channel. Then send the
IDs back in the same order:

```json
{
  "document_ids": ["doc_01J00000000000000000000000"],
  "signer_id": "sig_01J00000000000000000000003",
  "reason": "The previous signer left the company",
  "max_total_credits": 0
}
```

```ts
const preview = await client.assignments.previewSignerReplacement(documentId, signerId);
await client.assignments.replaceSigner(documentId, signerId, {
  document_ids: preview.documents.map(({ id }) => id),
  signer_id: newSignerId,
  reason: "The previous signer left the company",
  max_total_credits: preview.credits,
});
```

`reason` has up to 255 characters, without HTML. The previous signer's links stop
working and the new one is invited when their step starts. `403` means the caller
is not the sender, the signer is embedded, an approver or verified by another
method, or the plan lacks the feature. `409` means the list, the recipient or the
price changed: nothing was replaced, so read the preview again. The events are
`signer_replaced` for the sender's replacement and `signer_handoff` for the
[signer's own](#signer-handoff).

#### Estimate assignment cost request

```json
{
  "method": "virtual",
  "signers": [
    {
      "verification_method": "Email",
      "notification_methods": ["Email"]
    }
  ],
  "approvers": [{ "id": "sig_01J00000000000000000000002", "verification_method": "Email" }],
  "allow_handoff": true,
  "hide_signers": true,
  "hide_signer_count": false
}
```

`signers` is required with either method and checked before sending; `entries` is
optional, also for `collect`. Each signer may be `{}` to price the Email default. Pass the same IDs, steps, embedding and channels as
creation. One contact in two explicit capacities is priced once. Both entries
must use the same ID, verification, notification, step and embedding settings.
For `collect`, label each of that contact’s fields with its `sign_as` and place
at least one field for each capacity. For example, estimate this virtual assignment
and then send the same body to `assignments.create` with a credit ceiling.

```json
{
  "method": "virtual",
  "signers": [
    { "id": "s1", "sign_as": "Sign", "step": 1, "embedded": false },
    { "id": "s1", "sign_as": "Witness", "step": 1, "embedded": false }
  ]
}
```

#### Reset expiration request

```json
{
  "expires_at": "2026-09-20T23:59:59Z"
}
```

The key is required. Reset, assignment and template creation accept ISO dates,
date-times or Unix seconds at least one hour ahead, up to 2106-02-07T06:28:15Z.
Dates alone mean 23:59 UTC. Null, zero or empty text removes expiration.

#### Sign assignment request

For immediate or scheduled assignments, set `require_scroll_to_end: true` to
require the signing page to record scrolling. Omission, null or false disables
it. Request `expand: "require_scroll_to_end"` in `signature.signContext`.
An open code returns the [signing document](#signer-branding-and-closed-access)
with a boolean `require_scroll_to_end`. Closed codes omit the flag.

Only after the signer reaches the end, pass `{ scrolled_to_end: true }` as the
last argument of `signature.sign`, `assignments.sign` or `signature.signMultiple`.
For a batch, wait for every required document. The option adds the query
`scrolled_to_end=true`. The service records the declaration on the certificate.
A missing required declaration returns `400 ScrollToEndRequired` without signing.
A successful submission resolves to `void`.

The single-document request body is an array.

```json
[
  {
    "itemId": "itm_01J00000000000000000000000",
    "fieldId": "fld_01J00000000000000000000000",
    "pageId": "pag_01J00000000000000000000000",
    "value": "Approved"
  }
]
```

For virtual assignments without collect fields, send `[]`. Send a JSON boolean
for a checkbox (true when required), an exact option for a choice, and a string
or number for numeric fields. Omit `value` or use null for an empty optional field.
The service stamps stored signatures, initials and the signing date.

#### Decline request

```json
{
  "decline_reason": "Terms were not accepted"
}
```

#### Multiple document action requests

Sign:

```json
{
  "document_ids": [
    "doc_01J00000000000000000000000",
    "doc_01J00000000000000000000001"
  ]
}
```

Decline:

```json
{
  "document_ids": [
    "doc_01J00000000000000000000000",
    "doc_01J00000000000000000000001"
  ],
  "decline_reason": "Terms were not accepted"
}
```

#### Assignment response

```json
{
  "resource": "assignment",
  "id": "asn_01J00000000000000000000000",
  "document_id": "doc_01J00000000000000000000000",
  "sender_email": "owner@example.test",
  "method": "virtual",
  "status": "pending",
  "expiration": "2026-09-20T23:59:59Z",
  "expires_at": "2026-09-20T23:59:59Z",
  "message": "Please sign by Friday.",
  "signers": [
    {
      "id": "sig_01J00000000000000000000000",
      "full_name": "Example Signer",
      "email": "signer@example.test",
      "whatsapp_phone_number": "+5511999999999",
      "government_id": "12345678909",
      "has_accepted_terms": true,
      "has_signature": true,
      "has_initial": true,
      "completed": false,
      "notification_history": [],
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "step": 1,
      "notified": true
    }
  ],
  "copy_receivers": [],
  "items": [],
  "summary": {
    "signer_count": 1,
    "completed_count": 0,
    "signers": [
      {
        "id": "sig_01J00000000000000000000000",
        "full_name": "Example Signer",
        "email": "signer@example.test",
        "whatsapp_phone_number": "+5511999999999",
        "has_accepted_terms": true,
        "completed": false
      }
    ]
  },
  "signing_urls": [
    {
      "signer_id": "sig_01J00000000000000000000000",
      "url": "https://api.assinafy.com.br/v1/sign/doc_01J00000000000000000000000?email=signer@example.test",
      "embedded": false
    }
  ],
  "completed_at": null,
  "created_at": "2026-08-20T14:31:00Z",
  "updated_at": "2026-08-20T14:31:00Z"
}
```

`Assignment.document_id` and `sender_email` may be null in list responses.

#### Resend response

```json
{
  "is_sent": true,
  "document_id": "doc_01J00000000000000000000000",
  "signer_id": "sig_01J00000000000000000000000"
}
```

#### WhatsApp notification response

```json
[
  {
    "sent_at": "2026-08-20T15:00:00Z",
    "header": "Signature requested",
    "body": "Please sign contract.pdf",
    "buttons": [
      {
        "text": "Open document",
        "url": "https://example.com/sign?signer-access-code=placeholder"
      }
    ],
    "phone_number": "+5511999999999",
    "signer_id": "sig_01J00000000000000000000000"
  }
]
```

WhatsApp notification URLs can contain bearer access/verification codes; keep
them out of logs. The SDK accepts legacy
numeric `sent_at` values as well as the documented ISO timestamp.

### Identity verification payloads

`IdDocumentFaceMatchBasic` requires the account's identity-verification feature
and a signer with a valid CPF in `government_id`. It accepts exactly one
notification channel, `Email` or `Whatsapp`; use cost estimation for the current
per-signer fee plus notification. Both assignment and template methods accept
this verification method.

Read `signature.self(accessCode).verification_method` before choosing between
OTP, hosted identity capture and the certificate browser flow. For hosted
capture, obtain the signer's explicit biometric-processing consent before
starting a session. Workspace credentials are never attached to signer requests.

#### Identity verification response

`signature.getIdentityVerification(accessCode)` has no request body and returns:

```json
{
  "can_start": false,
  "status": "Pending",
  "url": "https://example.test/capture/session#t=placeholder",
  "expires_at": "2026-10-17T21:18:47Z",
  "completed_at": null
}
```

`status` is nullable before a session exists. States are `Pending`, `InReview`,
`Approved`, `Declined`, `Expired` and `Abandoned`. The URL is nullable and is
available only during `Pending`; expiry and completion timestamps are nullable.
The capture URL is a bearer credential: open it unchanged, including the
fragment, and keep it out of logs and browser storage.

#### Start identity verification request

`signature.startIdentityVerification(accessCode, input)` sends only:

```json
{
  "consent": true
}
```

Missing or false consent rejects with `ConfigurationError` before any request.
The application must obtain consent from the signer; never infer it. Start only
when `can_start` is true: before the first session or after `Expired`. Restarting
an expired capture does not charge again. A resend preserves a live session.
`Declined` or `Abandoned` requires a new document and assignment. Session creation
is never retried.

#### Identity verification session response

```json
{
  "id": "identity-session-1",
  "url": "https://example.test/capture/session#t=placeholder",
  "expires_at": "2026-10-17T21:18:47Z"
}
```

`expires_at` may be null. When hosted capture completes, read the verification
state again. `Approved` and `InReview` allow the signer to continue through
`signContext`, data confirmation, terms acceptance and signing. `InReview`
holds certification, so a fully signed document enters `pending_identity_review`.

#### Signer identity review response

`assignments.getSignerIdentityReview(documentId, assignmentId, signerId)` has no
request body and uses workspace credentials. It and `reviewSignerIdentity`
return this shape:

```json
{
  "id": "identity-session-1",
  "status": "InReview",
  "provider": "AssinafyVerify",
  "verification_method": "IdDocumentFaceMatchBasic",
  "reason_codes": [{ "code": "NAME_MISMATCH", "description": "Name requires confirmation" }],
  "evidence_available": true,
  "expected": { "name": "Example Signer", "cpf": "52998224725" },
  "document": { "type": "CNH", "name": "Example Signer", "cpf": "52998224725" },
  "matches": { "cpf": true, "name": 0.52, "birth_date": null },
  "checks": [{ "name": "name", "result": "review", "score": 0.52, "reasons": ["NAME_MISMATCH"] }],
  "images": ["document_front", "document_back", "face"],
  "ruleset_version": "2026-10-12.2",
  "evidence_sha256": "9f2c0d6e4b1a8c3f5e7d9b0a2c4e6f8a1b3d5f7091e2c4a6b8d0f2e4a6c8e0b2",
  "reviewed_by": null,
  "reviewed_at": null,
  "review_note": null,
  "completed_at": null
}
```

Evidence details may be omitted or null when unavailable. `matches.name` is
similarity from 0 to 1; the other matches are nullable booleans. Unknown reason
codes remain strings. A completed review records `reviewed_by: { id, name }`,
`reviewed_at`, `review_note` and `completed_at`; `images` becomes empty. Provider
approval without an account review has no evidence here: its summary is on the
`signer_identity_verified` activity.

#### Identity review image request

Call `assignments.downloadSignerIdentityReviewImage(documentId, assignmentId,
signerId, name)` with one of the names listed in `review.images`:
`document_front`, `document_back`, `document_pdf` or `face`. No request body.
The SDK returns the untouched binary `Response`: `image/jpeg`, `image/png` or
`application/pdf`, with `Cache-Control: no-store`. Images are fetched from the
provider and are available only during `InReview`; after a decision, every image
returns `404`. Do not persist biometric evidence or expose it to an LLM tool.

#### Identity review decision request

`assignments.reviewSignerIdentity(documentId, assignmentId, signerId, input)`:

```json
{
  "decision": "Approved",
  "note": "Identity confirmed with supporting information."
}
```

`decision` is required: `Approved` or `Rejected`. `note` is optional, nullable,
and at most 2,000 characters. It is recorded in the activity log and sent to the
provider, never shown to the signer. The response is `SignerIdentityReview` above.
The verification must be `InReview` and the document must be `pending_signature`
or `pending_identity_review`; otherwise the API returns `400`.

Approval allows certification once every signer finishes and every outstanding
review is approved. Rejection cancels the document (`rejected_by_user`) and
notifies every signer and copy receiver. A review decision itself sends no
separate message to the signer.

### Field payloads

#### Field list query

```json
{
  "include_inactive": true,
  "include_standard": true
}
```

These are the only query parameters published for the field-list operation.

#### Create field request

```json
{
  "type": "text",
  "name": "Approval code",
  "regex": "/^[A-Z]{3}-[0-9]{3}$/",
  "is_required": true
}
```

Only `name` and `type` are required for text. Both `is_active` and `is_required`
default to true. A choice field needs 2–20 distinct Windows-1252 options of at
most 100 characters each. Use plain text without surrounding whitespace, control
characters, angle brackets or HTML entities. Use `menu` (default) or `radio`.

```json
{
  "name": "Billing cycle",
  "type": "choice",
  "choices": ["Monthly", "Yearly"],
  "display": "radio",
  "is_active": true,
  "is_required": false
}
```

#### Update field request

Request body:

```json
{
  "name": "Approval reference",
  "regex": "/^[A-Z]{3}-[0-9]{4}$/",
  "is_active": true
}
```

Updates accept any subset of the creation fields. For example,
`{"choices":["Quarterly","Yearly"],"display":null,"is_required":true}`
resets a choice field to a menu. Existing assignments keep their original
options. Both operations return a [field definition](#field-response).

#### Signer document access

Pass `{ accessCode }` in the options below to use only the signer credential.
The SDK sends it as `signer-access-code` in the query and omits the workspace
headers. A blank code or an explicit `{ accessCode: undefined }` rejects
before a request. Omit the option for workspace access.

```ts
const options = { accessCode };
const doc = await client.documents.get(documentId, options);
const original = await client.documents.download(documentId, "original", options);
const thumbnail = await client.documents.thumbnail(documentId, options);
const image = await client.documents.downloadPage(documentId, pageId, options);
const single = await client.fields.validate(accountId, fieldId, value, options);
const batch = await client.fields.validateMultiple(accountId, [{ field_id: fieldId, value }], options);
```

`SignerDocument` has the [document response](#document-response) shape
with only the signer's own assignment items. The assignment omits `signers`,
`signing_urls`, `copy_receivers` and `summary`. Envelope expansion is for
workspace reads. Downloads return raw responses. A signer may download only
the original PDF through either download route. Other artifacts return 403.
Signed page and thumbnail renders are workspace-only. Signer codes return 404 for those renders.
Certified copies go to the original notification channel.

`signature.downloadDocument(signerId, documentId, "original", accessCode)`
uses the same signer query and sends no body. A legacy link without a code
returns a 302 that surfaces as `ApiError`. The SDK does not follow it.

#### Validate field request

```json
{
  "value": "ABC-123"
}
```

`value` is deliberately typed `unknown`: its representation depends on the
field type. Both validation methods take optional [signer credentials](#signer-document-access).

#### Validate multiple fields request

The body itself is an array:

```json
[
  {
    "field_id": "fld_01J00000000000000000000000",
    "value": "ABC-123"
  },
  {
    "field_id": "fld_01J00000000000000000000001",
    "value": true
  }
]
```

#### Field response

```json
{
  "resource": "field_definition",
  "id": "fld_01J00000000000000000000000",
  "name": "Billing cycle",
  "type": "choice",
  "choices": ["Quarterly", "Yearly"],
  "display": "menu",
  "regex": null,
  "is_pre_defined": false,
  "is_active": true,
  "is_required": true,
  "is_standard": false,
  "is_read_only": false,
  "is_visible": true
}
```

#### Field validation response

Single-field result:

```json
{
  "field_id": "fld_01J00000000000000000000000",
  "type": "text",
  "success": true,
  "error_message": ""
}
```

Multiple validation returns an array of the same shape, in request order.

#### Field type response

```json
[
  {
    "type": "text",
    "name": "Text"
  },
  {
    "type": "signature",
    "name": "Signature"
  }
]
```

Use the returned catalog rather than hard-coding a closed enum.

### Signer-flow payloads

#### Verify OTP request

The wire key is hyphenated:

```json
{
  "verification-code": "123456"
}
```

#### Signer workflow

`signature.getWorkflow(accessCode)` tells a verified participant what they can do:

```json
{
  "role": "signer",
  "handoff": {
    "documents": [{ "id": "doc_01J00000000000000000000000", "name": "Contract.pdf" }],
    "channels": ["Email"],
    "credits": 0
  }
}
```

`handoff` is null when the sender did not allow it or it is no longer possible.

#### Approvals

An `approver` reviews instead of signing: `signature.approve(accessCode)`, or
`signature.decline(documentId, assignmentId, accessCode, reason)` to reject. When
the document requires scrolling, send this body only after the approver reaches
its end:

```json
{ "scrolled_to_end": true }
```

`409` means the review is no longer pending or the code is not an approver's. The
events are `document_approved` and `approval_rejected`.

#### Signer handoff

`signature.handoff(accessCode, input)` passes all of `handoff.documents`, in
order, to a person who is not yet a contact of the workspace:

```json
{
  "document_ids": ["doc_01J00000000000000000000000"],
  "full_name": "New Signer",
  "reason": "New person responsible for this contract",
  "email": "new-signer@example.test",
  "whatsapp_phone_number": "+5511999999999"
}
```

Send `email` and `whatsapp_phone_number` for the channels listed; the API ignores
the others. The signer's own links stop working, the new person is invited, and
whoever receives a document cannot pass it on again.

#### Stop automatic reminders

`signature.stopReminders(accessCode)` sends no body. It stops automatic
reminders for that signing request, or for the whole envelope when the document
belongs to one. Manual reminders and the deadline notice continue. The call is
idempotent; the API returns `[]` and the SDK resolves `undefined`. A sequential
step that has not started returns `400`, an unknown code `401`, and a closed
request `410`.

#### Signature upload request

The request body is raw PNG bytes, not JSON or multipart data.
The `type` query is optional:

```text
POST /signature?signer-access-code=REDACTED&reuse=false
Content-Type: image/png

<binary image bytes>
```

Use the shorter overload to omit `type`; when supplied, it is usually
`signature` or `initial`. The older explicit-`undefined` form remains accepted.
`reuse=true` asks the service to reuse the signer's saved image. The method
accepts an explicit `contentType`; use `image/png` for the documented request
format.

#### Sign context query

```json
{
  "hasAcceptedTerms": true,
  "expand": ["envelope", "require_scroll_to_end"],
  "document_id": "doc_2"
}
```

The SDK encodes `hasAcceptedTerms` as `has_accepted_terms=true` alongside the signer
access code; `expand` and `document_id` retain their names. All three options are
optional. Arrays use comma-separated expansions. `document_id` selects another document in this signer's envelope.
Calling `signContext()` marks the document as viewed. Do not use it
as a side-effect-free readiness probe.

The endpoint returns `409` while the document is still being prepared. The
transport does not retry `409`, so use bounded backoff in the application:

```ts
async function loadSignContext(accessCode: string, attempts = 6) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await publicClient.signature.signContext(accessCode);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || attempt === attempts - 1) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(500 * 2 ** attempt, 5_000)));
    }
  }
  throw new Error("Document did not become ready");
}
```

For a signer whose verification method is `DigitalCertificate`, confirm the
signer's data and accept the terms before calling `signContext()`; otherwise the
endpoint returns `400`. `hasAcceptedTerms: true` on `signContext()` is too late
to satisfy that precondition. Use `signers.confirmDataForDocument(documentId, accessCode, { has_accepted_terms: true })`
first, or accept terms separately with `signature.acceptTerms()`.

#### Signer document search query

```json
{
  "search": "contract",
  "envelope_id": "envelope_example",
  "status": ["pending_signature", "certificated"],
  "method": "virtual",
  "tags": ["tag1"],
  "sort": "-updated_at",
  "page": 1,
  "perPage": 20
}
```

All fields are optional and shared with the signer-document list. The API ignores
`tags` with a signer code. Signer-code responses add `is_readable`: whether that
code can open the document now. For compatibility, a string is accepted as shorthand
for `{ "search": "..." }`. Signer-authenticated calls encode the same query
alongside the signer access code.

### Webhook payloads

#### Delivered webhook event

After verifying the raw body with `verifyStandardWebhook`, parse it as
`WebhookEvent`. The body is independent of the REST response envelope:

```json
{
  "id": 12345,
  "event": "document_contract_updated",
  "message": null,
  "payload": { "document_id": "document_contract_example" },
  "origin": { "ip": "203.0.113.7", "user-agent": "example-integration/1.0" },
  "created_at": 1793188800,
  "subject": { "type": "User", "id": "user_example" },
  "object": { "type": "Document", "id": "document_contract_example", "has_contract": true },
  "account_id": "account_example"
}
```

`id`, `event`, `created_at`, `subject`, `object` and `account_id` are required.
`message`, `payload` and `origin` may be omitted or null. Payload keys vary by
event. Subject/object are polymorphic records with resource-specific fields.
They are serialized from current state at delivery time; their `*_at` fields
and the top-level `created_at` are Unix seconds, unlike REST ISO timestamps.
Deduplicate by the `webhook-id` header, which separates deliveries to different
endpoints. List current event identifiers with `webhooks.listEventTypes`.

Contract events include `document_contract_updated`,
`document_contract_amendment_updated`, `document_contract_amended`,
`document_contract_renewal_notice`, `document_contract_expiring`,
`document_contract_expired`, `document_contract_renewed` and
`document_contract_terminated`. Recover missed events through the document's
activities and the contract list ordered by `-updated_at`.

`signature_reminder_sent` records an automatic email reminder. Its document is
both subject and object, and its payload identifies the signer. Each accepted
automatic reminder also emits `signature_requested`.

Approval, transfer and delivery events: `document_approved`, `approval_rejected`,
`signer_handoff`, `signer_replaced`, `signature_request_delivered`,
`signature_request_delivery_failed`, `signature_request_opened`,
`document_expiring` and `document_expired`.

#### Webhook endpoint request

`createEndpoint` requires `url`, `email`, and `events`; `updateEndpoint` sends
only the fields given:

```json
{
  "url": "https://example.com/webhooks/assinafy",
  "email": "webhooks@example.test",
  "events": ["document_ready", "signer_signed_document"],
  "name": "ERP",
  "is_active": true,
  "signing_enabled": true
}
```

`is_active` defaults to `true` and `signing_enabled` to `false`. Turning
`signing_enabled` on keeps an existing secret or creates one; turning it off
discards the secret.

#### Webhook endpoint response

```json
{
  "id": "65f1c2a9b3e4d5f60718293a4b5c6d7e",
  "name": "ERP",
  "url": "https://example.com/webhooks/assinafy",
  "email": "webhooks@example.test",
  "events": [
    "document_ready",
    "signer_signed_document"
  ],
  "is_active": true,
  "signing_enabled": true,
  "created_at": "2026-10-01T12:00:00Z",
  "updated_at": "2026-10-01T12:00:00Z",
  "is_held": false,
  "held_since": null
}
```

`listEndpoints` returns an array of these, oldest first. Its optional `{ url }`
query filters by exact registered URL. Create/update responses may additionally
include a generated `secret`; list/get do not reveal the stored secret.
`is_held` and `held_since` describe paused delivery following repeated failures.

#### Delete webhook endpoint by URL request

```ts
await client.webhooks.deleteEndpointByUrl(accountId, "https://example.test/webhooks/assinafy");
```

The exact registered URL is encoded in the `url` query parameter; there is no
request body. Requires `webhooks:write` for OAuth. The endpoint is deleted and
its slot freed; the SDK resolves with `undefined`. A missing/blank URL rejects
before transport, and an unregistered URL receives `404`. Endpoint deletion by
ID remains available through `deleteEndpoint`.

#### Webhook endpoint secret response

```json
{
  "secret": "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"
}
```

Both secret methods answer `400` when signing is disabled. Reading an existing
secret is unavailable to OAuth applications. Rotation accepts OAuth with
`webhooks:write` and returns the new secret once. The old secret stops signing
immediately unless [`keep_previous: true`](#webhook-rotation-overlap-and-test-delivery)
retains it for 24 hours alongside the new secret.
Creating an endpoint with signing enabled, or enabling signing on an existing
endpoint, also returns a newly generated `secret` once; store it securely.

#### Verifying a signed delivery

Each delivery carries `webhook-id` (stable across retries of one event to one
endpoint — deduplicate on it), `webhook-timestamp` (Unix seconds) and, when
signing is enabled, `webhook-signature`. `verifyStandardWebhook` (from
`@assinafy/chat-sdk/adapters`) checks the signature over the **raw** body and
rejects timestamps more than `toleranceSeconds` (default 300) from the clock:

```ts
import { verifyStandardWebhook, WebhookSignatureError } from "@assinafy/chat-sdk";

verifyStandardWebhook({
  secret: process.env.ASSINAFY_WEBHOOK_SECRET!, // "whsec_…"
  id: req.headers["webhook-id"],
  timestamp: req.headers["webhook-timestamp"],
  signature: req.headers["webhook-signature"],
  body: rawBody, // string or Uint8Array, never re-serialized JSON
});
```

It returns `true` or throws `WebhookSignatureError`; answer `401` on the error.

#### Webhook subscription request

```json
{
  "events": [
    "document_uploaded",
    "signer_signed_document",
    "document_processing_failed"
  ],
  "is_active": true,
  "url": "https://example.com/webhooks/assinafy",
  "email": "webhooks@example.test"
}
```

Known event IDs are typed, and the type also accepts new event strings.

#### Webhook subscription response

```json
{
  "id": "whs_01J00000000000000000000000",
  "events": [
    "document_uploaded",
    "signer_signed_document",
    "document_processing_failed"
  ],
  "is_active": true,
  "url": "https://example.com/webhooks/assinafy",
  "email": "webhooks@example.test",
  "created_at": "2026-08-20T14:30:00Z",
  "updated_at": "2026-08-20T14:35:00Z",
  "is_held": false,
  "held_since": null
}
```

`getSubscription()` and `updateSubscription()` act on the account's oldest
endpoint. `getSubscription()` returns `null` when no endpoint exists. Existing,
incompletely configured records can contain `null` for `url`, `email`, or
`updated_at`.

#### Webhook event type response

```json
[
  {
    "id": "document_uploaded",
    "description": "A document was uploaded"
  },
  {
    "id": "signer_signed_document",
    "description": "A signer completed a document"
  }
]
```

#### Webhook dispatch list query

```json
{
  "endpoint_id": "65f1c2a9b3e4d5f60718293a4b5c6d7e",
  "event": "signer_signed_document",
  "delivered": false,
  "from": 1787184000,
  "to": 1787270399,
  "sort": "-created_at",
  "page": 1,
  "perPage": 20
}
```

`from` and `to` are Unix timestamps. `sort` takes `created_at` or `delivered`. The SDK encodes `perPage` as `per-page`.

#### Webhook dispatch response

```json
{
  "resource": "webhook_dispatch",
  "id": "whd_01J00000000000000000000000",
  "event": "signer_signed_document",
  "activity_id": 4812,
  "endpoint": "https://example.com/webhooks/assinafy",
  "endpoint_id": "65f1c2a9b3e4d5f60718293a4b5c6d7e",
  "payload": {
    "document_id": "doc_01J00000000000000000000000",
    "signer_id": "sig_01J00000000000000000000000"
  },
  "delivered": true,
  "http_status": 200,
  "response_body": "ok",
  "error": null,
  "created_at": "2026-08-20T15:00:00Z",
  "updated_at": "2026-08-20T15:00:01Z",
  "webhook_id": "msg_example",
  "attempt": 1,
  "kind": "scheduled",
  "will_retry": false
}
```

For an unsuccessful or not-yet-attempted dispatch, `endpoint`, `payload`,
`http_status`, `response_body`, and `error` may be `null` as represented by the
SDK type.

## Low-level client API

Most applications should use `AssinafyClient`. The transport remains public for
custom or newly published endpoints.

### `AssinafyClient`

| Member | Contract |
| --- | --- |
| `new AssinafyClient(options?)` | Builds all resource properties. `apiKey` and `accessToken` are mutually exclusive; production is the default base URL. |
| `AssinafyClient.fromEnv(env?)` | Reads `ASSINAFY_API_KEY`, `ASSINAFY_ACCESS_TOKEN`, `ASSINAFY_BASE_URL`, and `ASSINAFY_ACCOUNT_ID`; returns an unauthenticated client if neither credential exists. |
| `accountId` | The optional default account ID supplied by the caller. Resource methods still take explicit account IDs. |
| `http` | Configured `HttpClient` instance for advanced calls. |
| `accounts`, `assignments`, `auth`, `contracts`, `documents`, `embedded`, `envelopes`, `fields`, `oauth`, `signature`, `signers`, `tags`, `teams`, `templates`, `users`, `webhooks` | Stateless resource instances documented above. |

Complete constructor example:

```ts
const client = new AssinafyClient({
  baseUrl: "https://api.assinafy.com.br/v1",
  apiKey: "api-key",
  accountId: "acc_01J00000000000000000000000",
  maxRetries: 2,
  retryBaseDelayMs: 250,
  userAgent: "acme-signing-service/1.0.0",
  fetch: globalThis.fetch,
  onRateLimit(limit) {
    console.log(limit.limit, limit.remaining, limit.resetSeconds);
  },
});
```

### `HttpClient`

```ts
const http = new HttpClient({
  baseUrl: "https://api.assinafy.com.br/v1",
  auth: { kind: "apiKey", apiKey: "api-key" },
  maxRetries: 2,
  retryBaseDelayMs: 250,
});
```

| Method | Request | Return |
| --- | --- | --- |
| `fork({ baseUrl?, auth? }?)` | Clone URL/auth configuration while preserving fetch, retries, User-Agent, and rate-limit observer | `HttpClient` |
| `get<T>(path, init?)` | `GET`; no automatic body | unwrapped `Promise<T>` |
| `post<T>(path, body?, init?)` | JSON `POST` unless `init` supplies a specialized body | unwrapped `Promise<T>` |
| `put<T>(path, body?, init?)` | JSON `PUT` unless `init` supplies a specialized body | unwrapped `Promise<T>` |
| `patch<T>(path, body?, init?)` | JSON `PATCH` unless `init` supplies a specialized body | unwrapped `Promise<T>` |
| `delete<T>(path, init?)` | `DELETE` | unwrapped `Promise<T>` |
| `getPage<T>(path, init?)` | paginated `GET` | `Promise<Page<T>>` |
| `request<T>(path, init?)` | parsed request with metadata | `Promise<{ data, message?, status, rateLimit?, pagination?, headers }>` |
| `rawRequest(path, init?)` | unparsed request, used for binary artifacts | native `Promise<Response>` |

`baseUrl` must be an absolute HTTPS URL without embedded credentials, query, or
fragment. Plain HTTP is accepted only for `localhost`, `127.0.0.1`, and `::1`.
`maxRetries` must be a non-negative integer; `retryBaseDelayMs` must be a finite
non-negative number. Absolute request URLs are accepted only when their origin
exactly matches `baseUrl`. Redirects are refused—even if
`RequestInit.redirect` requests following—so a custom authentication header
cannot cross origins through a redirect.
`withQuery(path, values)` serializes defined scalar/array values using
`URLSearchParams`:

```ts
const path = withQuery("/accounts", { page: 2, "per-page": 50 });
// /accounts?page=2&per-page=50
```

## Chat orchestration API

Import these symbols from `@assinafy/chat-sdk`.

### `Chat`

```ts
const chat = new Chat({
  userName: "Assinafy Bot",
  adapters: { memory },
  state: new MemoryStateAdapter(),
  client,
  defaultAdapter: "memory",
});
```

Only `userName` and a non-empty `adapters` object are required. State defaults
to a process-local `MemoryStateAdapter`; the default adapter is the first entry.

| Method | Input | Result / behavior |
| --- | --- | --- |
| `whenReady()` | none | `Promise<void>` after every adapter has initialized |
| `onNewMention(handler)` | `(thread, message) => …` | Registers handler; returns `this` |
| `onSubscribedMessage(handler)` | `(thread, message) => …` | Registers handler; returns `this` |
| `onNewMessage(pattern, handler)` | `RegExp`, message handler | Registers handler; returns `this` |
| `onAction(handler)` | `(thread, action) => …` | Registers handler; returns `this` |
| `onCommand(name, handler)` | command string or `RegExp` | Registers `/name` and `!name`, or the supplied pattern; returns `this` |
| `onFallback(handler)` | message handler | Sets the unmatched-message handler; returns `this` |
| `openThread(recipient, adapterName?)` | platform recipient and optional adapter | Opens a DM and returns `Promise<Thread>` |
| `thread(adapterName, threadId)` | adapter key and platform thread ID | Synchronous `Thread` reference |
| `post(adapterName, threadId, body)` | [`MessageBody`](#message-and-action-payloads) | `Promise<void>` after posting |
| `processMessage(adapter, message)` | adapter and [`IncomingMessage`](#message-and-action-payloads) | Dispatches one message; `Promise<void>` |
| `processAction(adapter, action)` | adapter and [`IncomingAction`](#message-and-action-payloads) | Dispatches one action; `Promise<void>` |
| `disconnect()` | none | Calls every optional adapter teardown; rejects with the first teardown error after all settle |

Message dispatch priority is command, matching `onNewMessage` patterns,
subscribed-thread handlers, mention handlers, then fallback. All matching
`onNewMessage`, subscribed, mention, or action handlers run in registration
order; command and fallback dispatch stop after their selected handler path.

### `Thread`

Handlers receive a `Thread`; applications can also construct one with its
`id`, `adapter`, `state`, and optional `originatingMessage`.

| Method | Input | Result |
| --- | --- | --- |
| `post(body)` | string, card, or structured message | `Promise<SentMessage>` |
| `subscribe()` | none | `Promise<void>` |
| `unsubscribe()` | none | `Promise<void>` |
| `isSubscribed()` | none | `Promise<boolean>` |
| `get<T>(key)` | string key | `Promise<T \| undefined>` |
| `set<T>(key, value)` | string key and serializable/backend-supported value | `Promise<void>` |
| `delete(key)` | string key | `Promise<void>` |

### Message and action payloads

`IncomingMessage` is a runtime object; `sentAt` is a `Date`, not an ISO string:

```ts
const message: IncomingMessage = {
  id: "msg-123",
  threadId: "thread-456",
  text: "Please show document status",
  author: {
    id: "user-789",
    displayName: "Example Signer",
    email: "aline@example.test",
    metadata: { tenant: "acme" },
  },
  from: {
    id: "user-789",
    displayName: "Example Signer",
    email: "aline@example.test",
    metadata: { tenant: "acme" },
  },
  isMention: true,
  mentionsBot: true,
  attachments: [
    {
      filename: "contract.pdf",
      contentType: "application/pdf",
      url: "https://example.com/contract.pdf",
      size: 42812,
    },
  ],
  sentAt: new Date("2026-08-20T15:00:00Z"),
  raw: { provider_specific: true },
};
```

`from` and `mentionsBot` are deprecated aliases populated with the same values
as `author` and `isMention`.

```ts
const action: IncomingAction = {
  id: "action-123",
  threadId: "thread-456",
  actionId: "approve",
  value: "doc_01J00000000000000000000000",
  author: { id: "user-789", displayName: "Example Signer" },
  from: { id: "user-789", displayName: "Example Signer" },
  sentAt: new Date("2026-08-20T15:01:00Z"),
  raw: { provider_specific: true },
};
```

Structured outgoing request and adapter response:

```ts
const outgoing: OutgoingMessage = {
  text: "Contract is ready",
  card: Card({ title: "Contract", children: [Text("Ready to sign")] }),
  fallbackText: "Contract is ready to sign",
  attachments: [
    {
      filename: "contract.pdf",
      contentType: "application/pdf",
      url: "https://example.com/contract.pdf",
    },
  ],
};

const sent: SentMessage = {
  id: "platform-message-id",
  threadId: "platform-thread-id",
};
```

## Adapter API

### `ChatAdapter` and `BaseAdapter`

Custom adapters implement `name`, `postMessage()`, and `openDM()`. `BaseAdapter`
stores the `ChatHandle` in `initialize()` and supplies default implementations
of `editMessage`, `deleteMessage`, `addReaction`, `removeReaction`, and
`startTyping` that throw `NotImplementedError`. Override only supported
operations. `disconnect()` is optional.

| Helper | Input | Result |
| --- | --- | --- |
| `unsupported(adapter, operation, reason?)` | three strings | throws `NotImplementedError`; return type `never` |
| `buildIncomingMessage(input)` | message fields | complete `IncomingMessage`, including the deprecated aliases |
| `buildIncomingAction(input)` | action fields | complete `IncomingAction`, including the deprecated `from` alias |
| `verifyWebhookSignature(options)` | secret, raw body, signature, optional timestamp/tolerance/algorithm/encoding/payload builder | literal `true`, or throws `WebhookSignatureError` |
| `isValidWebhookSignature(options)` | same options | boolean; converts every verification failure to `false` |
| `verifyStandardWebhook(options)` | `whsec_` secret, raw body, `webhook-id`, `webhook-timestamp`, `webhook-signature`, optional tolerance | literal `true`, or throws `WebhookSignatureError` — see [Verifying a signed delivery](#verifying-a-signed-delivery) |

Signature verification options, with every property shown:

```ts
const valid = verifyWebhookSignature({
  secret: process.env.WEBHOOK_SECRET!,
  body: rawRequestBody,
  signature: request.headers.get("x-signature")!,
  timestamp: request.headers.get("x-timestamp")!,
  toleranceSeconds: 300,
  algorithm: "sha256",
  encoding: "hex",
  buildPayload: (timestamp, body) => `${timestamp}.${String(body)}`,
});
// valid === true
```

Do not parse or reserialize the body before verification. Empty secrets,
malformed signatures, length mismatches, digest mismatches, invalid timestamps,
invalid or negative tolerances, and timestamps outside the tolerance fail
closed. Hex and base64 digests are supported, as are short algorithm prefixes
such as `v0=` and `sha256=`. Assinafy's own deliveries use the Standard
Webhooks scheme: verify them with `verifyStandardWebhook`, not this helper.

### Memory adapter

`createMemoryAdapter({ name? })` returns a `MemoryAdapter`. `InMemoryAdapter` is
a deprecated class alias.

| Member | Input | Result / behavior |
| --- | --- | --- |
| `initialize(chat)` | `ChatHandle` | wires inbound listeners to the chat dispatcher |
| `postMessage(threadId, message)` | thread ID and `OutgoingMessage` | stores and returns `Promise<SentMessage>` |
| `openDM(recipient)` | recipient string | stable `Promise<string>` thread ID for that recipient |
| `editMessage(threadId, messageId, message)` | identifiers and replacement message | updates captured message; rejects unknown IDs |
| `deleteMessage(threadId, messageId)` | identifiers | removes captured message; unknown IDs are a no-op |
| `addReaction`, `removeReaction`, `startTyping` | interface arguments | no-op promises in memory |
| `onMessage(handler)` | inbound message listener | unsubscribe function |
| `onAction(handler)` | inbound action listener | unsubscribe function |
| `receive(input)` | text plus optional author/thread/mention/attachments | synthesized `Promise<IncomingMessage>` after listeners finish |
| `receiveAction(input)` | action ID/thread plus optional value/author | synthesized `Promise<IncomingAction>` after listeners finish |
| `outbox` | read-only array | captured `RecordedOutgoing[]` |
| `sentCount` | getter | number of captured messages |
| `lastSent` | getter | latest `RecordedOutgoing \| undefined` |
| `reset()` | none | clears outbox and remembered DM threads |

Complete `receive()` input:

```ts
await memory.receive({
  text: "/status doc_01J00000000000000000000000",
  author: {
    id: "user-789",
    displayName: "Example Signer",
    email: "aline@example.test",
    metadata: { tenant: "acme" },
  },
  threadId: "thread-456",
  isMention: true,
  attachments: [
    {
      filename: "notes.txt",
      contentType: "text/plain",
      url: "https://example.com/notes.txt",
      size: 120,
    },
  ],
});
```

## State API

Every `ChatState` implementation provides the following asynchronous methods:

| Method | Result |
| --- | --- |
| `subscribe(threadId, adapter?)` | `Promise<void>` |
| `unsubscribe(threadId, adapter?)` | `Promise<void>` |
| `isSubscribed(threadId, adapter?)` | `Promise<boolean>` |
| `getThreadValue<T>(threadId, key)` | `Promise<T \| undefined>` |
| `setThreadValue<T>(threadId, key, value)` | `Promise<void>` |
| `deleteThreadValue(threadId, key)` | `Promise<void>` |
| `listSubscriptions(adapter?)` | `Promise<ThreadSubscription[]>` |

A subscription row is `{ threadId, adapter?, subscribedAt: Date }`.
`MemoryStateAdapter` implements this contract in process memory;
`InMemoryState` is its deprecated alias. Use a durable shared implementation for
multi-process production deployments.

`Thread.get`, `set` and `delete` pass `JSON.stringify([adapter.name, thread.id])`
as the backend's `threadId`, so equal IDs on different adapters have separate
values. Subscriptions still use the original thread ID plus the adapter argument.
When upgrading from 2.4.x with persisted thread values, migrate each old storage
ID to that tuple for its owning adapter before using `Thread`; direct calls to
`ChatState` keep the IDs supplied by the caller. Existing values are not deleted.
Each adapter registered in a `Chat` must have a unique `name`.

## Card API

All builders return plain JSON-serializable tagged objects. Capitalized names
are canonical; lowercase names are exact aliases. `CardText` aliases `Text`.

| Builder | Input | Returned discriminator | Lowercase alias |
| --- | --- | --- | --- |
| `Card(input)` | `title?`, `subtitle?`, `children`, `accentColor?` | `type: "card"` | `card` |
| `Text(content, { markdown? }?)` | text; `markdown: false` makes `renderMarkdown` escape it | `type: "text"` | `text` |
| `Heading(level, content)` | level `1 \| 2 \| 3`, text | `type: "heading"` | `heading` |
| `Divider()` | none | `type: "divider"` | `divider` |
| `Section(input)` | `label?`, `children` | `type: "section"` | `section` |
| `Fields(entries)` | `{ label, value }[]` | `type: "fields"` | `fields` |
| `LinkButton(input)` | `label`, `url`, `style?` | `type: "link-button"` | `linkButton` |
| `Button(input)` | `id`, `label`, `value?`, `style?`, `actionType?`, `callbackUrl?` | `type: "button"` | `button` |
| `Actions(children)` | action/link buttons | `type: "actions"` | `actions` |
| `Image(input)` | `url`, `alt?` | `type: "image"` | `image` |
| `Table(input)` | `headers`, `rows`, `align?` | `type: "table"` | `table` |
| `Select(input)` | `id`, `label?`, `placeholder?`, `options` | `type: "select"` | `select` |
| `RadioSelect(input)` | `id`, `label?`, `options` | `type: "radio-select"` | `radioSelect` |
| `Option(input)` | `{ label, value }` | returns input unchanged | `option` |
| `DocumentPreview(input)` | `documentId`, `name`, `status`, `thumbnailUrl?`, `signingUrl?` | `type: "document-preview"` | `documentPreview` |
| `SignerStatus(signers)` | `{ name, email?, completed }[]` | `type: "signer-status"` | `signerStatus` |
| `Children(...items)` | elements plus nullable/false conditionals | filtered `CardElement[]` | `children` |

`isCard(value)` is the type guard for `type === "card"`. `renderText(card)`,
`renderMarkdown(card)`, and `renderHtml(card)` return strings; the HTML renderer
escapes values. Adapters may choose which primitives and styling hints they can
represent.

Complete card payload using every primitive:

```json
{
  "type": "card",
  "title": "Document ready",
  "subtitle": "Review and sign",
  "accentColor": "#2563EB",
  "children": [
    { "type": "heading", "level": 2, "content": "Contract.pdf" },
    { "type": "text", "content": "Please review the contract.", "markdown": false },
    {
      "type": "section",
      "label": "Details",
      "children": [{ "type": "divider" }]
    },
    {
      "type": "fields",
      "fields": [{ "label": "Status", "value": "Pending signature" }]
    },
    {
      "type": "actions",
      "children": [
        {
          "type": "link-button",
          "label": "Open",
          "url": "https://example.com/sign?signer-access-code=placeholder",
          "style": "primary"
        },
        {
          "type": "button",
          "id": "decline",
          "label": "Decline",
          "value": "doc_01J00000000000000000000000",
          "style": "danger",
          "actionType": "document",
          "callbackUrl": "https://example.com/actions"
        }
      ]
    },
    { "type": "image", "url": "https://example.com/thumbnail.png", "alt": "Page one" },
    {
      "type": "table",
      "headers": ["Signer", "Status"],
      "rows": [["Example Signer", "Pending"]],
      "align": ["left", "center"]
    },
    {
      "type": "select",
      "id": "assignee",
      "label": "Assignee",
      "placeholder": "Choose a signer",
      "options": [{ "label": "Example Signer", "value": "signer-id" }]
    },
    {
      "type": "radio-select",
      "id": "method",
      "label": "Method",
      "options": [{ "label": "Virtual", "value": "virtual" }]
    },
    {
      "type": "document-preview",
      "documentId": "doc_01J00000000000000000000000",
      "name": "Contract.pdf",
      "status": "pending_signature",
      "thumbnailUrl": "https://example.com/thumbnail.png",
      "signingUrl": "https://app.assinafy.com.br/sign/access-code"
    },
    {
      "type": "signer-status",
      "signers": [
        { "name": "Example Signer", "email": "aline@example.test", "completed": false }
      ]
    }
  ]
}
```

In Markdown, titles, headings and `text` blocks are emitted as written, so they
may contain Markdown. Document and signer names, statuses, fields, options and
table cells are treated as data and escaped.

## AI helper API

The AI subpath has no model-provider dependency. `createChatTools(client,
options?)` returns provider-neutral `ChatTool[]`; each descriptor contains
`name`, `description`, identical `input_schema` and `parameters` JSON Schemas,
and an `execute(args)` method that validates the input before calling the client.

`options.accountId` overrides `client.accountId`. Without either default, every
account-scoped tool requires `accountId`. `include` and `exclude` filter stable
tool names. `runTool(tools, name, args)` finds and executes a tool or throws for
an unknown name. Validation failures reject with `ConfigurationError` before any API request.

`getEndpointSecret` and `rotateEndpointSecret` have no tool on purpose: a
signing secret must not enter a model's context, and rotation requires updating
the receiver's credentials. Create/update webhook tools also remove `secret` from
their results; the REST resource retains it for secure receiver configuration.

The full 41-tool catalog follows. Braces show argument keys; keys suffixed `?`
are optional. Results link to the same unwrapped payloads as the resource
methods.

| Tool | Input object | Result |
| --- | --- | --- |
| `list_signers` | `{ accountId?, search?, page?, perPage? }` | [`Page<Signer>`](#signer-response) |
| `create_signer` | `{ accountId?, full_name, email?, whatsapp_phone_number?, government_id? }` | [`Signer`](#signer-response) |
| `get_signer` | `{ accountId?, signerId }` | [`Signer`](#signer-response) |
| `update_signer` | `{ accountId?, signerId, full_name?, email?, whatsapp_phone_number?, government_id? }` | [`Signer`](#signer-response) |
| `delete_signer` | `{ accountId?, signerId }` | `{ "ok": true }` |
| `list_documents` | `{ accountId?, status?, search?, method?, tags?, sort?, page?, perPage? }` | [`Page<Document>`](#document-response) |
| `get_document` | `{ documentId }` | [`Document`](#document-response) |
| `delete_document` | `{ documentId }`; refuses assigned documents without cancelling them | `{ "ok": true }` |
| `document_activities` | `{ documentId }` | [`DocumentActivity[]`](#document-activity-response) |
| `rename_document` | `{ documentId, name }` | [`Document`](#document-response) |
| `search_documents` | `{ accountId?, search?, status?, page?, perPage? }` | [`Page<Document>`](#document-response) |
| `list_document_statuses` | `{}` | [`DocumentStatus[]`](#document-status-response) |
| `create_assignment` | `{ documentId, method, signers / signer_ids / signerIds, entries?, message?, expires_at?, copy_receiver_ids? / copy_receivers? (deprecated), reminder?, require_scroll_to_end?, require_signature_image?, approvers?, allow_handoff?, hide_signers?, hide_signer_count?, max_total_credits? }`. Virtual requires a signer source. Collect can infer signers from fields | [`Assignment`](#assignment-response) |
| `estimate_assignment_cost` | `{ documentId, method?, signers / signer_ids, entries?, approvers?, allow_handoff?, hide_signers?, hide_signer_count? }` | [`CostEstimate`](#cost-estimate-response) |
| `list_templates` | `{ accountId?, search?, status?, tags?, sort?, page?, perPage? }` | [`Page<Template>`](#template-response) |
| `instantiate_template` | `{ accountId?, templateId, name?, message?, signers, tags?, team_id?, editor_fields?, expires_at?, require_signature_image?, hide_signers?, hide_signer_count?, max_total_credits? }` | [`Document`](#document-response) |
| `list_tags` | `{ accountId?, search? }` | [`Page<Tag>`](#tag-response) |
| `create_tag` | `{ accountId?, name, color? }` | [`Tag`](#tag-response) |
| `tag_document` | `{ accountId?, documentId, tags }`; tag names | [`Tag[]`](#tag-response) |
| `list_fields` | `{ accountId?, include_inactive?, include_standard? }` | [`Page<FieldDefinition>`](#field-response) |
| `create_field` | `{ accountId?, type, name, choices?, display?, regex?, is_required?, is_active? }` | [`FieldDefinition`](#field-response) |
| `get_field` | `{ accountId?, fieldId }` | [`FieldDefinition`](#field-response) |
| `update_field` | `{ accountId?, fieldId, name?, type?, choices?, display?, regex?, is_required?, is_active? }` | [`FieldDefinition`](#field-response) |
| `delete_field` | `{ accountId?, fieldId }` | `{ "ok": true }` |
| `validate_field` | `{ accountId?, fieldId, value }` | [`FieldValidationResult`](#field-validation-response) |
| `validate_fields` | `{ accountId?, entries }` | [`FieldValidationResult[]`](#field-validation-response) |
| `list_field_types` | `{}` | [`FieldType[]`](#field-type-response) |
| `get_webhook_subscription` | `{ accountId? }` | [`WebhookSubscription \| null`](#webhook-subscription-response) |
| `update_webhook_subscription` | `{ accountId?, events, is_active, url, email }` | [`WebhookSubscription`](#webhook-subscription-response) |
| `inactivate_webhook_subscription` | `{ accountId? }` | [`WebhookSubscription`](#webhook-subscription-response) |
| `list_webhook_endpoints` | `{ accountId? }` | [`WebhookEndpoint[]`](#webhook-endpoint-response) |
| `get_webhook_endpoint` | `{ accountId?, endpointId }` | [`WebhookEndpoint`](#webhook-endpoint-response) |
| `create_webhook_endpoint` | `{ accountId?, url, email, events, name?, is_active?, signing_enabled? }` | [`WebhookEndpoint`](#webhook-endpoint-response) |
| `update_webhook_endpoint` | `{ accountId?, endpointId, url?, email?, events?, name?, is_active?, signing_enabled? }` | [`WebhookEndpoint`](#webhook-endpoint-response) |
| `delete_webhook_endpoint` | `{ accountId?, endpointId }` | `{ ok: true }` |
| `list_webhook_event_types` | `{}` | [`WebhookEventTypeInfo[]`](#webhook-event-type-response) |
| `list_webhook_dispatches` | `{ accountId?, endpoint_id?, event?, delivered?, from?, to?, page?, perPage? }` | [`Page<WebhookDispatch>`](#webhook-dispatch-response) |
| `retry_webhook_dispatch` | `{ accountId?, dispatchId }` | [`WebhookDispatch`](#webhook-dispatch-response) |
| `send_public_token` | `{ documentId, recipient }` (sent as `channel: "email"`) | [`SendPublicTokenResult`](#send-public-token-response) |
| `verify_document` | `{ signatureHash }` | [`DocumentVerificationResult`](#document-verification-response) |
| `list_accounts` | `{}` | [`Account[]`](#account-response) |

Signer replacement, handoff, approval and document retention have no tool: they
need the sender's, the participant's or the owner's own decision.

`toAiMessages(history, botUserId?)` converts normalized inbound messages to
`{ role, content, name? }` objects, adds attachment summaries, and marks messages
from `botUserId` as `assistant`. Display names are sanitized to
`[a-zA-Z0-9_-]`; an empty result omits `name`. The complete neutral message
shape is:

```json
{
  "role": "user",
  "content": "Please show the contract.\n\nAttachments:\n- contract.pdf (application/pdf): https://example.com/contract.pdf",
  "tool_call_id": "optional-tool-call-id",
  "name": "Example_Signer"
}
```

`defaultSystemPrompt(botName?)` returns a provider-neutral string instructing
the model to use tools, explain failures, and confirm destructive actions. The
native-fetch Anthropic loop in
[`examples/ai-bot.ts`](https://github.com/assinafy/chat-sdk/blob/main/examples/ai-bot.ts)
shows the full tool-call/result
cycle without adding an LLM SDK dependency.

## SDK conveniences

These helpers do not add HTTP operations: `documents.iterate()` and
`signers.iterate()` page lazily; `auth.listApiKeys()` adapts one key to an array;
`auth.revokeApiKeys()` aliases `deleteApiKey()`; and `assignments.sign()` /
`assignments.decline()` call the same two signer operations as the corresponding
`signature` methods.

<a id="embedded-signing"></a>

## Embedded signing API

`client.embedded` manages iframe origins and single-use signing sessions.
Origin management requires the workspace's embedded-signing plan feature and
is unavailable to OAuth applications; use a workspace API key or an authorized
user's bearer token. Session creation uses workspace authentication. Exchange
is public and sends no workspace credential: its token is the credential.

| Method | HTTP request | Request body | SDK result |
| --- | --- | --- | --- |
| <a id="embedded-list-origins"></a>`embedded.listOrigins(accountId)` | `GET /accounts/{accountId}/embed-origins` | none | [`EmbedOrigin[]`](#embed-origin-response), oldest first |
| <a id="embedded-create-origin"></a>`embedded.createOrigin(accountId, input)` | `POST /accounts/{accountId}/embed-origins` | [`EmbedOriginInput`](#embed-origin-request) | [`EmbedOrigin`](#embed-origin-response) |
| <a id="embedded-update-origin"></a>`embedded.updateOrigin(accountId, originId, input)` | `PUT /accounts/{accountId}/embed-origins/{originId}` | [`EmbedOriginInput`](#embed-origin-request) | [`EmbedOrigin`](#embed-origin-response), same ID |
| <a id="embedded-delete-origin"></a>`embedded.deleteOrigin(accountId, originId)` | `DELETE /accounts/{accountId}/embed-origins/{originId}` | none | `void`; the API's unwrapped body is `[]` |
| <a id="embedded-create-session"></a>`embedded.createSession(documentId, assignmentId, signerId)` | `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/embed-sessions` | none | [`EmbedSession`](#embed-session-response) |
| <a id="embedded-exchange-session"></a>`embedded.exchangeSession(token, input?)` | `POST /embed/sessions/{token}/exchange` | optional [`ExchangeEmbedSessionInput`](#embed-session-exchange-request) | [`EmbedSessionExchange`](#embed-session-exchange-response) |

### Embed origin request

Both create and update accept exactly this body:

```json
{
  "origin": "https://app.example.com"
}
```

An origin is an exact `scheme://host[:port]`, with HTTPS required except for
HTTP on `localhost` and `127.0.0.1`. Paths, queries, fragments, credentials and
wildcards are forbidden. The API lowercases the host and drops a trailing slash
and default port. It permits at most ten origins. Invalid, duplicate or excess
origins return `400`; a plan without the feature returns `403 PlanRestricted`.
Update and delete return `404` for an unknown origin. Removing the last origin
prevents session creation with `409 embed_origins_missing`.

### Embed origin response

Create and update return this object; list returns an array of these objects:

```json
{
  "id": "origin1",
  "origin": "https://app.example.com",
  "created_at": "2026-11-11T12:00:00Z"
}
```

Deletion consumes the API's `[]` response and resolves `undefined`.

### Embed session response

Create the assignment or envelope with `embedded: true` on the intended
signer. Their `signing_urls` entry has `url: null`; obtain a session on the
server and load its URL unchanged in an iframe on an allowed origin:

```json
{
  "url": "https://app.example.com/embed/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "expires_at": "2026-11-11T12:05:00Z"
}
```

The example host is a placeholder: load the actual returned Assinafy URL.
The URL expires in five minutes and opening it consumes its token. Mint a new
session each time the signer opens the page. Creation never returns the signer
access code. Keep these URLs out of logs, browser storage and model tools.

Creation returns `400 embed_not_enabled_for_signer` for a non-embedded signer;
`409 already_signed`, `document_not_ready`, `document_unavailable` or
`embed_origins_missing` when signing cannot start; `403 PlanRestricted` for an
unavailable feature; and `429` after 30 sessions for one signer in an hour.
Wait for metadata processing before manually requesting another session after
`document_not_ready`. The SDK never automatically retries this POST.

### Embed session exchange request

Assinafy's embed page exchanges the token; integrations normally load the
session URL instead of exchanging it themselves. The optional body is:

```json
{
  "parent_origin": "https://app.example.com"
}
```

Omitting `input` sends no request body. Blank tokens reject with
`ConfigurationError` before a request. Exchange uses no API key or bearer
header, even on a configured workspace client.

### Embed session exchange response

```json
{
  "signer_access_code": "example-access-code",
  "signer_id": "signer1",
  "document_id": "document1",
  "verification_method": "Email",
  "embed_origins": ["https://app.example.com"]
}
```

The code is a bearer credential for the embed page. Exchange spends the token
even on `409` when the signer or document cannot sign. Unknown, expired and
already-used tokens return `410 embed_session_invalid`. Never retry an exchange
or expose its result through default LLM tools. The transport redacts the token
in error paths.

<a id="envelopes"></a>

## Envelopes API

`client.envelopes` sends documents together while preserving each document's
assignment, status, certificate and downloads. Reads require OAuth
`documents:read`; mutations and estimates require `documents:write`. A workspace
API key is also accepted. Creation, estimates and adding documents require the
Envelopes plan feature and the selected signing-method features; unavailable
features return `403 PlanRestricted`. Missing OAuth scope returns
`403 InsufficientScope`.

| Method | HTTP request | Request | SDK result |
| --- | --- | --- | --- |
| <a id="envelopes-list"></a>`envelopes.list(accountId, query?)` | `GET /accounts/{accountId}/envelopes` | [`ListEnvelopesQuery`](#envelope-list-request); no body | [`Page<DocumentEnvelope>`](#envelope-list-response) |
| <a id="envelopes-create"></a>`envelopes.create(accountId, input, options?)` | `POST /accounts/{accountId}/envelopes` | [`CreateEnvelopeInput`](#envelope-create-request); optional `options.idempotencyKey` header | [`DocumentEnvelope`](#envelope-response) |
| <a id="envelopes-estimate-cost"></a>`envelopes.estimateCost(accountId, input)` | `POST /accounts/{accountId}/envelopes/estimate-cost` | [`CreateEnvelopeInput`](#envelope-create-request) | [`CostEstimate`](#envelope-cost-response) |
| <a id="envelopes-get"></a>`envelopes.get(accountId, envelopeId)` | `GET /accounts/{accountId}/envelopes/{envelopeId}` | no body | [`DocumentEnvelope`](#envelope-response) |
| <a id="envelopes-remove"></a>`envelopes.remove(accountId, envelopeId)` | `DELETE /accounts/{accountId}/envelopes/{envelopeId}` | no body; envelope must be closed | `void`; API body `[]` |
| <a id="envelopes-update"></a>`envelopes.update(accountId, envelopeId, input)` | `PATCH /accounts/{accountId}/envelopes/{envelopeId}` | [`UpdateEnvelopeInput`](#envelope-update-request) | [`DocumentEnvelope`](#envelope-response) |
| <a id="envelopes-activities"></a>`envelopes.activities(accountId, envelopeId, query?)` | `GET /accounts/{accountId}/envelopes/{envelopeId}/activities` | optional `{ sort, page, perPage }`; no body | [`Page<EnvelopeActivity>`](#envelope-activity-response) |
| <a id="envelopes-download"></a>`envelopes.download(accountId, envelopeId, artifactName)` | `GET /accounts/{accountId}/envelopes/{envelopeId}/download/{artifactName}` | artifact name; no body | raw ZIP [`Response`](#envelope-download-response) |
| <a id="envelopes-cancel"></a>`envelopes.cancel(accountId, envelopeId)` | `PUT /accounts/{accountId}/envelopes/{envelopeId}/cancel` | no body | [`EnvelopeCancellationResult[]`](#envelope-cancellation-response) |
| <a id="envelopes-resend-to-signer"></a>`envelopes.resendToSigner(accountId, envelopeId, signerId)` | `PUT /accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/resend` | no body | [`EnvelopeResendResult`](#envelope-resend-response) |
| <a id="envelopes-add-document"></a>`envelopes.addDocument(accountId, envelopeId, input)` | `POST /accounts/{accountId}/envelopes/{envelopeId}/documents` | [`AddEnvelopeDocumentInput`](#envelope-add-document-request) | [`DocumentEnvelope`](#envelope-response), with the document last |
| <a id="envelopes-remove-document"></a>`envelopes.removeDocument(accountId, envelopeId, documentId)` | `DELETE /accounts/{accountId}/envelopes/{envelopeId}/documents/{documentId}` | no body; document must be cancellable | [`DocumentEnvelope`](#envelope-response), without that document |

### Envelope list request

```json
{
  "search": "Service agreement",
  "status": "open",
  "page": 1,
  "perPage": 20
}
```

The SDK sends these as query parameters (`perPage` becomes `per-page`). Status
is `open` when any document remains open, or `closed` when all are signed,
declined, cancelled, expired or failed. Results are newest first. Pagination
requires positive integers and accepts up to 50.

### Envelope create request

Upload and wait for every document to become `metadata_ready`, create or reuse
the signers, estimate this body, then create with a credit ceiling and a unique
idempotency key. Each signer must belong to the workspace and appear on at
least one document; every document must have no existing assignment.

```json
{
  "name": "Service agreement",
  "message": "Please sign the agreement and its attachment.",
  "max_total_credits": 1.5,
  "reminder": "weekly",
  "allow_handoff": true,
  "require_signature_image": false,
  "hide_signers": false,
  "hide_signer_count": false,
  "signers": [
    {
      "id": "signer1",
      "sign_as": "Witness",
      "verification_method": "Email",
      "notification_methods": ["Email"],
      "embedded": false
    }
  ],
  "documents": [
    {
      "id": "document1",
      "method": "virtual",
      "signer_ids": ["signer1"],
      "expires_at": "2027-12-31T23:59:59Z",
      "copy_receiver_ids": []
    }
  ]
}
```

The name is 1–255 characters and cannot contain `<`. The message may be null.
Limits are 1–20 signers, 1–20 documents, 2,000 placed fields in total (one per
signer on virtual documents) and 100 copy receivers in total. Signers have no
`step`: they sign concurrently. Methods are `Email`, `Whatsapp`,
`DigitalCertificate` and `IdDocumentFaceMatchBasic`, with one corresponding
notification method, inferred when omitted. Digital-certificate signers must
be alone on each of their virtual documents. Their signatures are charged per
document; biometric checks and notifications are charged once per signer for
the envelope. The envelope consumes one document allowance, regardless of its
document count. Embedded signing is limited to supported non-certificate,
non-biometric verification; its response link is null.

`reminder` is `daily`, `weekly`, or null/omitted and applies to the whole
envelope. Each signer receives one automatic email covering all outstanding
envelope documents. Stopping reminders from one reminder link stops them for
the envelope; documents added later inherit the setting.

[Handoff, hidden signers and signature images](#approvers-handoff-and-hidden-signers)
apply to every document of the envelope. A null credit ceiling means no ceiling.

For `collect`, supply `entries` as in the complete
[add-document request](#envelope-add-document-request); `signer_ids` must match
exactly the signers assigned to its fields. Expiration accepts ISO 8601 or Unix
seconds and must be at least one hour ahead. Null, zero, empty text or omission
means no expiration. A date alone ends at 23:59 UTC that day.

```ts
const estimate = await client.envelopes.estimateCost(accountId, input);
if (!estimate.has_sufficient_resources) throw new Error(estimate.message ?? "Insufficient resources");
const envelope = await client.envelopes.create(accountId, {
  ...input,
  max_total_credits: estimate.total_credits,
}, { idempotencyKey: crypto.randomUUID() });
```

Keep the key with the intended operation. It is case-sensitive, belongs to the
workspace and does not expire. After a lost response, a manual repeat using
that key returns the original envelope regardless of the new body; concurrent
use returns `409 IdempotencyKeyInUse`. An empty key means no key. The SDK never
retries mutations automatically. Deleting the envelope removes its retrievable
idempotency result; do not reuse that key for a new envelope.

Creation sends one invitation per signer for their documents. `200` confirms
creation, not delivery; failed sends remain in `notification_history`.
Validation failures create and charge nothing. A cost above
`max_total_credits` returns `409 CreditCeilingExceeded`, also without creating
or charging. Estimates validate the creation body with the ceiling ignored,
without creating records, charging credits or sending invitations. Resource
state and balances can change after the estimate; still check creation errors.

### Envelope response

Get, create, update, add-document and remove-document return this complete
shape, reflecting the operation's resulting names, ordering and membership:

```json
{
  "team_id": null,
  "resource": "envelope",
  "id": "envelope1",
  "name": "Service agreement",
  "message": "Please sign the agreement and its attachment.",
  "documents": [
    {
      "id": "document1",
      "position": 1,
      "name": "agreement.pdf",
      "status": "pending_signature",
      "artifacts": {
        "original": "https://api.assinafy.com.br/v1/documents/document1/download/original",
        "thumbnail": "https://api.assinafy.com.br/v1/documents/document1/thumbnail"
      },
      "signers": [
        {
          "id": "signer1",
          "full_name": "Example Signer",
          "email": "signer@example.test",
          "whatsapp_phone_number": null,
          "completed": false,
          "signed_at": null
        }
      ]
    }
  ],
  "counts": { "pending_signature": 1 },
  "signing_urls": [
    { "signer_id": "signer1", "url": "https://api.assinafy.com.br/v1/sign/document1?email=signer@example.test", "embedded": false }
  ],
  "created_at": "2026-11-11T12:00:00Z"
}
```

An envelope has no status of its own. `counts` is null when it has no remaining
documents. `message`, signer contact fields and `signed_at` can be null. An
embedded or WhatsApp-only signer has `url: null`; an email URL opens a page
where the signer requests their invitation, and does not itself open the
document. Each signer's invitation link opens their documents in the envelope.
Treat any returned credential-bearing links as secrets.

Certified documents add `certificated`, `certificate-page`, `bundle` and,
where applicable, `pades` artifacts. List responses include only `thumbnail`,
whose URL may return `404` until generation finishes. The `resource` field is
present on single-resource responses.

### Envelope list response

```json
{
  "data": [
    {
      "id": "envelope1",
      "name": "Service agreement",
      "message": null,
      "documents": [
        {
          "id": "document1",
          "position": 1,
          "name": "agreement.pdf",
          "status": "pending_signature",
          "artifacts": { "thumbnail": "https://api.assinafy.com.br/v1/documents/document1/thumbnail" },
          "signers": [
            { "id": "signer1", "full_name": "Example Signer", "email": "signer@example.test", "whatsapp_phone_number": null, "completed": false, "signed_at": null }
          ]
        }
      ],
      "counts": { "pending_signature": 1 },
      "signing_urls": [
        { "signer_id": "signer1", "url": null, "embedded": true }
      ],
      "created_at": "2026-11-11T12:00:00Z"
    }
  ],
  "pagination": { "currentPage": 1, "pageCount": 1, "perPage": 20, "totalCount": 1 }
}
```

### Envelope cost response

```json
{
  "documents": 1,
  "credits": 0,
  "needs_extra_document": false,
  "extra_document_cost": 1,
  "total_credits": 0,
  "breakdown": [],
  "document_balance": 10,
  "credit_balance": 10,
  "has_sufficient_resources": true,
  "blocking_reason": null,
  "message": null
}
```

Balances can be null for unlimited resources. `credits` sums the notification,
identity and certificate breakdown; `total_credits` additionally includes the
extra document cost when the document allowance is exhausted. Blocking reasons
are `PendingPayment`, `InsufficientDocuments` or `InsufficientCredits`.
Use the returned figures rather than fixed prices.

### Envelope update request

```json
{
  "name": "Updated service agreement",
  "message": null,
  "document_ids": ["document1"]
}
```

Send only changed fields. If supplied, `document_ids` contains every current
document exactly once in the desired order. Update works on closed envelopes
and sends nothing. Future notices use the new name, message and order; the
message also updates each document assignment. Result:
[`DocumentEnvelope`](#envelope-response), with the requested changes.

### Envelope activity response

Query example: `{ sort: "-id", page: 1, perPage: 20 }`. `-id` is newest first
and is the default; `id` is oldest first. The trail includes documents taken
out of the envelope, but not deleted documents. A page beyond the end is empty.

```json
{
  "data": [
    {
      "id": 1,
      "event": "document_uploaded",
      "message": "Document uploaded.",
      "payload": [],
      "origin": null,
      "created_at": "2026-11-11T12:00:00Z",
      "document_id": "document1",
      "document_name": "agreement.pdf"
    }
  ],
  "pagination": { "currentPage": 1, "pageCount": 1, "perPage": 20, "totalCount": 1 }
}
```

### Envelope download response

`artifactName` is `original`, `certificated`, `certificate-page`, `pades` or
`bundle`. The response is a raw ZIP, not JSON:

```ts
const response = await client.envelopes.download(accountId, envelopeId, "original");
const zip = await response.arrayBuffer();
```

Files follow envelope order and use names such as `1 - agreement.pdf`.
`bundle` gives each document a folder. Certified artifacts include only
completed documents, and `pades` only those with that artifact. When none is
available the API returns `404`.

### Envelope cancellation response

Cancel takes no body and notifies owners, signers and copy receivers of each
document it cancels. Closed, fully signed or certificating documents remain
unchanged; a failed notice does not stop the others. Repeating cancellation is
safe at the API, but the transport does not automatically retry the PUT.

```json
[
  { "id": "document1", "status": "rejected_by_user", "cancelled": true },
  { "id": "document2", "status": "certificated", "cancelled": false }
]
```

`remove` requires every document to be closed; otherwise it returns
`409 EnvelopeOpen`. Its successful API body is `[]` and the SDK resolves
`undefined`. Documents and their certificates remain as ordinary documents;
their expanded `envelope_id` becomes null.

### Envelope resend response

Resend takes no body and sends one reminder for the signer's whole envelope,
listing outstanding documents and, for email, already-signed documents. Paid
channels are charged for each message sent. Check `is_sent` for delivery success.

```json
{
  "is_sent": true,
  "envelope_id": "envelope1",
  "signer_id": "signer1"
}
```

A signer with nothing left to sign, or insufficient credits, returns `400`.
A closed envelope returns `409 EnvelopeClosed`; an unknown envelope or signer
returns `404`. This operation is not retried automatically.

### Envelope add-document request

```json
{
  "id": "document2",
  "method": "collect",
  "signer_ids": ["signer1"],
  "entries": [
    {
      "page_id": "page1",
      "fields": [
        {
          "signer_id": "signer1",
          "field_id": "field1",
          "display_settings": {
            "left": 20,
            "top": 40,
            "width": 200,
            "height": 60,
            "fontSize": 12,
            "fontFamily": "Arial",
            "backgroundColor": "#ffffff"
          }
        }
      ]
    }
  ],
  "expires_at": "2027-12-31T23:59:59Z",
  "copy_receiver_ids": [],
  "max_total_credits": 0
}
```

The document must be ready and unassigned and the envelope open. Only existing
envelope signers can be used; the document is appended and their invitations
are sent again. Only the new document's certificate signatures are charged.
Limits remain 20 documents, 2,000 fields and 100 copy receivers. An approved
envelope identity check also applies to the new document. Closed envelopes
return `409 EnvelopeClosed`; costs above the ceiling return
`409 CreditCeilingExceeded` without creating or charging. The result is the
full [`DocumentEnvelope`](#envelope-response) with the appended document.

`removeDocument` takes no body, cancels the selected open document, notifies its
participants and returns the full envelope without it. Other documents keep
their progress. A closed, fully signed or certificating document returns
`409 DocumentClosed`; absent or previously removed documents return `404`.
An invitation sent from a removed document still opens the remaining envelope,
so that document cannot be deleted independently until the envelope closes
(`409 EnvelopeOpen`). Read the envelope and download its artifacts as signatures
finish, then remove the envelope only when every document is closed.


## Workspace settings, signer branding and certified copies

| SDK method | HTTP operation | Auth | Request | SDK response |
| --- | --- | --- | --- | --- |
| <a id="accounts-get-usage"></a>`accounts.getUsage(accountId)` | `GET /accounts/{accountId}/usage` | account | No body | `AccountUsage`; payloads below |
| <a id="accounts-get-notification-policy"></a>`accounts.getNotificationPolicy(accountId)` | `GET /accounts/{accountId}/notification-policy` | account | No body | `NotificationPolicy`; payloads below |
| <a id="accounts-update-notification-policy"></a>`accounts.updateNotificationPolicy(accountId, input)` | `PUT /accounts/{accountId}/notification-policy` | account | UpdateNotificationPolicyInput | `NotificationPolicy`; payloads below |
| <a id="users-get-push-preferences"></a>`users.getPushPreferences()` | `GET /users/self/push-preferences` | account | No body | `PushPreferences`; payloads below |
| <a id="users-update-push-preferences"></a>`users.updatePushPreferences(preferences)` | `PUT /users/self/push-preferences` | account | Partial<PushPreferences> | `PushPreferences`; payloads below |
| <a id="signature-get-theme"></a>`signature.getTheme(accessCode)` | `GET /sign/theme` | signer code | signer-access-code query | `AccountTheme`; payloads below |
| <a id="signature-download-logo"></a>`signature.downloadLogo(accessCode)` | `GET /sign/logo` | signer code | signer-access-code query | `Response (image)`; payloads below |
| <a id="signature-send-certified-copy"></a>`signature.sendCertifiedCopy(accessCode, input?)` | `POST /sign/certified-copy` | signer code | optional document_id; signer-access-code query | `CertifiedCopyResult`; payloads below |
| <a id="signature-download-certified-copy"></a>`signature.downloadCertifiedCopy(token, artifact?)` | `GET /signers/downloads/{token}` | public | `"pades"` selects `GET /signers/downloads/{token}/pades` | `Response (PDF)`; payloads below |
| <a id="signature-resend-certified-copy"></a>`signature.resendCertifiedCopy(token)` | `POST /signers/downloads/{token}/resend` | public | No body | `CertifiedCopyResult`; payloads below |
| <a id="webhooks-test-endpoint"></a>`webhooks.testEndpoint(accountId, endpointId)` | `POST /accounts/{accountId}/webhooks/endpoints/{endpointId}/test` | account | No body | `WebhookDispatch`; payloads below |

### Workspace features and usage

`accounts.get(accountId, { expand: "signing_features" })` adds this object to
[Account](#account-response); absent features are not inferred from a plan name:

```json
{
  "DigitalCertificate": true,
  "VerificationIdDocumentFaceMatchBasic": true,
  "WhatsappNotification": true,
  "Embed": true,
  "Teams": true
}
```

The legacy `VerificationBypass` flag can also appear. Check `Teams` before filing items under a team.

`accounts.getUsage` returns plan name, type (`plan` or `custom_contract`),
features, renewal date and remaining balances. Null balances/limits mean unlimited; a null renewal
date means no established cycle. Third-party OAuth applications receive 403.

```json
{
  "plan": "Pro",
  "type": "plan",
  "features": [{ "id": "feature1", "code": "Embed", "name": "Embedded signing" }],
  "documents_renewal_date": "2026-12-01",
  "balances": {
    "documents": { "balance": 100, "limit": 100, "spent": 0 },
    "credits": { "balance": 20, "limit": null, "spent": 0 }
  }
}
```

### Workspace notification policy

Read returns the complete policy. Only owners may update it; `editable` reports
that permission. Third-party OAuth cannot read or change this policy. An event
set to false suppresses the workspace's alerts across channels, except identity
review e-mail, which is always sent. `owners_receive_all` extends document push
alerts to owners, still subject to each owner's preferences.

Update request (only sent keys change):

```json
{ "owners_receive_all": false, "events": { "SignerViewed": false } }
```

Read/update response:

```json
{
  "editable": true,
  "owners_receive_all": false,
  "events": {
    "DocumentCompleted": true,
    "SignerDeclined": true,
    "DocumentCancelled": true,
    "DocumentAboutToExpire": true,
    "DocumentExpired": true,
    "DocumentExpirationReset": true,
    "DocumentProcessingFailed": true,
    "TemplateProcessingFailed": true,
    "SignerWhatsappFailed": true,
    "SignerEmailFailed": true,
    "ContractRenewalNotice": true,
    "ContractExpiring": true,
    "ContractExpired": true,
    "ContractRenewed": true,
    "SignerViewed": false,
    "SignerSigned": true,
    "SignerIdentityReviewRequired": true
  }
}
```

Empty updates, unknown event keys and non-boolean values receive 400 atomically.
Omitted event keys keep their values. The policy has no `PlanLimitNear` or
`PlanLimitReached`: those belong to each owner's personal preferences.

### Personal push preferences

Push settings are independent of e-mail and apply to the user's phones across
workspaces. Third-party OAuth cannot access them. Update takes a partial map:

```json
{ "SignerViewed": false, "SignerSigned": true }
```

Read/update response (all keys are returned):

```json
{
  "SignerViewed": false,
  "SignerSigned": true,
  "DocumentCompleted": true,
  "SignerDeclined": true,
  "DocumentAboutToExpire": true,
  "DocumentExpired": true,
  "SignerIdentityReviewRequired": true,
  "SignerWhatsappFailed": true
}
```

### Signer branding and closed access

`signature.getTheme` takes only the signer code and returns:

```json
{
  "account_name": "Example workspace",
  "primary_color": "aabbcc",
  "secondary_color": "ffffff",
  "logo": "https://api.assinafy.com.br/v1/sign/logo"
}
```

`logo` is null when absent. Use `downloadLogo(accessCode)` for the raw image;
no image answers 404. Both are available before verification and after deletion.
The theme's logo URL contains no code; never fetch it with workspace credentials.

`signContext(accessCode, { expand: "envelope", document_id: "doc_2" })` selects
another document of the same envelope for this signer, carrying Email/WhatsApp
verification once. `currentDocument` also accepts `{ expand: "envelope" }`.
`listDocuments` and `listDocumentsAsWorkspace` accept `{ envelope_id: "env_1" }`.
Once an access code closes, `signContext` and `currentDocument` return this compact `SigningDocument`:

```json
{
  "id": "doc_1",
  "name": "Agreement.pdf",
  "status": "certificated",
  "current_signer": {
    "id": "signer_1",
    "verification_method": "Email",
    "notification_methods": ["Email"],
    "completed": true
  },
  "is_signer_access_closed": true,
  "certified_copy": {
    "available": true,
    "notification_method": "Email",
    "resends_left": null
  },
  "envelope": { "id": "env_1", "name": "Agreement" }
}
```

Open codes additionally carry the ordinary [document fields](#document-response).
Their assignment contains only the current signer's items and omits `summary`,
`signers`, `copy_receivers` and `signing_urls`.
Check optional fields before reading artifacts or workspace data. `envelope` is
only included when requested and may be null. `current_signer.notification_methods`
and `certified_copy.notification_method` can be null on old or unnotified requests.

### Certified-copy delivery and download

`sendCertifiedCopy` takes the signer access code, including a closed code, and
an optional body selecting a document from the same envelope:

```json
{ "document_id": "doc_2" }
```

`resendCertifiedCopy` takes the bearer token from an expired download link and
has no body. Both send only to the contact recorded during signing, never a new
recipient. Their response is:

```json
{
  "available": true,
  "notification_method": "Email",
  "resends_left": null,
  "sent_to": "s***@example.test"
}
```

Email resends are limited to one per two minutes and ten per 24 hours; WhatsApp
permits one resend per request. 409 means the copy cannot be sent, 429 means the
limit was reached. New links last 30 minutes; original completion links last
seven days. `downloadCertifiedCopy(token)` returns a raw PDF; pass `"pades"` as
the second argument for the certificate artifact. An expired/unknown download
returns 302, surfaced as `ApiError`: redirects are not followed. A missing PAdES
artifact returns 404. Tokens are required, redacted in error paths, and never
sent with workspace credentials. No delivery mutation is retried automatically.

### Webhook rotation overlap and test delivery

`rotateEndpointSecret(accountId, endpointId, { keep_previous: true })` request:

```json
{ "keep_previous": true }
```

Response:

```json
{
  "secret": "whsec_ZXhhbXBsZS1zZWNyZXQ=",
  "previous_secret_expires_at": "2026-11-12T15:00:00Z"
}
```

Omitting/setting false invalidates the old secret immediately. With true, both
sign for 24 hours. A second rotation replaces the previously retained secret.
Store the response securely; this method needs `webhooks:write` with OAuth.
`testEndpoint` sends one `webhook_test` event even to paused/inactive endpoints;
it neither resumes delivery nor counts toward a pause. It takes no body and
returns the complete attempt:

```json
{
  "resource": "activity_dispatching_history",
  "id": "dispatch_1",
  "event": "webhook_test",
  "activity_id": 1,
  "endpoint_id": "endpoint_1",
  "endpoint": "https://example.test/webhook",
  "payload": {
    "id": 1,
    "event": "webhook_test",
    "message": "Webhook test",
    "payload": null,
    "origin": null,
    "created_at": 1794412800,
    "subject": { "id": "endpoint_1", "name": "Example", "url": "https://example.test/webhook", "events": [], "is_active": false },
    "object": { "id": "endpoint_1", "name": "Example", "url": "https://example.test/webhook", "events": [], "is_active": false },
    "account_id": "account_1"
  },
  "delivered": true,
  "webhook_id": "delivery_1",
  "attempt": 1,
  "kind": "manual",
  "will_retry": false,
  "duration_ms": 184,
  "http_status": 200,
  "response_body": "OK",
  "error": null,
  "created_at": "2026-11-11T15:00:00Z",
  "updated_at": "2026-11-11T15:00:00Z"
}
```

`duration_ms` is nullable when no request was sent or on older history. Manual
tests permit ten per user per ten minutes and need `webhooks:write`. This event
cannot be subscribed to, carries no secret, and is not in the event catalog.


### Document expansions, renders and guarded creation

Document list/search accept `envelope_id`. `documents.get` accepts
`{ expand: ["envelope_id", "envelope"] }`; only requested expansions are returned.
`contracts.related(accountId, documentId, { expand: "document" })` includes the
root document. `thumbnail(documentId, { artifact: "certificated" })` and
`downloadPage(documentId, pageId, { artifact: "certificated" })` select a rendered
artifact for workspace callers. Signed rendering may return 503 with
`Retry-After` while preparation runs; it does not render certificate pages or
the PAdES seal. `activitiesPage` accepts page/perPage/sort and returns pagination;
`activities` retains its array return type for existing callers.

Assignments and template creation accept `max_total_credits`; a higher computed
cost returns 409 without charging or creating. Their signer entries accept
`embedded: true`; only Email/WhatsApp verification can be embedded. Omitted and
false values are preserved. Template creation accepts a fourth options argument
`{ idempotencyKey: "unique-attempt-key" }` sent as `Idempotency-Key`. A template
key belongs to that template; an envelope key belongs to its workspace. Reusing
a key returns the original resource, regardless of the changed request body;
a deleted template document returns 404 and a failed template document remains
bound. Deleting an envelope removes its former idempotency result.
Use a fresh key for each intentionally new creation. Mutations still never retry automatically. See the
[envelope idempotency rules](#envelopes) before deciding to retry a keyed creation.

Assignment `signing_urls` entries include `embedded` and a nullable `url`.
WhatsApp-only and embedded signers have no usable link there; do not construct
`new URL` until the value is non-null. Cost-estimate document/credit balances may
be null for unlimited resources. Notification history statuses also include
`delivered` and `opened`.


The `create_assignment` and `instantiate_template` AI tools accept optional
`max_total_credits` (a finite number greater than or equal to zero), and forward
zero unchanged to prevent an unintended paid request. Their shared signer schema
permits at most one notification channel. For example, the assignment tool input:

```json
{
  "documentId": "doc_1",
  "method": "virtual",
  "signers": [{ "id": "signer_1", "verification_method": "Email", "notification_methods": ["Email"] }],
  "max_total_credits": 0
}
```

returns the normal [assignment response](#assignment-response). Template tool
input uses `accountId`, `templateId` and the usual role bindings plus the same
ceiling; its result is the normal [document response](#document-response).

Certificate assignment estimates default to `virtual` when `method` is omitted.
Explicit `collect` certificate requests reject before fetch.


## Scheduled sends and participant tracking

These methods and `sign_as` are part of the published API. All methods use
workspace credentials. Watchers reject third-party OAuth;
capacities and notification history need `documents:read`. Scheduling, listing
scheduled sends, dispatching, cancelling and reminder estimates need `documents:write`.

| Method | HTTP request | Request body/query | Unwrapped response |
| --- | --- | --- | --- |
| <a id="assignments-get-signer-capacities"></a>`assignments.getSignerCapacities(documentId)` | `GET /documents/{documentId}/signer-capacities` | none | [Capacity list](#signer-capacity-response) |
| <a id="assignments-get-notification-history"></a>`assignments.getNotificationHistory(documentId)` | `GET /documents/{documentId}/notification-history` | none | [Delivery history](#notification-delivery-response) |
| <a id="assignments-schedule"></a>`assignments.schedule(documentId, input)` | `POST /documents/{documentId}/scheduled-sends` | [Assignment schedule](#scheduled-assignment-request) | [ScheduledSend](#scheduled-send-response) |
| <a id="assignments-list-scheduled-sends"></a>`assignments.listScheduledSends(accountId, query?)` | `GET /accounts/{accountId}/scheduled-sends` | optional `document_id`, `page`, `perPage` (wire: `per-page`) | [Page of ScheduledSend](#scheduled-send-list-response) |
| <a id="assignments-cancel-scheduled-send"></a>`assignments.cancelScheduledSend(accountId, scheduledSendId)` | `PUT /accounts/{accountId}/scheduled-sends/{scheduledSendId}/cancel` | none | [ScheduledSend](#scheduled-send-response), status `cancelled` |
| <a id="assignments-send-scheduled-now"></a>`assignments.sendScheduledNow(accountId, scheduledSendId)` | `PUT /accounts/{accountId}/scheduled-sends/{scheduledSendId}/send` | none | [ScheduledSend](#scheduled-send-response), status `sent` |
| <a id="envelopes-schedule"></a>`envelopes.schedule(accountId, input)` | `POST /accounts/{accountId}/scheduled-sends` | [Envelope schedule](#scheduled-envelope-request) | [ScheduledSend](#scheduled-send-response) |
| <a id="envelopes-estimate-resend-cost"></a>`envelopes.estimateResendCost(accountId, envelopeId, signerId)` | `POST /accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/estimate-resend-cost` | none | [Reminder estimate](#envelope-reminder-estimate-response) |
| <a id="documents-list-watchers"></a>`documents.listWatchers(documentId)` | `GET /documents/{documentId}/watchers` | none | [Watcher list](#document-watchers-response) |
| <a id="documents-set-watchers"></a>`documents.setWatchers(documentId, watcherIds)` | `PUT /documents/{documentId}/watchers` | [Watcher IDs](#document-watchers-request) | [Watcher list](#document-watchers-response) |

### Scheduled assignment request

Upload the document, resolve its contacts, estimate the assignment cost, then
schedule. `send_at` accepts an ISO date-time or Unix seconds from one hour to
90 days ahead. The other fields
use the create-assignment shape, including collect `entries`, `message`,
`copy_receiver_ids`, `reminder`, `approvers`, `allow_handoff`, the visibility
settings and `max_total_credits`. `method` defaults to `virtual`.
Scheduled `expires_at` also accepts Unix seconds or null and must be at least
two hours after `send_at`.

```json
{
  "send_at": "2030-01-02T12:00:00Z",
  "method": "virtual",
  "signers": [{ "id": "signer1", "verification_method": "Email", "notification_methods": ["Email"], "embedded": false, "sign_as": "Witness" }],
  "message": "Please sign the test agreement",
  "expires_at": null,
  "copy_receiver_ids": [],
  "reminder": "daily",
  "max_total_credits": 0
}
```

Scheduling sends and charges nothing. Each document allows one pending or
processing send. The worker runs every five minutes and dispatches as the
original scheduling member, with current permissions, features and balances.
A failed scheduled dispatch records `failure_reason` and emails the scheduling
member, or active workspace owners when that member has left. A document can
still be sent immediately through its ordinary assignment route; the later
scheduled attempt then fails.

List to follow progress, cancel to prevent dispatch, or call `sendScheduledNow`
to dispatch immediately. Both cancel and send-now require `pending`; other
states return 409. A refused send-now stays pending and sends no failure email:
cancel it if the later worker must not try. No mutation is automatically retried.

### Scheduled envelope request

Uses the full [envelope creation body](#envelope-create-request) plus `send_at`.
The plan must support envelopes. Idempotency keys are not read by scheduling:
each call creates a separate scheduled record. Every document expiration must
be at least two hours after `send_at`.

```json
{
  "send_at": "2030-01-02T12:00:00Z",
  "name": "Scheduled agreement",
  "message": null,
  "max_total_credits": 0,
  "reminder": "weekly",
  "signers": [{ "id": "signer1", "verification_method": "Email", "notification_methods": ["Email"], "embedded": false }],
  "documents": [{ "id": "document1", "method": "virtual", "signer_ids": ["signer1"], "expires_at": null, "copy_receiver_ids": [] }]
}
```

### Scheduled send response

All lifecycle methods return the complete record. `assignment_id` or
`envelope_id` is populated after dispatch; the other remains null. Status is
`pending`, `processing`, `sent`, `cancelled` or `failed`. `processed_at` is null
until processed. `next_attempt_at` is set only when the daily signer-email limit
postpones a pending send. Cancellation creates neither assignment nor envelope.

```json
{
  "resource": "scheduled_send",
  "id": "scheduled1",
  "type": "assignment",
  "document_ids": ["document1"],
  "status": "pending",
  "send_at": "2030-01-02T12:00:00Z",
  "assignment_id": null,
  "envelope_id": null,
  "failure_reason": null,
  "next_attempt_at": null,
  "created_at": "2030-01-01T12:00:00Z",
  "processed_at": null
}
```

### Scheduled send list response

Newest first, 20 per page by default; `perPage` accepts 1–50. An SDK example:

```json
{
  "data": [{ "resource": "scheduled_send", "id": "scheduled1", "type": "envelope", "document_ids": ["document1"], "status": "sent", "send_at": "2030-01-02T12:00:00Z", "assignment_id": null, "envelope_id": "envelope1", "failure_reason": null, "next_attempt_at": null, "created_at": "2030-01-01T12:00:00Z", "processed_at": "2030-01-02T12:00:01Z" }],
  "pagination": { "currentPage": 1, "pageCount": 1, "perPage": 20, "totalCount": 1 }
}
```

### Signer capacity response

`assignments.create`, `estimateCost` and `schedule` preserve per-signer `sign_as`.
Omission or null means `Sign`. Allowed values: `Sign`, `Approve`, `Acknowledge`,
`Party`, `Witness`, `Intervening`, `Receipt`, `IssuerEndorserGuarantor`,
`IssuerEndorserGuarantorSurety`, `Surety`, `PartySurety`, `JointDebtor`,
`PartyJointDebtor`, `ContractingParty`, `ContractedParty`, `Landlord`, `Tenant`,
`Buyer`, `Seller`, `AttorneyInFact`, `LegalRepresentative`, `Employer`, `Employee`.
The assignment creation and estimate AI tools accept the same values.
Template role bindings and estimates accept `sign_as` for signers. Copy
receivers ignore it. An envelope signer’s capacity applies across their
documents. Envelope field placements omit `sign_as`.

```json
[{ "signer_id": "signer1", "sign_as": "Witness" }]
```

The order matches the document assignment. Before assignment, the result is `[]`.

### Notification delivery response

```json
[{
  "signer_id": "signer1",
  "notification_history": [{
    "event": "signature_request", "status": "delivered",
    "error_code": null, "error_message": null,
    "sent_at": "2030-01-01T12:00:00Z", "failed_at": null,
    "delivered_at": "2030-01-01T12:00:03Z", "opened_at": null
  }]
}]
```

The added timestamps are null until recorded. Email opens/clicks and WhatsApp
read receipts are hints, not proof that a person read the message. Scanners can
open mail, and privacy settings can suppress tracking. Before assignment, `[]`.

### Envelope reminder estimate response

```json
{
  "total": 0,
  "breakdown": [],
  "credit_balance": null,
  "has_sufficient_credits": true
}
```

One reminder covers the whole envelope. The estimate sends nothing and does not
check eligibility: resend still rejects closed envelopes (409), completed signers,
recent reminders and exceeded reminder limits (400).

### Document watchers request

```json
{ "watcher_ids": ["signer1"] }
```

Replaces the list in the supplied order. Use `[]` to clear it. Up to ten workspace
contacts, each with an email; duplicate IDs count once. Set them before sending
and update until the document ends. Watchers receive a queued terminal-status
email on decline, expiration or completion, without a document link or file.
Their notification is independent of workspace notification settings.

### Document watchers response

```json
[{
  "resource": "signer", "id": "signer1", "full_name": "Test Contact",
  "email": "watcher@example.test", "whatsapp_phone_number": null,
  "government_id": null, "has_accepted_terms": false
}]
```

Deleted contacts are omitted. Closed documents, missing email, foreign contacts,
invalid IDs or more than ten watchers return 400; unknown documents return 404.

Signature image uploads preserve a Blob's MIME type; explicit `contentType`
overrides it. Both PNG and JPEG are supported.


OAuth issuer identifiers must match exactly in discovery and callbacks, including
any trailing slash. Store the discovered issuer unchanged with each authorization
attempt and pass it to `readAuthorizationCallback`; URL normalization is not an
issuer identity check.


## Teams, workspace identity and signer language

| SDK method | HTTP operation | Auth | Request | Unwrapped SDK response |
| --- | --- | --- | --- | --- |
| <a id="accounts-get-customer"></a>`accounts.getCustomer(accountId)` | `GET /accounts/{accountId}/customer` | Bearer / API key (owner only, no OAuth) | [`No body`](#workspace-identity) | [`AccountIdentity`](#workspace-identity) |
| <a id="accounts-update-customer"></a>`accounts.updateCustomer(accountId, input)` | `PUT /accounts/{accountId}/customer` | Bearer / API key (owner only, no OAuth) | [`UpdateAccountIdentityInput`](#workspace-identity) | [`AccountIdentity`](#workspace-identity) |
| <a id="signature-set-language"></a>`signature.setLanguage(accessCode, language)` | `PUT /signers/language` | Signer access code | [`Language`](#signer-language) | [`Saved language`](#signer-language) |
| <a id="teams-list"></a>`teams.list(accountId)` | `GET /accounts/{accountId}/teams` | Bearer / API key | [`No body`](#team-records) | [`Team[]`](#team-records) |
| <a id="teams-create"></a>`teams.create(accountId, input, options?)` | `POST /accounts/{accountId}/teams` | Bearer / API key | [`CreateTeamInput`](#team-records) | [`Team`](#team-records) |
| <a id="teams-update"></a>`teams.update(accountId, teamId, input)` | `PUT /accounts/{accountId}/teams/{teamId}` | Bearer / API key | [`Partial<CreateTeamInput>`](#team-records) | [`Team`](#team-records) |
| <a id="teams-remove"></a>`teams.remove(accountId, teamId, destinationTeamId?)` | `DELETE /accounts/{accountId}/teams/{teamId}` | Bearer / API key | [`Optional team_id query`](#moving-and-deleting-teams) | [`Deletion flag`](#moving-and-deleting-teams) |
| <a id="teams-move"></a>`teams.move(accountId, teamId, destinationTeamId)` | `PUT /accounts/{accountId}/teams/{teamId}/move` | Bearer / API key | [`Destination`](#moving-and-deleting-teams) | [`Moved counts`](#moving-and-deleting-teams) |
| <a id="teams-add-members"></a>`teams.addMembers(accountId, teamId, userIds)` | `POST /accounts/{accountId}/teams/{teamId}/members` | Bearer / API key | [`Member IDs`](#team-membership) | [`Team and credentials`](#team-membership) |
| <a id="teams-remove-member"></a>`teams.removeMember(accountId, teamId, userId)` | `DELETE /accounts/{accountId}/teams/{teamId}/members/{userId}` | Bearer / API key | [`No body`](#team-records) | [`Team`](#team-records) |
| <a id="teams-get-member-credentials"></a>`teams.getMemberCredentials(accountId, userId)` | `GET /accounts/{accountId}/members/{userId}/credentials` | Bearer / API key (owner only, no OAuth) | [`No body`](#member-permissions) | [`TeamCredentialReach`](#member-permissions) |
| <a id="teams-update-member-credentials"></a>`teams.updateMemberCredentials(accountId, userId, input)` | `PUT /accounts/{accountId}/members/{userId}/credentials` | Bearer / API key (owner only, no OAuth) | [`UpdateTeamCredentialsInput`](#member-permissions) | [`TeamCredentialReach`](#member-permissions) |
| <a id="documents-set-team"></a>`documents.setTeam(documentId, teamId)` | `PUT /documents/{documentId}/team` | Bearer / API key | [`Destination`](#filing-documents-and-envelopes) | [`Document`](#document-response) |
| <a id="envelopes-set-team"></a>`envelopes.setTeam(accountId, envelopeId, teamId)` | `PUT /accounts/{accountId}/envelopes/{envelopeId}/team` | Bearer / API key | [`Destination`](#filing-documents-and-envelopes) | [`DocumentEnvelope`](#envelope-response) |

### Workspace identity

The workspace owner can read or save the billing identity using an API key
or a signed-in user token. OAuth apps receive 403. Before the first save, every
value is null, including each field inside the address object.

First save with `accounts.updateCustomer(accountId, input)`

```json
{
  "name": "Example",
  "taxpayer_id": "12345678000195",
  "phone_number": "11999999999",
  "email": "billing@example.test",
  "municipal_inscription": "123456",
  "state_inscription": "ISENTO",
  "company": "Example Ltda",
  "address": {
    "line1": "Example Street",
    "line2": "Suite 2",
    "house_number": "100",
    "neighborhood": "Centro",
    "city": "São Paulo",
    "state": "SP",
    "postal_code": "01310000"
  }
}
```

The first save requires name, taxpayer ID (CPF or CNPJ), phone number, email,
and an address with `line1`, `house_number`, `neighborhood` and `postal_code`.
Later saves can send just the changes, such as `{"address":{"line2":"Suite 3"}}`.
Both methods return the complete identity.

```json
{
  "id": "customer1",
  "name": "Example",
  "taxpayer_id": "12345678000195",
  "phone_number": "11999999999",
  "email": "billing@example.test",
  "municipal_inscription": "123456",
  "state_inscription": "ISENTO",
  "company": "Example Ltda",
  "address": {
    "line1": "Example Street",
    "line2": "Suite 2",
    "house_number": "100",
    "neighborhood": "Centro",
    "city": "São Paulo",
    "state": "SP",
    "postal_code": "01310000"
  },
  "created_at": "2026-12-10T12:00:00Z",
  "updated_at": "2026-12-10T12:00:00Z"
}
```

### Signer language

`signature.setLanguage(accessCode, "en")` sends the signer code in the
`signer-access-code` query parameter. It works before verification. The
choice applies to the signing page, messages and subsequent requests for
this signer in the same workspace. Both the PUT body and the response data
have this shape, with `"en"` or `"pt-BR"` as the language.

```json
{ "language": "en" }
```

### Team records

Use `teams:read` for listing and `teams:write` for owner operations on
teams and membership. Creation requires a name of up to 64 characters.
The default visibility is `team`. A partial update may send either property.

```json
{ "name": "Legal", "visibility": "sender" }
```

Create, update and remove-member return a single team. List returns an
array of these records ordered by name, without pagination.

```json
{
  "id": "team1",
  "name": "Legal",
  "visibility": "sender",
  "member_ids": ["user1"],
  "created_at": "2026-12-10T12:00:00Z",
  "updated_at": "2026-12-10T12:05:00Z"
}
```

Owners see all records. With `team`, members see the team's documents and
envelopes. With `sender`, each sender sees their own. Restricted records are
absent from lists and return 404 on direct reads. A plan without Teams
returns 403 for creation, changes, adding members or filing under a team.
Existing visibility restrictions continue to apply.

### Team membership

`teams.addMembers(accountId, teamId, ["user1"])` uses workspace member IDs.

```json
{ "user_ids": ["user1"] }
```

The response includes the team and each added member's access settings.
OAuth applications receive an empty `credentials` array.

```json
{
  "team": {
    "id": "team1",
    "name": "Legal",
    "visibility": "sender",
    "member_ids": ["user1"],
    "created_at": "2026-12-10T12:00:00Z",
    "updated_at": "2026-12-10T12:05:00Z"
  },
  "credentials": [
    {
      "user_id": "user1",
      "api_key": false,
      "oauth_grants": [{ "id": "grant1", "client": "Example", "workspace_wide": false }]
    }
  ]
}
```

Remove a member by user ID in the path. The returned [team](#team-records)
omits that ID from `member_ids`.

### Member permissions

Only owners outside OAuth can read and update these settings. Send the
flags to change. Each boolean controls an existing credential. True grants
visibility across all teams and requires the Teams feature. False follows
the member's own visibility. Rotating a key preserves its setting.

```json
{ "api_key": false, "oauth_grants": { "grant1": false } }
```

Read and update return the flags and active grants. The client name may be
null. Only the add-members response includes `user_id`.

```json
{
  "api_key": false,
  "oauth_grants": [{ "id": "grant1", "client": "Example", "workspace_wide": false }]
}
```

### Filing documents and envelopes

Pass `team_id` at upload or template instantiation to restrict visibility
from creation. Documents inherit their template’s team when it has one.
Omit `team_id` or name that same team. A conflicting destination returns 400.
When neither specifies a team, everyone in the workspace can see the document.

`templates.setTeam(accountId, templateId, "team1")` sends the body below
and returns the [updated template](#template-response). Owners can move
any template or pass null or an empty string to unfile it. Creators can file
their templates in teams they belong to. All team members can see a filed
template, including in sender-only teams. Existing documents keep their team.
OAuth applications need `templates:write`.

Use `documents.setTeam(documentId, "team1")` or
`envelopes.setTeam(accountId, envelopeId, "team1")` to move existing work.

```json
{ "team_id": "team1" }
```

The response is the updated [document](#document-response) or
[envelope](#envelope-response). An envelope and its documents move together.
A sender can move their own work into a team they belong to. For an envelope,
they must have sent every document it has held, including removed ones.
Owners can also send `{"team_id":null}` to restore workspace-wide visibility.

### Moving and deleting teams

`teams.move(accountId, teamId, "team2")` moves all documents, envelopes and templates
without changing scheduled sends. Use null to make them visible to the
entire workspace. The PUT body requires the destination property.

```json
{ "team_id": "team2" }
```

The response counts the moved records.

```json
{ "documents": 3, "envelopes": 1, "templates": 2 }
```

`teams.remove(accountId, teamId)` sends DELETE with no body and refuses
a populated team with 409. Passing `"team2"` as the third argument sends
`?team_id=team2` to move the contents first. Passing `""` explicitly sends
`?team_id=` and makes the contents visible to the entire workspace.
A successful deletion returns the following object.

```json
{ "deleted": true }
```
