/**
 * Tags resource — colored labels that can be attached to documents.
 *
 * @see https://api.assinafy.com.br/v1/docs
 */

import { withQuery, type HttpClient } from "./http.js";
import { csv, idempotencyHeaders, pageQuery } from "./internal.js";
import type { CreateTagInput, IdempotencyOptions, ListTagsQuery, Page, Tag, TagExpansion, UpdateTagInput } from "./types.js";

/** `DELETE /accounts/{accountId}/tags/{tagId}` response. */
export interface DeleteTagResult { deleted: boolean }
/** `DELETE /accounts/{accountId}/documents/{documentId}/tags/{tagId}` response. */
export interface DetachTagResult { detached: boolean }

const paths = {
  collection: (accountId: string) => `/accounts/${encodeURIComponent(accountId)}/tags`,
  item: (accountId: string, tagId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/tags/${encodeURIComponent(tagId)}`,
  documentTags: (accountId: string, documentId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/documents/${encodeURIComponent(documentId)}/tags`,
  documentTag: (accountId: string, documentId: string, tagId: string) =>
    `/accounts/${encodeURIComponent(accountId)}/documents/${encodeURIComponent(documentId)}/tags/${encodeURIComponent(tagId)}`,
};

/** Workspace tags and their attachment to documents (`client.tags`). Attach by tag name; detach by tag id. */
export class TagsResource {
  constructor(private readonly http: HttpClient) {}

  /**
   * `GET /accounts/{accountId}/tags` — query `search` (a string argument is
   * shorthand for it), `expand`, `sort`, `page`, `per-page`. Response: `Page<Tag>`
   * (`{ resource, id, name, color, created_at, updated_at }` plus the expanded counts).
   */
  async list(accountId: string, query: ListTagsQuery | string = {}): Promise<Page<Tag>> {
    const normalized = typeof query === "string" ? { search: query } : query;
    return this.http.getPage<Tag>(
      withQuery(paths.collection(accountId), {
        search: normalized.search,
        expand: csv(normalized.expand),
        sort: normalized.sort,
        ...pageQuery(normalized.page, normalized.perPage),
      }),
    );
  }

  /** `POST /accounts/{accountId}/tags` — request `{ name, color? }`; response: the new {@link Tag}. A key makes a manual retry return the original. */
  async create(accountId: string, input: CreateTagInput, options: IdempotencyOptions = {}): Promise<Tag> {
    const { name, color } = input;
    return this.http.post<Tag>(paths.collection(accountId), { name, color }, idempotencyHeaders(options));
  }

  /** `PUT /accounts/{accountId}/tags/{tagId}` — request `{ name?, color? }`; response: the {@link Tag}. */
  async update(accountId: string, tagId: string, input: UpdateTagInput): Promise<Tag> {
    const { name, color } = input;
    return this.http.put<Tag>(paths.item(accountId, tagId), { name, color });
  }

  /**
   * Delete a tag. Pass `force: true` to detach the tag from any documents
   * before deleting it; otherwise the API will refuse if it is still in use.
   */
  remove(
    accountId: string,
    tagId: string,
    options: { force?: boolean } = {},
  ): Promise<DeleteTagResult> {
    return this.http.delete<DeleteTagResult>(
      withQuery(paths.item(accountId, tagId), { force: options.force }),
    );
  }

  /** `GET /accounts/{accountId}/documents/{documentId}/tags` — the document's {@link Tag}s, with optional `expand` counts. */
  async listForDocument(
    accountId: string, documentId: string, query: { expand?: TagExpansion | TagExpansion[] } = {},
  ): Promise<Tag[]> {
    return this.http.get<Tag[]>(withQuery(paths.documentTags(accountId, documentId), { expand: csv(query.expand) }));
  }

  /**
   * `PUT /accounts/{accountId}/documents/{documentId}/tags` — replace the
   * document's tags. Request `{ tags: tagNames }`; response: the resulting {@link Tag}s.
   * Send names, not ids: a name the workspace does not have becomes a new tag.
   */
  setForDocument(accountId: string, documentId: string, tagNames: string[]): Promise<Tag[]> {
    return this.http.put<Tag[]>(paths.documentTags(accountId, documentId), { tags: tagNames });
  }

  /**
   * `POST /accounts/{accountId}/documents/{documentId}/tags` — attach tags
   * without removing existing ones. Request `{ tags: tagNames }`; response: the
   * document's {@link Tag}s. Names work as in {@link setForDocument}.
   */
  addToDocument(accountId: string, documentId: string, tagNames: string[]): Promise<Tag[]> {
    return this.http.post<Tag[]>(paths.documentTags(accountId, documentId), { tags: tagNames });
  }

  /** `DELETE /accounts/{accountId}/documents/{documentId}/tags/{tagId}` — response `{ detached }`. */
  removeFromDocument(
    accountId: string,
    documentId: string,
    tagId: string,
  ): Promise<DetachTagResult> {
    return this.http.delete<DetachTagResult>(paths.documentTag(accountId, documentId, tagId));
  }
}
