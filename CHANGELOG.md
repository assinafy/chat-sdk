# Changelog

All notable changes to `@assinafy/chat-sdk` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.14.1] - 2026-12-31

### Fixed

- An ID of `.` or `..` rejects with `ConfigurationError` instead of sending the
  request to another route.
- The default `fetch` works in browsers, which reject it when it is called as a
  method of another object.
- AI tools: `create_assignment` accepts a missing `method` (`virtual`) and a null
  `max_total_credits`; `instantiate_template` accepts null `name`, `message` and
  `max_total_credits`; `list_documents` accepts descending sorts; an empty
  `accountId` uses the configured workspace.
- `renderMarkdown` escapes `Text` marked with `markdown: false`.
- `auth.changePassword` types the `access_token` that replaces a login token.
- The OAuth example keeps connection attempts and tokens per browser session.

### Changed

- The API reference documents the replacement login token, workspace deletion
  blockers, `FreeWorkspaceLimit` and `certificated_at` in document verification.
- Development dependencies resolve to patched `minimatch` and
  `brace-expansion` releases.

## [2.14.0] - 2026-12-29

### Added

- Document retention: `accounts.getDocumentRetention`, `updateDocumentRetention`,
  `listHiddenDocuments` and `restoreHiddenDocument`, plus `documents.getRetention`
  and `documents.keep`.
- Signer replacement by the sender with `assignments.previewSignerReplacement` and
  `replaceSigner`.
- `signature.getWorkflow`, `signature.handoff` and `signature.approve` for signers
  who pass documents on and for approvers.
- `approvers`, `allow_handoff`, `hide_signers`, `hide_signer_count` and
  `require_signature_image` on the assignment, envelope, template and AI tool
  inputs that accept them, and per-document `field_name` and `field_required`.
- `idempotencyKey` for creating accounts, documents, fields, signers, tags, teams
  and assignments.
- Signer-document status, method and tag filters, usage counts on tags,
  `awaiting_certification` in document search, default tags in template lists,
  delivery-history sorting, workspace colors and `cancel_previous_links` on signer
  updates.
- Email-failure and plan-limit notification settings, activity locations, and the
  approval, handoff, replacement, delivery and expiration webhook event types.

### Changed

- `tags.setForDocument`, `tags.addToDocument` and the `tag_document` tool are
  documented and named for tag names, which is what the API reads. The tool takes
  `tags`; `tagIds` is no longer part of its schema.
- Cost estimates require `signers` for `collect` too, and `entries` is optional.
- `accounts.uploadLogo` returns the stored image type and version.
- A safe read is no longer held for a `Retry-After` above 60 seconds: the error
  carries the delay in `retryAfterSeconds`.
- Markdown cards escape document and signer names, fields, options and table cells.
- `url` and `email` of a webhook endpoint and `event` of a delivery are typed as
  nullable, as the API returns them.

### Fixed

- `readAuthorizationCallback` accepts a request path with its query, such as
  Node's `req.url`.
- `onCommand` matches a command followed by several lines.
- An empty JSON success response resolves to `undefined`.

## [2.13.0] - 2026-12-17

### Added

- Template team assignment with `templates.setTeam`, template status and tag filters,
  and template counts in team moves.
- Optional scroll requirements for immediate and scheduled assignments, signing
  context expansion and explicit scroll declarations for single and batch signing.
- Choice fields with menu or radio display, checkbox values and numeric signing inputs.
- Workspace MFA policy, login challenge methods and the Teams feature flag.

### Fixed

- Assignment estimates preserve signer IDs, steps and embedding for contacts
  signing in two capacities. Collect fields, template roles and envelope signers
  carry their declared capacities.
- Template creation and expiration resets accept Unix seconds and nullable dates.
- Field creation and updates send activation, type and required settings.

## [2.12.0] - 2026-12-12

### Added

- Workspace teams, membership and permission settings through `client.teams`,
  including the `teams:read` and `teams:write` OAuth scopes.
- Team selection on document upload and template creation, plus
  `documents.setTeam` and `envelopes.setTeam` for existing records.
- Workspace identity through `accounts.getCustomer` and `accounts.updateCustomer`,
  subscription type and features in usage responses, and signer language
  selection through `signature.setLanguage`.
- Signer access codes for document detail, page images, thumbnails, original
  downloads and field validation.

### Fixed

- `signature.downloadDocument` sends the supplied signer code without
  workspace credentials.

### Changed

- Virtual assignments accept an omitted method, Unix expiration times and
  nullable expiration and credit limits. Collect assignments can infer signers
  from placed fields and require at least one field.
- Development and CI use Node.js 24.24.0 and 26.15.0 LTS.

## [2.11.0] - 2026-12-08

### Added

- Automatic `daily` and `weekly` reminders for assignment and envelope
  creation and scheduling, with signer-controlled stopping through
  `signature.stopReminders`.
- Conditional document deletion through `unassignedOnly`, including protective
  deletion by the AI document tool.
- The `signature_reminder_sent` webhook event type.

### Changed

- Assignment copy receivers use `copy_receiver_ids`; `copy_receivers` is a
  deprecated SDK input alias.
- Shared pagination accepts up to 50 records per page.
- Digital-certificate pricing examples use 0.45 credits per signer.
- The operation index covers all 148 published operations.
- TypeScript configuration reports deprecation diagnostics without suppression.
- TypeScript ESLint tooling uses 8.75.0.
- Development and CI use Node.js 24.23.0 and 26.14.0 LTS.
- GitHub workflows use `actions/setup-node` 7.2.0 pinned to its release commit.

## [2.10.0] - 2026-12-02

### Added

- Signer document search accepts `envelope_id` together with `search`; the
  existing string search argument remains supported.

### Changed

- The API operation index covers the 147 operations in the published contract,
  while live authentication compatibility methods remain available.
- Document statistics use the published notification and verification counters;
  legacy bypass counter properties are optional and deprecated.
- Development tooling pins `minimatch` 11.0.10.

### Removed

- API-key creation request documentation. The SDK exposes key inspection and
  revocation only.

### Fixed

- Malformed pagination headers resolve to bounded metadata, keeping document
  and signer iterators finite.
- HTML cards map heading levels to fixed tag names at runtime.
- Manual releases require the checked-out commit to match the selected tag.
- Webhook endpoint tools remove signing secrets from list and detail results as
  well as create and update results.

## [2.9.1] - 2026-12-01

### Fixed

- Updated the development dependency tree to prevent Windows batch argument
  injection through `cross-spawn`.
- Corrected the pinned CodeQL 4.39.5 action revisions used by analysis and
  Scorecard workflows.

## [2.9.0] - 2026-11-30

### Added

- Document cancellation through `client.documents.cancel`, preserving the
  cancelled document, its files and its history.

### Changed

- Scheduled sends, document watchers, signer capacities, notification history,
  envelope reminder estimates and JPEG signature uploads follow the published
  158-operation API contract.
- Scheduled-send responses include `next_attempt_at`, and AI assignment and
  template tools accept embedded signers.
- The English guide provides a compact signing, OAuth, contracts, envelopes and
  embedded-signing flow in fewer than 350 lines.
- Development tooling uses current Node.js 24 types, Vitest 5.1.2, ESLint
  10.16.0 and pinned CodeQL 4.39.5 actions.

### Removed

- Programmatic API-key creation. Create server credentials in the dashboard;
  reading and deleting the current key remain available.

### Fixed

- Card entry-point declarations expose builder names in both TypeScript
  namespaces without private generated types.

## [2.8.0] - 2026-11-24

### Added

- Assignment and envelope scheduling, pending-send cancellation and
  immediate dispatch, with shared workspace pagination.
- Document watchers, signer capacities and notification delivery history.
- Envelope reminder cost estimates and assignment `sign_as` inputs,
  including the assignment AI tools.

### Fixed

- Signature uploads preserve a Blob's media type unless explicitly overridden.
- OAuth discovery and callback issuer checks require exact matches, including
  trailing slashes.

### Changed

- Development tooling uses paired Vitest 5.1.1 and coverage packages, tsup 9,
  dotenv 18 and updated ESLint tooling. Node.js 24 and 26 LTS remain supported.
- GitHub workflows use updated pinned CodeQL, Scorecard and artifact actions.

## [2.7.0] - 2026-11-11

### Added

- Envelope creation, cost estimates, document management, progress, downloads,
  cancellation and reminders through `client.envelopes`.
- Embedded signing origins and single-use iframe sessions through `client.embedded`.
- Workspace usage and notification policies, personal push preferences, signer
  branding, certified-copy delivery and manual webhook tests.
- Embedded signer flags, creation credit ceilings, template idempotency keys,
  envelope document filters and expansions, signed renders and activity pagination.
- Webhook secret rotation with a 24-hour overlap and delivery duration metadata.

### Changed

- Signer context methods return `SigningDocument`, including compact closed-code
  responses and signer-scoped assignments. Check optional document fields before use.
- Signing URLs and unlimited cost-estimate balances accept null. Delivery history
  includes delivered/opened stages; contract list discriminators are optional.
- Development and CI use Node.js 24.22.3 and 26.13.1 LTS with compatible patched
  tooling. CodeQL action updates are grouped at one version.

### Fixed

- Signer data confirmation forwards email, WhatsApp phone and terms acceptance.
  Legacy name and government-ID properties remain deprecated inputs.
- AI assignment and template tools preserve credit ceilings, including zero,
  and accept at most one notification channel per signer.
- Certificate cost estimates accept the API’s default virtual method when omitted.
- Explicitly blank OAuth userinfo tokens reject before any request.
- All chat adapters start before incoming messages can be lost during setup;
  teardown waits for pending initialization after a failure.
- Error paths redact embed-session and certified-copy download tokens.

## [2.6.1] - 2026-11-02

### Changed

- The Portuguese guide presents the complete signing and OAuth lifecycles in a
  compact quick start; full method payloads remain in the API reference.
- Development tooling pins `minimatch` 11.0.4.

### Fixed

- Public login, password recovery, document verification, public-document and
  signer-download requests use a credential-free transport.
- SDK-generated OAuth token-response errors identify `/oauth/token` and the
  `POST` method.

## [2.6.0] - 2026-10-28

### Added

- Automatic GitHub Releases with the version's changelog entries and the
  published package attached after both registries succeed.
- Contract lifecycle management through `client.contracts`: listing, terms,
  amendment families, renewal and termination, with timestamp preconditions.
- Contract notification preferences, typed contract webhook events and the
  delivered `WebhookEvent` payload.
- Template signer bindings using email, name and WhatsApp phone number.
- Assignment workspace/sort filters, document search/activity sorting and
  webhook endpoint URL filtering.

### Changed

- Requests send only declared fields while preserving nullable and free-form
  values supported by the operation.
- Resend estimates expose `ResendCostEstimate`; `credit_balance` may be null.
  Assignment `document_id` and `sender_email` may also be null. Existing callers
  should handle those values; legacy optional estimate fields remain available.
- Webhook endpoint responses include held-delivery state and optional one-time
  secrets; dispatches include attempt and retry metadata.
- Development and releases use Node.js 26.13.0 LTS. Node.js 24 remains supported
  and is tested alongside Node.js 26.
- Vitest and its coverage provider use the patched 4.1.12 release.

### Fixed

- OAuth callback parsing accepts unescaped issuer URLs in query strings.
- The OAuth example keeps refresh and disconnect operations attached to their
  original connection during a reconnect.
- Error constructors retain `instanceof` identity across package subpaths in
  both ESM and CommonJS builds. SDK argument failures use `ConfigurationError`.
- Markdown URL rendering preserves literal entities and query separators.
- AI webhook create/update results omit signing secrets.

## [2.5.1] - 2026-10-19

### Fixed

- `assignments.create` and `assignments.estimateCost` reject
  `DigitalCertificate` signers unless the assignment method is `virtual`, with
  the stable configuration error code `DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL`.

## [2.5.0] - 2026-10-16

### Added

- Biometric verification with `IdDocumentFaceMatchBasic`: signer session status,
  explicit consent and hosted capture, workspace identity evidence and images,
  and approval/rejection decisions.
- `webhooks.deleteEndpointByUrl(accountId, url)` deletes an endpoint by its exact
  registered URL.
- AI signer creation accepts `government_id`; assignment and template tools
  accept biometric verification and the `pending_identity_review` status.

### Changed

- Assignment creation and template estimates send only declared request fields.
- Field and template preparation errors reject through promises.
- Development and CI use Node.js 24.22.0 LTS.

### Fixed

- Adapter shutdown continues after synchronous teardown failures.

### Security

- Standard Webhooks verification rejects malformed base64 keys and signatures.
- Thread key/value storage is scoped to the adapter and thread together;
  duplicate adapter names are rejected.
  Persistent backends must migrate thread IDs to `JSON.stringify([adapterName,
  threadId])` for values accessed through `Thread`; subscription IDs are unchanged.

## [2.4.1] - 2026-10-11

### Added

- `client.signature.listDocumentsAsWorkspace(signerId, query?)` and
  `client.signature.searchDocumentsAsWorkspace(signerId, search?)` read a
  signer's documents with the workspace's API key or bearer token.
- `ApiError.rateLimit` (`X-Rate-Limit-Limit`, `-Remaining`, `-Reset`) and
  `ApiError.retryAfterSeconds` (`Retry-After`, sent with `429 Too Many
  Requests`) on failed requests.
- `assignments.resetExpiration(documentId, assignmentId, null)` removes an
  assignment's expiration.
- `government_id` on `CreateSignerInput`.

### Changed

- `documents.sendPublicToken(documentId, input)` sends
  `{ "channel": "email", "recipient": "<signer email>" }`; both are required,
  `email` is the only channel, and the result type is the
  `{ document, channel, recipient }` payload. The deprecated `{ email }` input
  is sent in that form. The `send_public_token` AI tool takes
  `{ documentId, recipient }`.
- `assignments.estimateCost` sends only the priced signer settings
  (`verification_method`, `notification_methods`); signer ids are not sent.
  `signers` is required for `virtual` and `entries` for `collect`.
- Requests carry only the fields each operation defines:
  - `documents.upload` sends the `file` part only; the deprecated `tags` input
    is ignored (attach tags with `tags.addToDocument`).
  - `fields.create` sends `name`, `type`, `regex`, `is_required`;
    `fields.update` sends `name`, `regex`, `is_active`.
  - `templates.instantiate` sends the published signer and `editor_fields`
    shapes; a keyed `editor_fields` object is converted to the array form.
  - `templates.list` no longer sends `status` or `tags`;
    `signature.listDocuments` no longer sends `status`, `method` or `tags`.
  - `signers.confirmDataForDocument` sends `full_name`, `email` and
    `government_id`; `has_accepted_terms: true` accepts the terms through the
    accept-terms operation right after the confirmation.

### Security

- Every method that takes a signer access code rejects a missing or blank code
  with `ConfigurationError` before sending, and sends the code as the only
  credential: the client's API key or bearer token is no longer attached to
  signer-facing requests.
- `fields.validate` and `fields.validateMultiple` use the workspace's
  credentials only and reject `options.accessCode` instead of validating with
  the workspace's credentials in its place. The `validate_field` and
  `validate_fields` AI tools no longer take an access code.
