import { describe, expect, it, vi } from "vitest";
import { ApiError, AssinafyClient, ConfigurationError } from "../../src/client/index.js";

function fixture(data: unknown = {}) {
  const calls: Array<{ request: string; headers: Headers; body: unknown }> = [];
  const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({
      request: `${init.method} ${url.pathname.replace("/v1", "")}${decodeURIComponent(url.search)}`,
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body ?? undefined,
    });
    return Response.json({ status: 200, message: "", data });
  });
  return { client: new AssinafyClient({ apiKey: "workspace-key", fetch }), calls };
}

const undeclared = { private: "not-sent" };

describe("document retention", () => {
  it("reads and sets the period, including null, and restores or keeps documents", async () => {
    const { client, calls } = fixture({ deletes_on: null, kept: true });
    await client.accounts.getDocumentRetention("a/b");
    await client.accounts.updateDocumentRetention("a", { period: "P12M", ...undeclared });
    await client.accounts.updateDocumentRetention("a", { period: null });
    await client.accounts.restoreHiddenDocument("a", "d/1");
    await client.documents.getRetention("d/1");
    expect(await client.documents.keep("d")).toEqual({ deletes_on: null, kept: true });
    expect(calls.map(({ request, body }) => [request, body])).toEqual([
      ["GET /accounts/a%2Fb/document-retention", undefined],
      ["PUT /accounts/a/document-retention", { period: "P12M" }],
      ["PUT /accounts/a/document-retention", { period: null }],
      ["PUT /accounts/a/document-retention/hidden/d%2F1/restore", undefined],
      ["GET /documents/d%2F1/retention", undefined],
      ["PUT /documents/d/retention/keep", undefined],
    ]);
  });

  it("lists up to 100 hidden documents a page, and only 50 elsewhere", async () => {
    const { client, calls } = fixture([]);
    await client.accounts.listHiddenDocuments("a", { page: 2, perPage: 100 });
    expect(calls[0]!.request).toBe("GET /accounts/a/document-retention/hidden?page=2&per-page=100");
    await expect(client.accounts.listHiddenDocuments("a", { perPage: 101 })).rejects.toThrow("between 1 and 100");
    await expect(client.documents.list("a", { perPage: 100 })).rejects.toThrow("between 1 and 50");
  });
});

describe("signer replacement, handoff and approval", () => {
  it("previews and replaces a signer with the declared body only", async () => {
    const preview = { documents: [{ id: "d1", name: "Agreement.pdf" }], channels: ["Email"], credits: 0 };
    const { client, calls } = fixture(preview);
    expect(await client.assignments.previewSignerReplacement("d/1", "s/1")).toEqual(preview);
    const input = { document_ids: ["d1"], signer_id: "s2", reason: "New contact", max_total_credits: 0 };
    await expect(client.assignments.replaceSigner("d/1", "s/1", { ...input, ...undeclared })).resolves.toBeUndefined();
    expect(calls.map(({ request, body }) => [request, body])).toEqual([
      ["GET /documents/d%2F1/signers/s%2F1/replacement", undefined],
      ["POST /documents/d%2F1/signers/s%2F1/replacement", input],
    ]);
  });

  it("uses only the access code for the participant's own operations", async () => {
    const { client, calls } = fixture({ role: "approver", handoff: null });
    expect(await client.signature.getWorkflow("code")).toEqual({ role: "approver", handoff: null });
    const handoff = { document_ids: ["d1"], full_name: "New Signer", reason: "Left", email: "new@example.test" };
    await expect(client.signature.handoff("code", { ...handoff, ...undeclared })).resolves.toBeUndefined();
    await expect(client.signature.approve("code")).resolves.toBeUndefined();
    await client.signature.approve("code", { scrolled_to_end: true });
    expect(calls.map(({ request, body }) => [request, body])).toEqual([
      ["GET /signers/workflow?signer-access-code=code", undefined],
      ["POST /signers/handoff?signer-access-code=code", handoff],
      ["POST /signers/approve?signer-access-code=code", undefined],
      ["POST /signers/approve?signer-access-code=code", { scrolled_to_end: true }],
    ]);
    for (const { headers } of calls) expect(headers.has("x-api-key")).toBe(false);
    await expect(client.signature.getWorkflow(" ")).rejects.toBeInstanceOf(ConfigurationError);
    await expect(client.signature.approve("code", { scrolled_to_end: "yes" as never })).rejects.toThrow("boolean");
    expect(calls).toHaveLength(4);
  });

  it("never repeats a replacement, handoff or approval", async () => {
    const fetch = vi.fn(async () => Response.json({ status: 503, message: "", data: null }, { status: 503 }));
    const client = new AssinafyClient({ apiKey: "key", fetch, retryBaseDelayMs: 0 });
    const transfer = { document_ids: ["d"], reason: "Left" };
    await expect(client.assignments.replaceSigner("d", "s", { ...transfer, signer_id: "s2" })).rejects.toBeInstanceOf(ApiError);
    await expect(client.signature.handoff("code", { ...transfer, full_name: "New" })).rejects.toBeInstanceOf(ApiError);
    await expect(client.signature.approve("code")).rejects.toBeInstanceOf(ApiError);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe("signing request settings", () => {
  const visibility = { hide_signers: true, hide_signer_count: false };
  const shared = { ...visibility, require_signature_image: true };

  it("sends approvers, handoff and visibility for assignments, schedules and estimates", async () => {
    const { client, calls } = fixture();
    const review = { approvers: [{ id: "p1", verification_method: "Whatsapp" as const }, { id: "p2" }], allow_handoff: true };
    const input = {
      signers: [{ id: "s1" }], ...shared, ...review,
      approvers: review.approvers.map((approver) => ({ ...approver, ...undeclared })),
    };
    await client.assignments.create("d", { method: "virtual", ...input });
    await client.assignments.schedule("d", { ...input, send_at: "2027-01-10T12:00:00Z" });
    await client.assignments.estimateCost("d", input);
    const signers = [{ id: "s1" }];
    expect(calls.map(({ body }) => body)).toEqual([
      { method: "virtual", signers, ...shared, ...review },
      { signers, ...shared, ...review, send_at: "2027-01-10T12:00:00Z" },
      { signers, ...visibility, ...review },
    ]);
  });

  it("sends the envelope and template settings each operation declares", async () => {
    const { client, calls } = fixture();
    const envelope = {
      name: "Bundle", signers: [{ id: "s1" }], documents: [{ id: "d1", method: "virtual" as const, signer_ids: ["s1"] }],
      ...shared, allow_handoff: true, max_total_credits: null,
    };
    await client.envelopes.create("a", { ...envelope, ...undeclared });
    await client.templates.instantiate("a", "t", {
      ...shared, signers: [{ role_id: "r1", id: "s1" }], max_total_credits: null,
      editor_fields: [{ field_id: "check", value: true }, { field_id: "amount", value: 12 }],
    });
    await client.templates.estimateCost("a", "t", { ...visibility, signers: [{ role_id: "r1", step: 2, embedded: true }] });
    expect(calls[0]!.body).toMatchObject({ ...shared, allow_handoff: true, max_total_credits: null });
    expect(calls[0]!.body).not.toHaveProperty("private");
    expect(calls[1]!.body).toMatchObject({
      ...shared, max_total_credits: null,
      editor_fields: [{ field_id: "check", value: true }, { field_id: "amount", value: 12 }],
    });
    expect(calls[2]!.body).toEqual({ ...visibility, signers: [{ role_id: "r1", step: 2, embedded: true }] });
  });
});

describe("guarded creation", () => {
  it("sends one Idempotency-Key header on every operation that declares it", async () => {
    const { client, calls } = fixture();
    const options = { idempotencyKey: "request-1" };
    await client.accounts.create({ name: "Workspace", primary_color: "aabbcc", secondary_color: null }, options);
    await client.documents.upload("a", { filename: "a.pdf", body: new Uint8Array([1]) }, options);
    await client.fields.create("a", { type: "text", name: "Role" }, options);
    await client.signers.create("a", { full_name: "Signer" }, options);
    await client.tags.create("a", { name: "Tag" }, options);
    await client.teams.create("a", { name: "Legal", visibility: "team" }, options);
    await client.assignments.create("d", { method: "virtual", signers: [{ id: "s" }] }, options);
    await client.envelopes.create("a", { name: "E", signers: [{ id: "s" }], documents: [{ id: "d", method: "virtual", signer_ids: ["s"] }] }, options);
    await client.templates.instantiate("a", "t", { signers: [{ role_id: "r", id: "s" }] }, options);
    expect(calls.map(({ headers }) => headers.get("idempotency-key"))).toEqual(Array(9).fill("request-1"));
    expect(calls[0]!.body).toEqual({ name: "Workspace", primary_color: "aabbcc", secondary_color: null });
    expect(calls[1]!.headers.has("content-type")).toBe(false);
    expect(calls[2]!.headers.get("content-type")).toBe("application/json");

    await client.signers.create("a", { full_name: "Signer" });
    expect(calls.at(-1)!.headers.has("idempotency-key")).toBe(false);
  });
});

describe("account settings", () => {
  it("returns the stored logo and sends every notification setting", async () => {
    const logo = { mime_type: "image/png", version: 2, updated_at: "2026-12-20T12:00:00Z" };
    const { client, calls } = fixture(logo);
    expect(await client.accounts.uploadLogo("a", { filename: "logo.png", body: new Uint8Array([1]) })).toEqual(logo);
    const settings = { SignerEmailFailed: false, PlanLimitNear: true, PlanLimitReached: false };
    await client.users.updateNotificationPreferences({ ...settings, ...undeclared });
    expect(calls[1]!.body).toEqual(settings);
  });
});

describe("list filters and tag names", () => {
  it("joins repeated values and sends the declared filters", async () => {
    const { client, calls } = fixture([]);
    await client.tags.list("a", { expand: ["in_use", "documents_count"] });
    await client.tags.listForDocument("a", "d", { expand: "templates_count" });
    await client.tags.addToDocument("a", "d", ["Finance"]);
    await client.templates.list("a", { expand: "default_document_tags" });
    await client.documents.search("a", { method: "virtual", tags: ["t1", "t2"], expand: "awaiting_certification" });
    await client.signature.searchDocuments("s", "code", { status: ["expired", "certificated"], sort: "name", page: 1, perPage: 5 });
    await client.webhooks.listDispatches("a", { sort: "-delivered" });
    expect(calls.map(({ request }) => request)).toEqual([
      "GET /accounts/a/tags?expand=in_use,documents_count",
      "GET /accounts/a/documents/d/tags?expand=templates_count",
      "POST /accounts/a/documents/d/tags",
      "GET /accounts/a/templates?expand=default_document_tags",
      "GET /accounts/a/documents/search?method=virtual&tags=t1,t2&expand=awaiting_certification",
      "GET /signers/s/documents/search?signer-access-code=code&status=expired,certificated&sort=name&page=1&per-page=5",
      "GET /accounts/a/webhooks?sort=-delivered",
    ]);
    expect(calls[2]!.body).toEqual({ tags: ["Finance"] });
  });

  it("clears signer contacts with null and can stop the links already sent", async () => {
    const { client, calls } = fixture();
    const input = { email: null, whatsapp_phone_number: "+5511999990000", cancel_previous_links: true };
    await client.signers.update("a", "s", { ...input, ...undeclared });
    expect(calls[0]!.body).toEqual(input);
  });
});
