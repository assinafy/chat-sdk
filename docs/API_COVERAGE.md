# Assinafy v1 API operation index

This index lists the 175 published Assinafy v1 operations, their SDK methods, request and
response documentation, and authentication mode. Paths include the `/v1`
prefix; SDK resource methods use a `baseUrl` that already contains it.

Sections after the tables record live compatibility routes that are absent from
the published document and optional query parameters some list methods forward.

OpenAPI source:
[https://api.assinafy.com.br/v1/docs/openapi.json](https://api.assinafy.com.br/v1/docs/openapi.json).

Authentication labels:

- **Bearer / API key** — either `Authorization: Bearer …` or `X-Api-Key: …`.
- **Signer access code** — the signer access code required by signer-facing operations.
- **Public** — no API credential. The OAuth token and revocation endpoints are
  public in this sense: they authenticate the *application* with its
  `client_id` (and, for confidential applications, `client_secret`) in the
  request body, and the SDK deliberately withholds the workspace API key from
  them.

## Operation counts

| API group | Operations |
| --- | ---: |
| Accounts | 19 |
| Assignments | 18 |
| Authentication | 4 |
| Contracts | 6 |
| Documents | 23 |
| Embedded Signing | 6 |
| Envelopes | 14 |
| Fields | 8 |
| OAuth | 4 |
| Signers | 5 |
| Signing | 30 |
| Tags | 4 |
| Teams | 12 |
| Templates | 1 |
| Users | 6 |
| Webhooks | 15 |
| **Total** | **175** |

## Operations

### Accounts

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}` | `client.accounts.get` | [Request](API_REFERENCE.md#accounts-get) | [Unwrapped response](API_REFERENCE.md#accounts-get) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}` | `client.accounts.update` | [Request](API_REFERENCE.md#accounts-update) | [Unwrapped response](API_REFERENCE.md#accounts-update) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}` | `client.accounts.remove` | [Request](API_REFERENCE.md#accounts-remove) | [Unwrapped response](API_REFERENCE.md#accounts-remove) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/theme` | `client.accounts.getTheme` | [Request](API_REFERENCE.md#accounts-get-theme) | [Unwrapped response](API_REFERENCE.md#accounts-get-theme) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/logo` | `client.accounts.downloadLogo` | [Request](API_REFERENCE.md#accounts-download-logo) | [Raw response](API_REFERENCE.md#accounts-download-logo) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/logo` | `client.accounts.uploadLogo` | [Request](API_REFERENCE.md#accounts-upload-logo) | [Unwrapped response](API_REFERENCE.md#accounts-upload-logo) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/logo` | `client.accounts.deleteLogo` | [Request](API_REFERENCE.md#accounts-delete-logo) | [Unwrapped response](API_REFERENCE.md#accounts-delete-logo) | Bearer / API key |
| GET | `/v1/accounts` | `client.accounts.list` | [Request](API_REFERENCE.md#accounts-list) | [Unwrapped response](API_REFERENCE.md#accounts-list) | Bearer / API key |
| POST | `/v1/accounts` | `client.accounts.create` | [Request](API_REFERENCE.md#accounts-create) | [Unwrapped response](API_REFERENCE.md#accounts-create) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/stats` | `client.accounts.getStats` | [Request](API_REFERENCE.md#accounts-get-stats) | [Unwrapped response](API_REFERENCE.md#accounts-get-stats) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/customer` | `client.accounts.getCustomer` | [Request](API_REFERENCE.md#accounts-get-customer) | [Unwrapped response](API_REFERENCE.md#workspace-identity) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/accounts/{accountId}/customer` | `client.accounts.updateCustomer` | [Request](API_REFERENCE.md#accounts-update-customer) | [Unwrapped response](API_REFERENCE.md#workspace-identity) | Bearer / API key (owner only, no OAuth) |
| GET | `/v1/accounts/{accountId}/document-retention` | `client.accounts.getDocumentRetention` | [Request](API_REFERENCE.md#accounts-get-document-retention) | [Unwrapped response](API_REFERENCE.md#document-retention) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/accounts/{accountId}/document-retention` | `client.accounts.updateDocumentRetention` | [Request](API_REFERENCE.md#accounts-update-document-retention) | [Unwrapped response](API_REFERENCE.md#document-retention) | Bearer / API key (owner only, no OAuth) |
| GET | `/v1/accounts/{accountId}/document-retention/hidden` | `client.accounts.listHiddenDocuments` | [Request](API_REFERENCE.md#accounts-list-hidden-documents) | [Unwrapped response](API_REFERENCE.md#hidden-documents) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/accounts/{accountId}/document-retention/hidden/{documentId}/restore` | `client.accounts.restoreHiddenDocument` | [Request](API_REFERENCE.md#accounts-restore-hidden-document) | [Unwrapped response](API_REFERENCE.md#document-retention) | Bearer / API key (owner only, no OAuth) |

### Assignments

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/assignments` | `client.assignments.list` | [Request](API_REFERENCE.md#assignments-list) | [Unwrapped response](API_REFERENCE.md#assignments-list) | Bearer / API key |
| POST | `/v1/documents/{documentId}/assignments` | `client.assignments.create` | [Request](API_REFERENCE.md#assignments-create) | [Unwrapped response](API_REFERENCE.md#assignments-create) | Bearer / API key |
| POST | `/v1/documents/{documentId}/assignments/estimate-cost` | `client.assignments.estimateCost` | [Request](API_REFERENCE.md#assignments-estimate-cost) | [Unwrapped response](API_REFERENCE.md#assignments-estimate-cost) | Bearer / API key |
| PUT | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/resend` | `client.assignments.resendToSigner` | [Request](API_REFERENCE.md#assignments-resend-to-signer) | [Unwrapped response](API_REFERENCE.md#assignments-resend-to-signer) | Bearer / API key |
| POST | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/estimate-resend-cost` | `client.assignments.estimateResendCost` | [Request](API_REFERENCE.md#assignments-estimate-resend-cost) | [Unwrapped response](API_REFERENCE.md#assignments-estimate-resend-cost) | Bearer / API key |
| PUT | `/v1/documents/{documentId}/assignments/{assignmentId}/reset-expiration` | `client.assignments.resetExpiration` | [Request](API_REFERENCE.md#assignments-reset-expiration) | [Unwrapped response](API_REFERENCE.md#assignments-reset-expiration) | Bearer / API key |
| GET | `/v1/documents/{documentId}/assignments/{assignmentId}/whatsapp-notifications` | `client.assignments.whatsappNotifications` | [Request](API_REFERENCE.md#assignments-whatsapp-notifications) | [Unwrapped response](API_REFERENCE.md#assignments-whatsapp-notifications) | Bearer / API key |
| GET | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification` | `client.assignments.getSignerIdentityReview` | [Request](API_REFERENCE.md#assignments-get-signer-identity-review) | [Unwrapped response](API_REFERENCE.md#assignments-get-signer-identity-review) | Bearer / API key |
| GET | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/images/{name}` | `client.assignments.downloadSignerIdentityReviewImage` | [Request](API_REFERENCE.md#assignments-download-signer-identity-review-image) | [Raw response](API_REFERENCE.md#assignments-download-signer-identity-review-image) | Bearer / API key |
| POST | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/review` | `client.assignments.reviewSignerIdentity` | [Request](API_REFERENCE.md#assignments-review-signer-identity) | [Unwrapped response](API_REFERENCE.md#assignments-review-signer-identity) | Bearer / API key |
| GET | `/v1/documents/{documentId}/signers/{signerId}/replacement` | `client.assignments.previewSignerReplacement` | [Request](API_REFERENCE.md#assignments-preview-signer-replacement) | [Unwrapped response](API_REFERENCE.md#signer-replacement) | Bearer / API key (sender only, no OAuth) |
| POST | `/v1/documents/{documentId}/signers/{signerId}/replacement` | `client.assignments.replaceSigner` | [Request](API_REFERENCE.md#assignments-replace-signer) | [Unwrapped response](API_REFERENCE.md#assignments-replace-signer) | Bearer / API key (sender only, no OAuth) |

### Authentication

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| POST | `/v1/login` | `client.auth.login` | [Request](API_REFERENCE.md#auth-login) | [Unwrapped response](API_REFERENCE.md#auth-login) | Public |
| PUT | `/v1/authentication/request-password-reset` | `client.auth.requestPasswordReset` | [Request](API_REFERENCE.md#auth-request-password-reset) | [Unwrapped response](API_REFERENCE.md#auth-request-password-reset) | Public |
| PUT | `/v1/authentication/reset-password` | `client.auth.resetPassword` | [Request](API_REFERENCE.md#auth-reset-password) | [Unwrapped response](API_REFERENCE.md#auth-reset-password) | Public |
| PUT | `/v1/authentication/change-password` | `client.auth.changePassword` | [Request](API_REFERENCE.md#auth-change-password) | [Unwrapped response](API_REFERENCE.md#auth-change-password) | Bearer / API key |

### Contracts

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/contracts` | `client.contracts.list` | [Request](API_REFERENCE.md#contracts-list) | [Unwrapped response](API_REFERENCE.md#contract-list-response) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/documents/{documentId}/contract` | `client.contracts.get` | [Request](API_REFERENCE.md#contracts-get) | [Unwrapped response](API_REFERENCE.md#contract-response) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/documents/{documentId}/contract` | `client.contracts.update` | [Request](API_REFERENCE.md#contracts-update) | [Unwrapped response](API_REFERENCE.md#contract-response) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/documents/{documentId}/contract/related` | `client.contracts.related` | [Request](API_REFERENCE.md#contracts-related) | [Unwrapped response](API_REFERENCE.md#contract-response) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/documents/{documentId}/contract/renew` | `client.contracts.renew` | [Request](API_REFERENCE.md#contracts-renew) | [Unwrapped response](API_REFERENCE.md#contract-renewal-response) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/documents/{documentId}/contract/terminate` | `client.contracts.terminate` | [Request](API_REFERENCE.md#contracts-terminate) | [Unwrapped response](API_REFERENCE.md#contract-termination-response) | Bearer / API key |

### Documents

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/documents/{documentId}/activities` | `client.documents.activities` | [Request](API_REFERENCE.md#documents-activities) | [Unwrapped response](API_REFERENCE.md#documents-activities) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/documents` | `client.documents.list` | [Request](API_REFERENCE.md#documents-list) | [Unwrapped response](API_REFERENCE.md#documents-list) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/documents` | `client.documents.upload` | [Request](API_REFERENCE.md#documents-upload) | [Unwrapped response](API_REFERENCE.md#documents-upload) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/documents/search` | `client.documents.search` | [Request](API_REFERENCE.md#documents-search) | [Unwrapped response](API_REFERENCE.md#documents-search) | Bearer / API key |
| GET | `/v1/documents/statuses` | `client.documents.statuses` | [Request](API_REFERENCE.md#documents-statuses) | [Unwrapped response](API_REFERENCE.md#documents-statuses) | Bearer / API key |
| GET | `/v1/documents/{documentId}` | `client.documents.get` | [Request](API_REFERENCE.md#documents-get) | [Unwrapped response](API_REFERENCE.md#documents-get) | Bearer / API key or signer access code |
| DELETE | `/v1/documents/{documentId}` | `client.documents.remove` | [Request](API_REFERENCE.md#documents-remove) | [Unwrapped response](API_REFERENCE.md#documents-remove) | Bearer / API key |
| PUT | `/v1/documents/{documentId}/cancel` | `client.documents.cancel` | [Request](API_REFERENCE.md#documents-cancel) | [Unwrapped response](API_REFERENCE.md#document-response) | Bearer / API key |
| PATCH | `/v1/documents/{documentId}` | `client.documents.rename` | [Request](API_REFERENCE.md#documents-rename) | [Unwrapped response](API_REFERENCE.md#documents-rename) | Bearer / API key |
| GET | `/v1/documents/{documentId}/download/{artifactName}` | `client.documents.download` | [Request](API_REFERENCE.md#documents-download) | [Raw response](API_REFERENCE.md#documents-download) | Bearer / API key or signer access code |
| GET | `/v1/documents/{documentSignatureHash}/verify` | `client.documents.verify` | [Request](API_REFERENCE.md#documents-verify) | [Unwrapped response](API_REFERENCE.md#documents-verify) | Public |
| GET | `/v1/documents/{documentId}/retention` | `client.documents.getRetention` | [Request](API_REFERENCE.md#documents-get-retention) | [Unwrapped response](API_REFERENCE.md#document-retention) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/documents/{documentId}/retention/keep` | `client.documents.keep` | [Request](API_REFERENCE.md#documents-keep) | [Unwrapped response](API_REFERENCE.md#document-retention) | Bearer / API key (owner only, no OAuth) |
| GET | `/v1/accounts/{accountId}/documents/{documentId}/tags` | `client.tags.listForDocument` | [Request](API_REFERENCE.md#tags-list-for-document) | [Unwrapped response](API_REFERENCE.md#tags-list-for-document) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/documents/{documentId}/tags` | `client.tags.setForDocument` | [Request](API_REFERENCE.md#tags-set-for-document) | [Unwrapped response](API_REFERENCE.md#tags-set-for-document) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/documents/{documentId}/tags` | `client.tags.addToDocument` | [Request](API_REFERENCE.md#tags-add-to-document) | [Unwrapped response](API_REFERENCE.md#tags-add-to-document) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/documents/{documentId}/tags/{tagId}` | `client.tags.removeFromDocument` | [Request](API_REFERENCE.md#tags-remove-from-document) | [Unwrapped response](API_REFERENCE.md#tags-remove-from-document) | Bearer / API key |
| GET | `/v1/documents/{documentId}/thumbnail` | `client.documents.thumbnail` | [Request](API_REFERENCE.md#documents-thumbnail) | [Raw response](API_REFERENCE.md#documents-thumbnail) | Bearer / API key or signer access code |
| GET | `/v1/documents/{documentId}/pages/{pageId}/download` | `client.documents.downloadPage` | [Request](API_REFERENCE.md#documents-download-page) | [Raw response](API_REFERENCE.md#documents-download-page) | Bearer / API key or signer access code |
| POST | `/v1/accounts/{accountId}/templates/{templateId}/documents` | `client.templates.instantiate` | [Request](API_REFERENCE.md#templates-instantiate) | [Unwrapped response](API_REFERENCE.md#templates-instantiate) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/templates/{templateId}/documents/estimate-cost` | `client.templates.estimateCost` | [Request](API_REFERENCE.md#templates-estimate-cost) | [Unwrapped response](API_REFERENCE.md#templates-estimate-cost) | Bearer / API key |

### Fields

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/fields` | `client.fields.list` | [Request](API_REFERENCE.md#fields-list) | [Unwrapped response](API_REFERENCE.md#fields-list) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/fields` | `client.fields.create` | [Request](API_REFERENCE.md#fields-create) | [Unwrapped response](API_REFERENCE.md#fields-create) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/fields/{fieldId}` | `client.fields.get` | [Request](API_REFERENCE.md#fields-get) | [Unwrapped response](API_REFERENCE.md#fields-get) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/fields/{fieldId}` | `client.fields.update` | [Request](API_REFERENCE.md#fields-update) | [Unwrapped response](API_REFERENCE.md#fields-update) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/fields/{fieldId}` | `client.fields.remove` | [Request](API_REFERENCE.md#fields-remove) | [Unwrapped response](API_REFERENCE.md#fields-remove) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/fields/{fieldId}/validate` | `client.fields.validate` | [Request](API_REFERENCE.md#fields-validate) | [Unwrapped response](API_REFERENCE.md#fields-validate) | Bearer / API key or signer access code |
| POST | `/v1/accounts/{accountId}/fields/validate-multiple` | `client.fields.validateMultiple` | [Request](API_REFERENCE.md#fields-validate-multiple) | [Unwrapped response](API_REFERENCE.md#fields-validate-multiple) | Bearer / API key or signer access code |
| GET | `/v1/field-types` | `client.fields.listTypes` | [Request](API_REFERENCE.md#fields-list-types) | [Unwrapped response](API_REFERENCE.md#fields-list-types) | Bearer / API key |

### OAuth

Used only by applications acting inside other people's workspaces. Responses
here are flat JSON, not the `{ status, message, data }` envelope the rest of the
API uses, so standard OAuth libraries work unchanged.

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/.well-known/oauth-protected-resource` | `client.oauth.getProtectedResourceMetadata` | [Request](API_REFERENCE.md#oauth-get-protected-resource-metadata) | [Flat response](API_REFERENCE.md#protected-resource-metadata-response) | Public |
| POST | `/v1/oauth/token` | `client.oauth.exchangeCode`, `client.oauth.refreshToken` | [Request](API_REFERENCE.md#token-exchange-request) | [Flat response](API_REFERENCE.md#token-response) | Public |
| POST | `/v1/oauth/revoke` | `client.oauth.revokeToken` | [Request](API_REFERENCE.md#token-revocation-request) | [Unwrapped response](API_REFERENCE.md#oauth-revoke-token) | Public |
| GET | `/v1/oauth/userinfo` | `client.oauth.getUserInfo` | [Request](API_REFERENCE.md#oauth-get-user-info) | [Flat response](API_REFERENCE.md#userinfo-response) | Bearer |

The path of the protected-resource document has no `/v1` prefix: RFC 8615 places
it at the host root. The SDK derives that origin from the configured `baseUrl`.

### Signers

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/signers` | `client.signers.list` | [Request](API_REFERENCE.md#signers-list) | [Unwrapped response](API_REFERENCE.md#signers-list) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/signers` | `client.signers.create` | [Request](API_REFERENCE.md#signers-create) | [Unwrapped response](API_REFERENCE.md#signers-create) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/signers/{signerId}` | `client.signers.get` | [Request](API_REFERENCE.md#signers-get) | [Unwrapped response](API_REFERENCE.md#signers-get) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/signers/{signerId}` | `client.signers.update` | [Request](API_REFERENCE.md#signers-update) | [Unwrapped response](API_REFERENCE.md#signers-update) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/signers/{signerId}` | `client.signers.remove` | [Request](API_REFERENCE.md#signers-remove) | [Unwrapped response](API_REFERENCE.md#signers-remove) | Bearer / API key |

### Signing

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/public/documents/{documentId}` | `client.documents.publicGet` | [Request](API_REFERENCE.md#documents-public-get) | [Unwrapped response](API_REFERENCE.md#documents-public-get) | Public |
| PUT | `/v1/public/documents/{documentId}/send-token` | `client.documents.sendPublicToken` | [Request](API_REFERENCE.md#documents-send-public-token) | [Unwrapped response](API_REFERENCE.md#documents-send-public-token) | Public |
| GET | `/v1/signers/self` | `client.signature.self` | [Request](API_REFERENCE.md#signature-self) | [Unwrapped response](API_REFERENCE.md#signature-self) | Signer access code |
| GET | `/v1/signers/{signerId}/document` | `client.signature.currentDocument` | [Request](API_REFERENCE.md#signature-current-document) | [Unwrapped response](API_REFERENCE.md#signature-current-document) | Signer access code |
| GET | `/v1/sign` | `client.signature.signContext` | [Request](API_REFERENCE.md#signature-sign-context) | [Unwrapped response](API_REFERENCE.md#signature-sign-context) | Signer access code |
| POST | `/v1/documents/{documentId}/assignments/{assignmentId}` | `client.signature.sign` | [Request](API_REFERENCE.md#signature-sign) | [Unwrapped response](API_REFERENCE.md#signature-sign) | Signer access code |
| PUT | `/v1/documents/{documentId}/assignments/{assignmentId}/reject` | `client.signature.decline` | [Request](API_REFERENCE.md#signature-decline) | [Unwrapped response](API_REFERENCE.md#signature-decline) | Signer access code |
| PUT | `/v1/signers/documents/sign-multiple` | `client.signature.signMultiple` | [Request](API_REFERENCE.md#signature-sign-multiple) | [Unwrapped response](API_REFERENCE.md#signature-sign-multiple) | Signer access code |
| PUT | `/v1/signers/documents/decline-multiple` | `client.signature.declineMultiple` | [Request](API_REFERENCE.md#signature-decline-multiple) | [Unwrapped response](API_REFERENCE.md#signature-decline-multiple) | Signer access code |
| POST | `/v1/verify` | `client.signature.verify` | [Request](API_REFERENCE.md#signature-verify) | [Unwrapped response](API_REFERENCE.md#signature-verify) | Signer access code |
| PUT | `/v1/documents/{documentId}/signers/confirm-data` | `client.signers.confirmDataForDocument` | [Request](API_REFERENCE.md#signers-confirm-data-for-document) | [Unwrapped response](API_REFERENCE.md#signers-confirm-data-for-document) | Signer access code |
| PUT | `/v1/signers/accept-terms` | `client.signature.acceptTerms` | [Request](API_REFERENCE.md#signature-accept-terms) | [Unwrapped response](API_REFERENCE.md#signature-accept-terms) | Signer access code |
| PUT | `/v1/signers/stop-reminders` | `client.signature.stopReminders` | [Request](API_REFERENCE.md#signature-stop-reminders) | [Unwrapped response](API_REFERENCE.md#signature-stop-reminders) | Signer access code |
| POST | `/v1/signature` | `client.signature.upload` | [Request](API_REFERENCE.md#signature-upload) | [Unwrapped response](API_REFERENCE.md#signature-upload) | Signer access code |
| GET | `/v1/signature/{signatureType}` | `client.signature.download` | [Request](API_REFERENCE.md#signature-download) | [Raw response](API_REFERENCE.md#signature-download) | Signer access code |
| GET | `/v1/signers/{signerId}/documents` | `client.signature.listDocuments` (signer code), `client.signature.listDocumentsAsWorkspace` (workspace) | [Request](API_REFERENCE.md#signature-list-documents) | [Unwrapped response](API_REFERENCE.md#signature-list-documents) | Signer access code, or Bearer / API key |
| GET | `/v1/signers/{signerId}/documents/search` | `client.signature.searchDocuments` (signer code), `client.signature.searchDocumentsAsWorkspace` (workspace) | [Request](API_REFERENCE.md#signature-search-documents) | [Unwrapped response](API_REFERENCE.md#signature-search-documents) | Signer access code, or Bearer / API key |
| GET | `/v1/signers/{signerId}/documents/{documentId}/download/{artifactName}` | `client.signature.downloadDocument` | [Request](API_REFERENCE.md#signature-download-document) | [Raw response](API_REFERENCE.md#signature-download-document) | Signer access code |
| GET | `/v1/signers/identity-verification` | `client.signature.getIdentityVerification` | [Request](API_REFERENCE.md#signature-get-identity-verification) | [Unwrapped response](API_REFERENCE.md#signature-get-identity-verification) | Signer access code |
| POST | `/v1/signers/identity-verification` | `client.signature.startIdentityVerification` | [Request](API_REFERENCE.md#signature-start-identity-verification) | [Unwrapped response](API_REFERENCE.md#signature-start-identity-verification) | Signer access code |
| PUT | `/v1/signers/language` | `client.signature.setLanguage` | [Request](API_REFERENCE.md#signature-set-language) | [Unwrapped response](API_REFERENCE.md#signer-language) | Signer access code |
| GET | `/v1/signers/workflow` | `client.signature.getWorkflow` | [Request](API_REFERENCE.md#signature-get-workflow) | [Unwrapped response](API_REFERENCE.md#signer-workflow) | Signer access code |
| POST | `/v1/signers/handoff` | `client.signature.handoff` | [Request](API_REFERENCE.md#signature-handoff) | [Unwrapped response](API_REFERENCE.md#signature-handoff) | Signer access code |
| POST | `/v1/signers/approve` | `client.signature.approve` | [Request](API_REFERENCE.md#signature-approve) | [Unwrapped response](API_REFERENCE.md#signature-approve) | Signer access code |

### Tags

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/tags` | `client.tags.list` | [Request](API_REFERENCE.md#tags-list) | [Unwrapped response](API_REFERENCE.md#tags-list) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/tags` | `client.tags.create` | [Request](API_REFERENCE.md#tags-create) | [Unwrapped response](API_REFERENCE.md#tags-create) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/tags/{tagId}` | `client.tags.update` | [Request](API_REFERENCE.md#tags-update) | [Unwrapped response](API_REFERENCE.md#tags-update) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/tags/{tagId}` | `client.tags.remove` | [Request](API_REFERENCE.md#tags-remove) | [Unwrapped response](API_REFERENCE.md#tags-remove) | Bearer / API key |

### Teams

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/teams` | `client.teams.list` | [Request](API_REFERENCE.md#teams-list) | [Unwrapped response](API_REFERENCE.md#team-records) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/teams` | `client.teams.create` | [Request](API_REFERENCE.md#teams-create) | [Unwrapped response](API_REFERENCE.md#team-records) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/teams/{teamId}` | `client.teams.update` | [Request](API_REFERENCE.md#teams-update) | [Unwrapped response](API_REFERENCE.md#team-records) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/teams/{teamId}` | `client.teams.remove` | [Request](API_REFERENCE.md#teams-remove) | [Unwrapped response](API_REFERENCE.md#moving-and-deleting-teams) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/teams/{teamId}/move` | `client.teams.move` | [Request](API_REFERENCE.md#teams-move) | [Unwrapped response](API_REFERENCE.md#moving-and-deleting-teams) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/teams/{teamId}/members` | `client.teams.addMembers` | [Request](API_REFERENCE.md#teams-add-members) | [Unwrapped response](API_REFERENCE.md#team-membership) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/teams/{teamId}/members/{userId}` | `client.teams.removeMember` | [Request](API_REFERENCE.md#teams-remove-member) | [Unwrapped response](API_REFERENCE.md#team-records) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/members/{userId}/credentials` | `client.teams.getMemberCredentials` | [Request](API_REFERENCE.md#teams-get-member-credentials) | [Unwrapped response](API_REFERENCE.md#member-permissions) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/accounts/{accountId}/members/{userId}/credentials` | `client.teams.updateMemberCredentials` | [Request](API_REFERENCE.md#teams-update-member-credentials) | [Unwrapped response](API_REFERENCE.md#member-permissions) | Bearer / API key (owner only, no OAuth) |
| PUT | `/v1/documents/{documentId}/team` | `client.documents.setTeam` | [Request](API_REFERENCE.md#documents-set-team) | [Unwrapped response](API_REFERENCE.md#document-response) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/envelopes/{envelopeId}/team` | `client.envelopes.setTeam` | [Request](API_REFERENCE.md#envelopes-set-team) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/templates/{templateId}/team` | `client.templates.setTeam` | [Request](API_REFERENCE.md#templates-set-team) | [Unwrapped response](API_REFERENCE.md#template-response) | Bearer / API key |

### Templates

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/templates` | `client.templates.list` | [Request](API_REFERENCE.md#templates-list) | [Unwrapped response](API_REFERENCE.md#templates-list) | Bearer / API key |

### Users

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/users/self/notification-preferences` | `client.users.getNotificationPreferences` | [Request](API_REFERENCE.md#users-get-notification-preferences) | [Unwrapped response](API_REFERENCE.md#users-get-notification-preferences) | Bearer / API key |
| PUT | `/v1/users/self/notification-preferences` | `client.users.updateNotificationPreferences` | [Request](API_REFERENCE.md#users-update-notification-preferences) | [Unwrapped response](API_REFERENCE.md#users-update-notification-preferences) | Bearer / API key |
| GET | `/v1/users/self/stats` | `client.users.getStats` | [Request](API_REFERENCE.md#users-get-stats) | [Unwrapped response](API_REFERENCE.md#users-get-stats) | Bearer / API key |
| GET | `/v1/users/self` | `client.users.getCurrent` | [Request](API_REFERENCE.md#users-get-current) | [Unwrapped response](API_REFERENCE.md#users-get-current) | Bearer / API key |

### Webhooks

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/webhooks/endpoints` | `client.webhooks.listEndpoints` | [Request](API_REFERENCE.md#webhooks-list-endpoints) | [Unwrapped response](API_REFERENCE.md#webhooks-list-endpoints) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/webhooks/endpoints` | `client.webhooks.createEndpoint` | [Request](API_REFERENCE.md#webhooks-create-endpoint) | [Unwrapped response](API_REFERENCE.md#webhooks-create-endpoint) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}` | `client.webhooks.getEndpoint` | [Request](API_REFERENCE.md#webhooks-get-endpoint) | [Unwrapped response](API_REFERENCE.md#webhooks-get-endpoint) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}` | `client.webhooks.updateEndpoint` | [Request](API_REFERENCE.md#webhooks-update-endpoint) | [Unwrapped response](API_REFERENCE.md#webhooks-update-endpoint) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}` | `client.webhooks.deleteEndpoint` | [Request](API_REFERENCE.md#webhooks-delete-endpoint) | [Unwrapped response](API_REFERENCE.md#webhooks-delete-endpoint) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}/secret` | `client.webhooks.getEndpointSecret` | [Request](API_REFERENCE.md#webhooks-get-endpoint-secret) | [Unwrapped response](API_REFERENCE.md#webhooks-get-endpoint-secret) | Bearer / API key (not OAuth) |
| POST | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}/secret/rotate` | `client.webhooks.rotateEndpointSecret` | [Request](API_REFERENCE.md#webhooks-rotate-endpoint-secret) | [Unwrapped response](API_REFERENCE.md#webhooks-rotate-endpoint-secret) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/webhooks/subscriptions` | `client.webhooks.getSubscription` | [Request](API_REFERENCE.md#webhooks-get-subscription) | [Unwrapped response](API_REFERENCE.md#webhooks-get-subscription) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/webhooks/subscriptions` | `client.webhooks.updateSubscription` | [Request](API_REFERENCE.md#webhooks-update-subscription) | [Unwrapped response](API_REFERENCE.md#webhooks-update-subscription) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/webhooks/inactivate` | `client.webhooks.inactivate` | [Request](API_REFERENCE.md#webhooks-inactivate) | [Unwrapped response](API_REFERENCE.md#webhooks-inactivate) | Bearer / API key |
| GET | `/v1/webhooks/event-types` | `client.webhooks.listEventTypes` | [Request](API_REFERENCE.md#webhooks-list-event-types) | [Unwrapped response](API_REFERENCE.md#webhooks-list-event-types) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/webhooks` | `client.webhooks.listDispatches` | [Request](API_REFERENCE.md#webhooks-list-dispatches) | [Unwrapped response](API_REFERENCE.md#webhooks-list-dispatches) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/webhooks/{historyId}/retry` | `client.webhooks.retryDispatch` | [Request](API_REFERENCE.md#webhooks-retry-dispatch) | [Unwrapped response](API_REFERENCE.md#webhooks-retry-dispatch) | Bearer / API key |
| DELETE | `/v1/accounts/{accountId}/webhooks/endpoints` | `client.webhooks.deleteEndpointByUrl` | [Request](API_REFERENCE.md#webhooks-delete-endpoint-by-url) | [Unwrapped response](API_REFERENCE.md#webhooks-delete-endpoint-by-url) | Bearer / API key |

## Live compatibility routes outside the published OpenAPI document

### Template retrieval

One SDK method reaches a template endpoint the OpenAPI document does not list:

- `client.templates.get(accountId, templateId)` → `GET /v1/accounts/{accountId}/templates/{templateId}`, authenticated with a bearer token or API key.
  It returns the same [`Template`](API_REFERENCE.md#template-response) shape as the list operation plus `default_document_tags` and the full page, field, and role layout.
  See [`templates.get`](API_REFERENCE.md#templates-get) for its request and response.

The detail endpoint carries no published compatibility guarantee.
[`templates.list`](API_REFERENCE.md#templates-list) omits `default_document_tags`.

### Authentication compatibility

The live API also serves authentication routes that are absent from the current
OpenAPI document. The SDK retains the corresponding methods so existing login,
two-factor and credential-management flows continue to work:

- [`auth.verifyMfa`](API_REFERENCE.md#auth-verify-mfa) and
  [`auth.socialLogin`](API_REFERENCE.md#auth-social-login) complete public login flows.
- [`auth.linkSocialLogin`](API_REFERENCE.md#auth-link-social-login) links a provider identity.
- [`auth.getApiKey`](API_REFERENCE.md#auth-get-api-key) and
  [`auth.deleteApiKey`](API_REFERENCE.md#auth-delete-api-key) inspect and revoke the current key.
- [`auth.listMfaMethods`](API_REFERENCE.md#auth-list-mfa-methods),
  [`auth.startTotp`](API_REFERENCE.md#auth-start-totp),
  [`auth.confirmTotp`](API_REFERENCE.md#auth-confirm-totp),
  [`auth.regenerateRecoveryCodes`](API_REFERENCE.md#auth-regenerate-recovery-codes) and
  [`auth.deleteMfaMethod`](API_REFERENCE.md#auth-delete-mfa-method) manage two-factor authentication.

The SDK does not expose an API-key creation route.

## Common list parameters

List operations accept `search`, `page`, `per-page` (max 50) and `sort` as each one
declares, and report `X-Pagination-*` headers. The SDK sends them only when supplied.

The SDK omits deprecated upload tags. Template and signer-document lists accept
their filters directly. `client.accounts.listHiddenDocuments` accepts up to 100
records a page.

## Signer access codes

Operations authenticated by `signer-access-code` are sent with that code as the
only credential — never with the client's API key or bearer token — and the SDK
rejects a missing or blank code before sending. The two signer-document reads
that also accept workspace credentials have separate `…AsWorkspace` methods.
Document detail, document downloads, page images, thumbnails and field validation
also accept [signer access](API_REFERENCE.md#signer-document-access). The legacy
signer download without a code returns a redirect that the SDK does not follow.

## Related SDK helpers

These helpers add no HTTP operation of their own:

- `client.oauth.createAuthorizationUrl` mints the PKCE pair and `state` and builds the consent URL on the authorization host; `client.oauth.readAuthorizationCallback` validates the redirect it comes back on. Neither issues a request to this API.
- `client.oauth.getAuthorizationServerMetadata` reads `GET {issuer}/.well-known/oauth-authorization-server` on the authorization host, which is a different host from this API and outside its OpenAPI document.
- `client.documents.iterate` and `client.signers.iterate` page through their corresponding list operations.
- `client.auth.listApiKeys` adapts the single-key response to an array; `client.auth.revokeApiKeys` aliases `deleteApiKey`.
- `client.assignments.sign` and `client.assignments.decline` are alternate facades for the corresponding signing operations.
- Assignment signer-id aliases and template estimate array input are normalized locally before the request is sent.

## Embedded Signing (6 operations)

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/embed-origins` | `client.embedded.listOrigins` | [Request](API_REFERENCE.md#embedded-list-origins) | [Unwrapped response](API_REFERENCE.md#embed-origin-response) | Bearer / API key; no OAuth apps |
| POST | `/v1/accounts/{accountId}/embed-origins` | `client.embedded.createOrigin` | [Request](API_REFERENCE.md#embedded-create-origin) | [Unwrapped response](API_REFERENCE.md#embed-origin-response) | Bearer / API key; no OAuth apps |
| PUT | `/v1/accounts/{accountId}/embed-origins/{originId}` | `client.embedded.updateOrigin` | [Request](API_REFERENCE.md#embedded-update-origin) | [Unwrapped response](API_REFERENCE.md#embed-origin-response) | Bearer / API key; no OAuth apps |
| DELETE | `/v1/accounts/{accountId}/embed-origins/{originId}` | `client.embedded.deleteOrigin` | [Request](API_REFERENCE.md#embedded-delete-origin) | [Void response](API_REFERENCE.md#embed-origin-response) | Bearer / API key; no OAuth apps |
| POST | `/v1/documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/embed-sessions` | `client.embedded.createSession` | [Request](API_REFERENCE.md#embedded-create-session) | [Unwrapped response](API_REFERENCE.md#embed-session-response) | Bearer / API key |
| POST | `/v1/embed/sessions/{token}/exchange` | `client.embedded.exchangeSession` | [Request](API_REFERENCE.md#embed-session-exchange-request) | [Unwrapped response](API_REFERENCE.md#embed-session-exchange-response) | Public; session token in path |

Origin management requires the embedded-signing plan feature and permits ten
exact origins. Session URLs expire in five minutes and are single-use. Exchange
is intended for Assinafy's embed page and spends its token even on a `409`.
The SDK strips workspace credentials on exchange and never retries these
mutations. Session URLs and signer access codes are excluded from AI tools.

## Envelopes

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/envelopes` | `client.envelopes.list` | [Request](API_REFERENCE.md#envelope-list-request) | [Paginated response](API_REFERENCE.md#envelope-list-response) | Bearer / API key; documents:read |
| POST | `/v1/accounts/{accountId}/envelopes` | `client.envelopes.create` | [Request](API_REFERENCE.md#envelope-create-request) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key; documents:write |
| POST | `/v1/accounts/{accountId}/envelopes/estimate-cost` | `client.envelopes.estimateCost` | [Request](API_REFERENCE.md#envelope-create-request) | [Unwrapped response](API_REFERENCE.md#envelope-cost-response) | Bearer / API key; documents:write |
| GET | `/v1/accounts/{accountId}/envelopes/{envelopeId}` | `client.envelopes.get` | [Request](API_REFERENCE.md#envelopes-get) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key; documents:read |
| DELETE | `/v1/accounts/{accountId}/envelopes/{envelopeId}` | `client.envelopes.remove` | [Request](API_REFERENCE.md#envelopes-remove) | [Void response](API_REFERENCE.md#envelope-cancellation-response) | Bearer / API key; documents:write |
| PATCH | `/v1/accounts/{accountId}/envelopes/{envelopeId}` | `client.envelopes.update` | [Request](API_REFERENCE.md#envelope-update-request) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key; documents:write |
| GET | `/v1/accounts/{accountId}/envelopes/{envelopeId}/activities` | `client.envelopes.activities` | [Request](API_REFERENCE.md#envelopes-activities) | [Paginated response](API_REFERENCE.md#envelope-activity-response) | Bearer / API key; documents:read |
| GET | `/v1/accounts/{accountId}/envelopes/{envelopeId}/download/{artifactName}` | `client.envelopes.download` | [Request](API_REFERENCE.md#envelopes-download) | [Raw ZIP response](API_REFERENCE.md#envelope-download-response) | Bearer / API key; documents:read |
| PUT | `/v1/accounts/{accountId}/envelopes/{envelopeId}/cancel` | `client.envelopes.cancel` | [Request](API_REFERENCE.md#envelopes-cancel) | [Unwrapped response](API_REFERENCE.md#envelope-cancellation-response) | Bearer / API key; documents:write |
| PUT | `/v1/accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/resend` | `client.envelopes.resendToSigner` | [Request](API_REFERENCE.md#envelopes-resend-to-signer) | [Unwrapped response](API_REFERENCE.md#envelope-resend-response) | Bearer / API key; documents:write |
| POST | `/v1/accounts/{accountId}/envelopes/{envelopeId}/documents` | `client.envelopes.addDocument` | [Request](API_REFERENCE.md#envelope-add-document-request) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key; documents:write |
| DELETE | `/v1/accounts/{accountId}/envelopes/{envelopeId}/documents/{documentId}` | `client.envelopes.removeDocument` | [Request](API_REFERENCE.md#envelopes-remove-document) | [Unwrapped response](API_REFERENCE.md#envelope-response) | Bearer / API key; documents:write |

Create, estimate and add-document need the Envelopes plan feature. Creation
accepts an optional workspace-scoped `Idempotency-Key`; create and add-document
accept `max_total_credits`. Mutations never retry automatically. Sending,
resending, adding, removing and cancelling can notify participants; estimates
and metadata updates send nothing. Each envelope permits 20 signers, 20
documents, 2,000 fields and 100 copy receivers. See the linked request sections
for signing-method restrictions and the lifecycle through certification.


### Workspace settings and signer delivery

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/accounts/{accountId}/usage` | `client.accounts.getUsage` | [Request](API_REFERENCE.md#accounts-get-usage) | [Response](API_REFERENCE.md#accounts-get-usage) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/notification-policy` | `client.accounts.getNotificationPolicy` | [Request](API_REFERENCE.md#accounts-get-notification-policy) | [Response](API_REFERENCE.md#accounts-get-notification-policy) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/notification-policy` | `client.accounts.updateNotificationPolicy` | [Request](API_REFERENCE.md#accounts-update-notification-policy) | [Response](API_REFERENCE.md#accounts-update-notification-policy) | Bearer / API key |
| GET | `/v1/users/self/push-preferences` | `client.users.getPushPreferences` | [Request](API_REFERENCE.md#users-get-push-preferences) | [Response](API_REFERENCE.md#users-get-push-preferences) | Bearer / API key |
| PUT | `/v1/users/self/push-preferences` | `client.users.updatePushPreferences` | [Request](API_REFERENCE.md#users-update-push-preferences) | [Response](API_REFERENCE.md#users-update-push-preferences) | Bearer / API key |
| GET | `/v1/sign/theme` | `client.signature.getTheme` | [Request](API_REFERENCE.md#signature-get-theme) | [Response](API_REFERENCE.md#signature-get-theme) | Signer access code |
| GET | `/v1/sign/logo` | `client.signature.downloadLogo` | [Request](API_REFERENCE.md#signature-download-logo) | [Response](API_REFERENCE.md#signature-download-logo) | Signer access code |
| POST | `/v1/sign/certified-copy` | `client.signature.sendCertifiedCopy` | [Request](API_REFERENCE.md#signature-send-certified-copy) | [Response](API_REFERENCE.md#signature-send-certified-copy) | Signer access code |
| GET | `/v1/signers/downloads/{token}` | `client.signature.downloadCertifiedCopy` | [Request](API_REFERENCE.md#signature-download-certified-copy) | [Response](API_REFERENCE.md#signature-download-certified-copy) | Public |
| GET | `/v1/signers/downloads/{token}/pades` | `client.signature.downloadCertifiedCopy(token, "pades")` | [Request](API_REFERENCE.md#signature-download-certified-copy) | [PDF](API_REFERENCE.md#signature-download-certified-copy) | Public |
| POST | `/v1/signers/downloads/{token}/resend` | `client.signature.resendCertifiedCopy` | [Request](API_REFERENCE.md#signature-resend-certified-copy) | [Response](API_REFERENCE.md#signature-resend-certified-copy) | Public |
| POST | `/v1/accounts/{accountId}/webhooks/endpoints/{endpointId}/test` | `client.webhooks.testEndpoint` | [Request](API_REFERENCE.md#webhooks-test-endpoint) | [Response](API_REFERENCE.md#webhooks-test-endpoint) | Bearer / API key |

## Scheduled sends and participant tracking

These operations schedule assignments and envelopes, expose delivery and signer
capacity state, manage document watchers, and estimate envelope reminder costs.

| Method | Path | SDK method | Request | SDK response | Auth |
| --- | --- | --- | --- | --- | --- |
| GET | `/v1/documents/{documentId}/signer-capacities` | `client.assignments.getSignerCapacities` | [Request](API_REFERENCE.md#assignments-get-signer-capacities) | [Unwrapped response](API_REFERENCE.md#assignments-get-signer-capacities) | Bearer / API key |
| GET | `/v1/documents/{documentId}/notification-history` | `client.assignments.getNotificationHistory` | [Request](API_REFERENCE.md#assignments-get-notification-history) | [Unwrapped response](API_REFERENCE.md#assignments-get-notification-history) | Bearer / API key |
| POST | `/v1/documents/{documentId}/scheduled-sends` | `client.assignments.schedule` | [Request](API_REFERENCE.md#assignments-schedule) | [Unwrapped response](API_REFERENCE.md#assignments-schedule) | Bearer / API key |
| GET | `/v1/accounts/{accountId}/scheduled-sends` | `client.assignments.listScheduledSends` | [Request](API_REFERENCE.md#assignments-list-scheduled-sends) | [Unwrapped response](API_REFERENCE.md#assignments-list-scheduled-sends) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/scheduled-sends/{scheduledSendId}/cancel` | `client.assignments.cancelScheduledSend` | [Request](API_REFERENCE.md#assignments-cancel-scheduled-send) | [Unwrapped response](API_REFERENCE.md#assignments-cancel-scheduled-send) | Bearer / API key |
| PUT | `/v1/accounts/{accountId}/scheduled-sends/{scheduledSendId}/send` | `client.assignments.sendScheduledNow` | [Request](API_REFERENCE.md#assignments-send-scheduled-now) | [Unwrapped response](API_REFERENCE.md#assignments-send-scheduled-now) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/scheduled-sends` | `client.envelopes.schedule` | [Request](API_REFERENCE.md#envelopes-schedule) | [Unwrapped response](API_REFERENCE.md#envelopes-schedule) | Bearer / API key |
| POST | `/v1/accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/estimate-resend-cost` | `client.envelopes.estimateResendCost` | [Request](API_REFERENCE.md#envelopes-estimate-resend-cost) | [Unwrapped response](API_REFERENCE.md#envelopes-estimate-resend-cost) | Bearer / API key |
| GET | `/v1/documents/{documentId}/watchers` | `client.documents.listWatchers` | [Request](API_REFERENCE.md#documents-list-watchers) | [Unwrapped response](API_REFERENCE.md#documents-list-watchers) | Bearer / API key |
| PUT | `/v1/documents/{documentId}/watchers` | `client.documents.setWatchers` | [Request](API_REFERENCE.md#documents-set-watchers) | [Unwrapped response](API_REFERENCE.md#documents-set-watchers) | Bearer / API key |
