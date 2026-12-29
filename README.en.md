# @assinafy/chat-sdk

*[Leia em português](README.md) · English*

[![CI](https://github.com/assinafy/chat-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/assinafy/chat-sdk/actions/workflows/ci.yml)
[![CodeQL](https://github.com/assinafy/chat-sdk/actions/workflows/codeql.yml/badge.svg)](https://github.com/assinafy/chat-sdk/actions/workflows/codeql.yml)
[![npm version](https://img.shields.io/npm/v/@assinafy/chat-sdk.svg)](https://www.npmjs.com/package/@assinafy/chat-sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A hand-written TypeScript SDK with zero runtime dependencies for all 175
published Assinafy v1 operations, OAuth 2.1, signing workflows, chat, cards,
and LLM tools.

- [Complete method and payload reference](docs/API_REFERENCE.md)
- [API operation index](docs/API_COVERAGE.md)
- [Official Assinafy documentation](https://api.assinafy.com.br/v1/docs)

## Install and runtime

```bash
npm install @assinafy/chat-sdk
```

Node.js 24+ is supported; development and releases use Node 26 LTS. The package
ships ESM, CommonJS, and declarations. The `client`, `cards`, `state`, and `ai`
entry points also run in modern browsers, Bun, and Deno. `adapters` and the root
entry point require Node for HMAC verification through `node:crypto`.

```ts
import { AssinafyClient } from "@assinafy/chat-sdk/client";

const client = new AssinafyClient({
  apiKey: process.env.ASSINAFY_API_KEY,
  accountId: process.env.ASSINAFY_ACCOUNT_ID,
});
```

Use `apiKey` for your own workspace or `accessToken` for login/OAuth, never
both. Create API keys in the dashboard. `AssinafyClient.fromEnv()` reads
`ASSINAFY_API_KEY`, `ASSINAFY_ACCESS_TOKEN`, `ASSINAFY_ACCOUNT_ID`, and
`ASSINAFY_BASE_URL`. Public methods omit configured credentials; signer methods
send only `signer-access-code`.

## Transport

The SDK unwraps `{ status, message, data }`. Lists return `{ data, pagination }`
and downloads return `Response`. `ApiError` preserves status, body, method,
redacted path, rate limits, and `Retry-After`. Only `GET`, `HEAD`, and `OPTIONS`
retry transient failures; mutations never retry automatically.

```ts
const { data, pagination } = await client.documents.list(accountId, {
  status: "pending_signature",
  perPage: 20,
});
const pdf = await client.documents.download(documentId, "certificated");
```

## Complete signing flow

1. Create or reuse signers.
2. Upload the file, up to 25 MB and 2,000 pages.
3. Wait for `metadata_ready` when pages or fields are needed.
4. Estimate cost and resource availability.
5. Create the assignment; this starts notifications and signing.
6. Follow progress with webhooks or bounded polling.
7. Download `certificated`, `certificate-page`, `pades`, or `bundle`.

`documents.cancel(documentId)` cancels and preserves a document. `remove` may
cancel and delete an assigned document; use
`remove(documentId, { unassignedOnly: true })` to delete only when no assignment
exists.

```ts
const signer = await client.signers.create(accountId, {
  full_name: "Example Signer",
  email: "signer@example.test",
});
const document = await client.documents.upload(accountId, {
  filename: "agreement.pdf",
  body: pdfBytes,
});
const estimate = await client.assignments.estimateCost(document.id, {
  method: "virtual",
  signers: [{ verification_method: "Email", notification_methods: ["Email"] }],
});
if (!estimate.has_sufficient_resources) {
  throw new Error(estimate.message ?? "Insufficient resources");
}
const assignment = await client.assignments.create(document.id, {
  method: "virtual",
  max_total_credits: estimate.total_credits,
  signers: [{ id: signer.id, verification_method: "Email", notification_methods: ["Email"] }],
});
```

For `collect`, place at least one field in `entries`. The API can infer signers
from those fields. Include `signers` to configure channels, steps or capacities.
Before verification, call `signature.setLanguage(accessCode, "en")` or use
`"pt-BR"` for the signing page and subsequent messages.

When enabled by the plan, automatic reminders accept `daily` or `weekly` on assignments and envelopes.
The signer can stop them with `signature.stopReminders(accessCode)`.

On paid plans, `approvers` requires approvals before the first signing step: an
approver calls `signature.approve(accessCode)` or `decline`. `allow_handoff` lets
a signer pass the documents on once (`signature.getWorkflow` and `handoff`), and
`hide_signers` hides signers from each other. The sender can replace a pending
signer with `assignments.previewSignerReplacement` and `replaceSigner`. See
[rules and payloads](docs/API_REFERENCE.md#approvers-handoff-and-hidden-signers).

Creations accept `{ idempotencyKey }` as their last argument: after losing a
response, repeat with the same key to get the original record. See
[methods and rules](docs/API_REFERENCE.md#idempotent-creation).

| Verification | Notification | Main requirements |
| --- | --- | --- |
| `Email` | `Email` | Email OTP; default and free |
| `Whatsapp` | `Whatsapp` | E.164 phone number and WhatsApp plan feature |
| `DigitalCertificate` | `Email` or `Whatsapp` | ICP-Brasil A1/A3, CPF/CNPJ, `virtual`, signer alone in the step, and Web PKI |
| `IdDocumentFaceMatchBasic` | `Email` or `Whatsapp` | CPF, biometric feature, and explicit consent |

Each signer accepts exactly one notification method. Verification and
notification are coupled: provide both, provide one and let the API infer the
other, or omit both for Email. Digital-certificate signing produces PAdES and
does not complete through the ordinary sign endpoint.

For biometrics, read `signature.getIdentityVerification(accessCode)`, obtain
consent, and call `startIdentityVerification(accessCode, { consent: true })`
only when `can_start`. Preserve the entire capture URL and fragment; never log
or store it in browser storage. An `InReview` signer may sign, but certification
waits for a workspace decision:

```ts
const review = await client.assignments.getSignerIdentityReview(documentId, assignmentId, signerId);
await client.assignments.downloadSignerIdentityReviewImage(documentId, assignmentId, signerId, review.images[0]!);
await client.assignments.reviewSignerIdentity(documentId, assignmentId, signerId, { decision: "Approved" });
```

Evidence is `no-store`, disappears after the decision, and must not reach LLM
tools. Rejection cancels the document and notifies participants.

Pass [`{ accessCode }`](docs/API_REFERENCE.md#signer-document-access) for
signer document reads, original downloads and field validation. The signer
uses the access code delivered out of band.

```ts
const self = await client.signature.self(accessCode);
await client.signature.verify(accessCode, otp);
await client.signers.confirmDataForDocument(documentId, accessCode, { has_accepted_terms: true });
const context = await client.signature.signContext(accessCode, { expand: "require_scroll_to_end" });
if (context.is_signer_access_closed) throw new Error("Access closed");
if (context.require_scroll_to_end) await waitForScrollToEnd(context);
await client.signature.sign(documentId, assignment.id, accessCode, [], { scrolled_to_end: context.require_scroll_to_end });
```

Implement `waitForScrollToEnd` in your UI so it resolves only when the signer
reaches the end. Set `require_scroll_to_end: true` at creation or scheduling
to require this step. Submit booleans for checkboxes and exact option text for
choices. [Field values and scroll declarations](docs/API_REFERENCE.md#sign-assignment-request).

Inspect `self.verification_method` before OTP. A `collect` assignment sends
`SignFieldEntry[]` instead of `[]`. Treat access codes, signing links, and
biometric URLs as bearer credentials: keep them out of logs, analytics,
exceptions, repositories, and redirects; use HTTPS and
`Referrer-Policy: no-referrer`.

## OAuth 2.1 for marketplace applications

OAuth acts in third-party workspaces; an API key acts in your own. Public and
mobile clients use PKCE without a secret. Confidential clients keep
`client_secret` on the server.

```ts
const publicClient = new AssinafyClient();
const request = await publicClient.oauth.createAuthorizationUrl({
  clientId,
  redirectUri: "https://app.example.test/oauth/callback",
  scopes: ["documents:read", "documents:write", "offline_access"],
});
session.oauth = request;
redirect(request.url);

const { code } = publicClient.oauth.readAuthorizationCallback(callbackQuery, session.oauth);
const tokens = await publicClient.oauth.exchangeCode({
  code,
  codeVerifier: session.oauth.codeVerifier,
  redirectUri: session.oauth.redirectUri,
  clientId,
  clientSecret,
});
const connected = new AssinafyClient({ accessToken: tokens.access_token });
const [connectedAccount] = await connected.accounts.list();
```

One connection covers one workspace. Validate `state` and the exact `iss`,
including a trailing slash; `readAuthorizationCallback` enforces both.
Authorization codes last 60 seconds and access tokens one hour.
`offline_access` returns a refresh token that expires after 30 unused days and
rotates on every refresh.

Send each refresh token once, under a per-connection lock. Persist the new token
before use. A timeout, dropped connection, `5xx`, or error response may happen
after rotation: unless storage already contains a newer token, mark the
connection unusable and reconnect. To disconnect, block refreshes, revoke the
newest token, and remove local state.

```ts
const renewed = await publicClient.oauth.refreshToken({ refreshToken, clientId, clientSecret });
await saveTokens(renewed);
await publicClient.oauth.revokeToken({
  token: renewed.refresh_token!, tokenTypeHint: "refresh_token", clientId, clientSecret,
});
```

Production applications need user-bound, expiring, single-use attempts;
encrypted durable tokens; a distributed refresh lock; CSRF protection; safe
HTML; minimal scopes; and `id_token` validation. See
[`examples/oauth-connect.ts`](examples/oauth-connect.ts).

## Teams and workspace identity

List teams with `teams.list(accountId)`. Pass `team_id` to `documents.upload`
or `templates.instantiate` to restrict access from creation. Move existing
work with `documents.setTeam`, `envelopes.setTeam` or `templates.setTeam`.
New documents inherit the template’s team. Everyone in the
workspace can see unfiled documents. Owners manage members and permissions
through `client.teams`. OAuth uses `teams:read` and `teams:write`.
Only owners outside OAuth can manage member credential access or use
`accounts.getCustomer` and `accounts.updateCustomer` for workspace identity.
See [requests and responses](docs/API_REFERENCE.md#teams-workspace-identity-and-signer-language).

Owners can also set how long finished documents are kept with
`accounts.updateDocumentRetention`. Past that period they are hidden and, 30 days
later, erased. `documents.keep` exempts a document and
`accounts.restoreHiddenDocument` brings a hidden one back. See
[retention](docs/API_REFERENCE.md#document-retention).

## Webhooks, contracts, envelopes, and embedded signing

Prefer webhooks to polling. Verify the raw body with
`verifyStandardWebhook`, reject stale timestamps, and deduplicate by
`webhook-id`. Store the secret returned when creating, enabling, or rotating a
signed endpoint.

Contracts use `client.contracts`: upload a document, define terms, link
amendments, and run the normal signing flow. Certification applies deltas in
order; send `updated_at` to reject stale writes. Templates require every
`Signer` role; `Editor` values belong in `editor_fields`, while `CopyReceiver`
roles are optional.

Envelopes group documents through `client.envelopes`: estimate, create with
`max_total_credits` and an idempotency key, track every document, and download
the ZIP. Creation sends invitations. For embedded signing, register the origin
through `client.embedded`, set `embedded: true` on the signer, and create a
five-minute server-side session. Give the complete URL to the iframe, validate
the `postMessage` origin and window, and exchange each token once. See the
[payloads and flow](docs/API_REFERENCE.md#embedded-signing).

`accounts.get(accountId, { expand: "signing_features" })` reports enabled
features. `signature.getTheme` and `downloadLogo` use only the signer code;
`sendCertifiedCopy` sends to the original contact.

Schedule an assignment or envelope with `send_at`, list it through
`assignments.listScheduledSends`, cancel it with `cancelScheduledSend`, or send
it immediately with `sendScheduledNow`. Scheduling sends and charges nothing.
`sign_as` selects signer capacity; capacity and notification history are
readable per document. Watchers receive terminal status, and
`envelopes.estimateResendCost` prices a reminder. See
[scheduled-send payloads](docs/API_REFERENCE.md#scheduled-sends-and-participant-tracking).

## Chat, cards, and LLM tools

`Chat` routes command → regex → subscribed thread → mention → fallback.
`Thread` posts messages and persists state. `MemoryStateAdapter` is for tests
and one process; multi-instance deployments should implement `ChatState` in a
shared store. Cards render text, Markdown, and escaped HTML with unsafe URL
schemes blocked.

`createChatTools(client)` returns 41 JSON-Schema-validated tools. Restrict them
with `include`/`exclude`, confirm destructive actions, and never expose secrets,
biometric evidence, or identity decisions to the model. See
[`examples/ai-bot.ts`](examples/ai-bot.ts).

## Development

```bash
npm ci
npm run verify
npm run test:integration
```

`verify` runs source/test/example types, lint, the local OAuth example, coverage
thresholds, ESM/CJS builds, and package smoke tests. Live tests need their
documented environment variables. Tests that send notifications require
`ASSINAFY_TEST_NOTIFICATIONS=1`; the focused cancellation flow uses
`ASSINAFY_TEST_DOCUMENT_CANCELLATION=1` and `ASSINAFY_TEST_EMAIL`.
The non-notifying scheduled-send flow uses `ASSINAFY_TEST_SCHEDULED_SENDS=1`
with the same email. OTP, biometrics, and A1/A3 require consenting recipients
and Web PKI hardware or files.

## License

MIT — see [LICENSE](LICENSE).
