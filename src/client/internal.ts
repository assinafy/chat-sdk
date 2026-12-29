/**
 * Internal helpers shared between resource modules. Not part of the public
 * API — re-export from {@link ./index.js} only what we want to expose.
 */

import { ConfigurationError } from "./errors.js";
import { withQuery, type HttpClient } from "./http.js";
import type { AssignmentEntryInput, IdempotencyOptions } from "./types.js";

/**
 * Join an array of string values with `,` for query-parameter use, or pass a
 * string through unchanged. The Assinafy API accepts comma-separated values
 * for repeated filters such as `tags` and `status`.
 */
export function csv(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(",") : value;
}

/**
 * Convert an `ArrayBuffer` or `Uint8Array` to a `BlobPart` whose underlying
 * buffer is guaranteed to be an `ArrayBuffer` (not `SharedArrayBuffer`). The
 * `Blob` constructor's type signature rejects `SharedArrayBuffer`, so we
 * re-wrap defensively.
 */
export function toBlobPart(body: ArrayBuffer | Uint8Array): BlobPart {
  if (body instanceof ArrayBuffer) return body;
  const copy = new Uint8Array(body.byteLength);
  copy.set(body);
  return copy;
}

/** Build an upload Blob while honoring an explicit MIME-type override. */
export function toUploadBlob(
  body: Blob | ArrayBuffer | Uint8Array,
  contentType: string | undefined,
  defaultType: string,
): Blob {
  const type = contentType ?? (body instanceof Blob && body.type ? body.type : defaultType);
  if (body instanceof Blob) return body.type === type ? body : body.slice(0, body.size, type);
  return new Blob([toBlobPart(body)], { type });
}

/** Validate and encode pagination. Lists accept 50 records a page unless the operation declares another maximum. */
export function pageQuery(page?: number, perPage?: number, maxPerPage = 50): Record<string, number | undefined> {
  if (page !== undefined && (!Number.isInteger(page) || page < 1)) {
    throw new ConfigurationError("page must be a positive integer");
  }
  if (perPage !== undefined && (!Number.isInteger(perPage) || perPage < 1 || perPage > maxPerPage)) {
    throw new ConfigurationError(`perPage must be an integer between 1 and ${maxPerPage}`);
  }
  return { page, "per-page": perPage };
}

/**
 * Append the `signer-access-code` credential (plus any other query values) to
 * a signer-facing path. Rejects a missing or blank code: these operations
 * authenticate with the code alone, so they are never sent without it — and
 * never with workspace credentials in its place (see {@link signerTransport}).
 */
export function withAccessCode(
  path: string,
  accessCode: string,
  query: Record<string, unknown> = {},
): string {
  if (typeof accessCode !== "string" || accessCode.trim() === "") {
    throw new ConfigurationError("A non-empty signer access code is required");
  }
  return withQuery(path, { "signer-access-code": accessCode, ...query });
}

/**
 * Credential-free copy of the transport for operations authenticated by a
 * signer access code, so the workspace API key or bearer token is never sent
 * alongside (or instead of) the code.
 */
export function signerTransport(http: HttpClient): HttpClient {
  return anonymousTransport(http);
}

/** Select exactly one credential for routes accepting either workspace or signer access. */
export function workspaceOrSigner(http: HttpClient, path: string, options: { accessCode?: string }) {
  if (!("accessCode" in options)) return { http, path };
  return { http: signerTransport(http), path: withAccessCode(path, options.accessCode ?? "") };
}

/** Credential-free copy of the transport for public API operations. */
export function anonymousTransport(http: HttpClient): HttpClient {
  return http.fork({ auth: { kind: "none" } });
}

/** Request headers for a guarded creation; no key sends no header. */
export function idempotencyHeaders({ idempotencyKey }: IdempotencyOptions): { headers: Record<string, string> } {
  return { headers: idempotencyKey === undefined ? {} : { "Idempotency-Key": idempotencyKey } };
}

/** Keep only declared page placements for assignments and envelope documents. */
export function collectEntries(entries: AssignmentEntryInput[] | undefined, target: "assignment" | "envelope"): AssignmentEntryInput[] | undefined {
  return entries == null ? entries : entries.map(({ page_id, fields }) => ({
    page_id,
    fields: fields == null ? fields : fields.map(({ signer_id, field_id, display_settings, field_name, field_required, sign_as }) => {
      if (display_settings != null) {
        const { left, top, width, height, fontSize, fontFamily, backgroundColor } = display_settings;
        display_settings = { left, top, width, height, fontSize, fontFamily, backgroundColor };
      }
      return {
        signer_id, field_id, display_settings, field_name, field_required,
        sign_as: target === "assignment" ? sign_as : undefined,
      };
    }),
  }));
}
