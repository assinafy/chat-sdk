/**
 * @assinafy/chat-sdk — top-level public API.
 *
 * The default entrypoint re-exports everything an application needs to wire
 * up a bot:
 *
 * ```ts
 * import {
 *   Chat,
 *   InMemoryAdapter,
 *   InMemoryState,
 *   AssinafyClient,
 *   card,
 *   text,
 *   linkButton,
 * } from "@assinafy/chat-sdk";
 * ```
 *
 * Individual subpaths are also available:
 *  - `@assinafy/chat-sdk/client` — just the API client.
 *  - `@assinafy/chat-sdk/cards` — just the card primitives + renderers.
 *  - `@assinafy/chat-sdk/adapters` — adapter base classes + memory adapter.
 *  - `@assinafy/chat-sdk/state` — state interface + in-memory implementation.
 *  - `@assinafy/chat-sdk/ai` — optional LLM tool-calling helpers.
 */

export * from "./chat.js";
export * from "./thread.js";
export {
  // Adapter primitives
  BaseAdapter,
  unsupported,
  buildIncomingMessage,
  buildIncomingAction,
  type Attachment,
  type ChatAdapter,
  type ChatHandle,
  type Identity,
  type IncomingAction,
  type IncomingMessage,
  type OutgoingMessage,
  type SentMessage,
  // Memory adapter
  MemoryAdapter,
  InMemoryAdapter,
  createMemoryAdapter,
  type MemoryAdapterConfig,
  type RecordedOutgoing,
  // Webhook helpers
  verifyWebhookSignature,
  isValidWebhookSignature,
  type VerifyWebhookSignatureOptions,
  verifyStandardWebhook,
  type VerifyStandardWebhookOptions,
} from "./adapters/index.js";
export {
  MemoryStateAdapter,
  InMemoryState,
  type ChatState,
  type ThreadSubscription,
} from "./state/index.js";
export * from "./cards/index.js";
export {
  AssinafyClient,
  type AssinafyClientOptions,
  ApiError,
  AssinafyError,
  ConfigurationError,
  NotImplementedError,
  OAuthError,
  WebhookSignatureError,
  HttpClient,
  withQuery,
  type AuthStrategy,
  type HttpClientOptions,
  type ResponseWithMeta,
  AccountsResource,
  AuthResource,
  ContractsResource,
  OAuthResource,
  type AuthorizationCallbackParams,
  type CreateAuthorizationUrlOptions,
  type ExpectedAuthorizationRequest,
  type OAuthClientAuth,
  SignersResource,
  DocumentsResource,
  EnvelopesResource,
  EmbeddedResource,
  FieldsResource,
  TagsResource,
  TeamsResource,
  type DeleteTagResult,
  type DetachTagResult,
  TemplatesResource,
  AssignmentsResource,
  SignatureResource,
  WebhooksResource,
  UsersResource,
  type ListTemplatesQuery,
  type SignatureType,
  type UploadAccountLogoInput,
} from "./client/index.js";
export type * from "./client/types.js";

export type * from "./client/envelope-types.js";
export type * from "./client/embedded-types.js";