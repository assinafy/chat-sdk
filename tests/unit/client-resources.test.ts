import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { AssinafyClient, ConfigurationError, type NotificationPreferences, type UpdateNotificationPreferences } from "../../src/client/index.js";

interface RecordedRequest {
  url: string;
  init: RequestInit;
  body: unknown;
  method: string;
}

function mkResponse(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ status: 200, message: "", data: body }), {
    status: 200,
    headers: { "content-type": "application/json", ...headers },
  });
}

function makeClient(responses: unknown[] = [], accessToken?: string): { client: AssinafyClient; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    requests.push({ url, init, body, method });
    const next = responses.length > 0 ? responses.shift() : {};
    return Array.isArray(next)
      ? mkResponse(next, {
          "x-pagination-current-page": "1",
          "x-pagination-page-count": "1",
          "x-pagination-per-page": String(next.length),
          "x-pagination-total-count": String(next.length),
        })
      : mkResponse(next);
  });
  const client = new AssinafyClient({
    apiKey: accessToken ? undefined : "test-key",
    accessToken,
    accountId: "acct",
    baseUrl: "https://sandbox.test/v1",
    fetch: fetchImpl as unknown as typeof fetch,
    maxRetries: 0,
  });
  return { client, requests };
}

it("forwards embedded signers and credit ceilings, and supports template idempotency", async () => {
  const { client, requests } = makeClient();
  await client.assignments.create("doc", {
    method: "virtual", max_total_credits: 0,
    signers: [{ id: "signer", verification_method: "Email", embedded: false }],
  });
  await client.templates.instantiate("account", "template", {
    signers: [{ role_id: "role", id: "signer", embedded: true }], max_total_credits: 1.5,
  }, { idempotencyKey: "one-document" });
  await client.templates.instantiate("account", "template", { signers: [{ role_id: "role", id: "signer" }] });
  expect(requests[0]!.body).toEqual({
    method: "virtual", max_total_credits: 0,
    signers: [{ id: "signer", verification_method: "Email", embedded: false }],
  });
  expect(requests[1]!.body).toEqual({ signers: [{ role_id: "role", id: "signer", embedded: true }], max_total_credits: 1.5 });
  expect(new Headers(requests[1]!.init.headers).get("Idempotency-Key")).toBe("one-document");
  expect(new Headers(requests[2]!.init.headers).has("Idempotency-Key")).toBe(false);
});

it("supports envelope filtering, expansions and signed page renders", async () => {
  const { client, requests } = makeClient([[], [], {}, {}, {}, {}]);
  await client.documents.list("account", { envelope_id: "env/1" });
  await client.documents.search("account", { envelope_id: "env/1" });
  await client.documents.get("doc/1", { expand: ["envelope_id", "envelope"] });
  await client.documents.thumbnail("doc/1", { artifact: "certificated" });
  await client.documents.downloadPage("doc/1", "page/1", { artifact: "certificated" });
  await client.contracts.related("account", "doc/1", { expand: "document" });
  expect(requests.map(({ url }) => Object.fromEntries(new URL(url).searchParams))).toEqual([
    { envelope_id: "env/1" }, { envelope_id: "env/1" }, { expand: "envelope_id,envelope" },
    { artifact: "certificated" }, { artifact: "certificated" }, { expand: "document" },
  ]);
  expect(new URL(requests[4]!.url).pathname).toBe("/v1/documents/doc%2F1/pages/page%2F1/download");
});

it("paginates document activities while retaining the array-returning method", async () => {
  const rows = [{ id: 1, event: "document_uploaded", created_at: "2026-11-11T00:00:00Z" }];
  const { client, requests } = makeClient([rows, rows]);
  expect(await client.documents.activities("doc", { page: 2, perPage: 10 })).toEqual(rows);
  expect(await client.documents.activitiesPage("doc", { sort: "id", page: 3, perPage: 10 })).toMatchObject({
    data: rows, pagination: { totalCount: 1 },
  });
  expect(Object.fromEntries(new URL(requests[0]!.url).searchParams)).toEqual({ page: "2", "per-page": "10" });
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({ sort: "id", page: "3", "per-page": "10" });
  await expect(client.documents.activities("doc", { page: 0 })).rejects.toBeInstanceOf(ConfigurationError);
  expect(requests).toHaveLength(2);
});

it.each(["apiKey", "bearer"])("confirms signer contacts and terms in one credential-free call with %s clients", async (kind) => {
  const { client, requests } = makeClient([{}], kind === "bearer" ? "workspace-token" : undefined);
  await client.signers.confirmDataForDocument("doc", "signer-code", {
    full_name: "Ignored Name", government_id: "ignored", email: "signer@example.com",
    whatsapp_phone_number: "+5511999999999", has_accepted_terms: false,
  });
  expect(requests).toHaveLength(1);
  expect(requests[0]!.body).toEqual({ email: "signer@example.com", whatsapp_phone_number: "+5511999999999", has_accepted_terms: false });
  const headers = new Headers(requests[0]!.init.headers);
  expect(headers.has("X-Api-Key")).toBe(false);
  expect(headers.has("Authorization")).toBe(false);
});

it("limits authentication and user settings to declared request fields", async () => {
  const { client, requests } = makeClient();
  const login = { email: "user@example.com", password: "password", ignored: true };
  const mfa = { mfa_token: "challenge", code: "123456", ignored: true };
  const social = { provider: "google", token: "identity", has_accepted_terms: true, ignored: true };
  const password = { ...login, new_password: "new-password", token: "reset-token" };
  const totp = { id: "method", code: "123456", password: "password", reauth_code: "234567", ignored: true };
  const proof = { password: "password", code: "123456", ignored: true };
  const preferences = { DocumentCompleted: false, ContractRenewed: true, ignored: true };
  await client.auth.login(login);
  await client.auth.verifyMfa(mfa);
  await client.auth.socialLogin(social);
  await client.auth.linkSocialLogin(social);
  await client.auth.changePassword(password);
  await client.auth.requestPasswordReset(login);
  await client.auth.resetPassword(password);
  await client.auth.confirmTotp(totp);
  await client.auth.regenerateRecoveryCodes(proof);
  await client.auth.deleteMfaMethod("method", proof);
  await client.users.updateNotificationPreferences(preferences);
  expect(requests.map(({ body }) => body)).toEqual([
    { email: login.email, password: login.password },
    { mfa_token: mfa.mfa_token, code: mfa.code },
    { provider: social.provider, token: social.token, has_accepted_terms: true },
    { provider: social.provider, token: social.token },
    { email: login.email, password: login.password, new_password: password.new_password },
    { email: login.email },
    { email: login.email, token: password.token, new_password: password.new_password },
    { id: totp.id, code: totp.code, password: totp.password, reauth_code: totp.reauth_code },
    { password: proof.password, code: proof.code },
    { password: proof.password, code: proof.code },
    { DocumentCompleted: false, ContractRenewed: true },
  ]);
  const query = { granularity: "daily" as const, month: "2026-10", ignored: true };
  await client.users.getStats(query);
  expect(Object.fromEntries(new URL(requests.at(-1)!.url).searchParams)).toEqual({ granularity: "daily", month: "2026-10" });
});

describe("AssinafyClient resource paths", () => {
  it("forwards every transport option to the HttpClient and keeps credentials out of it", async () => {
    const rateLimits: unknown[] = [];
    const fetchImpl = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ status: 200, message: "", data: [] }), {
        status: 200,
        headers: { "content-type": "application/json", "x-rate-limit-limit": "42" },
      }),
    );
    const client = new AssinafyClient({
      apiKey: "test-key",
      accountId: "acct",
      baseUrl: "https://sandbox.test/v1",
      fetch: fetchImpl as unknown as typeof fetch,
      userAgent: "custom-agent/1.0",
      maxRetries: 0,
      retryBaseDelayMs: 1,
      onRateLimit: (limit) => rateLimits.push(limit),
    });

    await client.documents.statuses();

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(new Headers(init.headers).get("user-agent")).toBe("custom-agent/1.0");
    expect(rateLimits).toEqual([{ limit: 42, remaining: 0, resetSeconds: 0 }]);
    expect(client.accountId).toBe("acct");
    // Credentials are consumed into the auth strategy, never left as loose
    // transport options.
    expect(client.http.auth).toEqual({ kind: "apiKey", apiKey: "test-key" });
  });

  it("allows unauthenticated clients for login and public flows", async () => {
    const requests: RecordedRequest[] = [];
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit = {}) => {
      requests.push({
        url,
        init,
        body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
        method: init.method ?? "GET",
      });
      return mkResponse({ access_token: "token" });
    });

    const client = new AssinafyClient({
      baseUrl: "https://sandbox.test/v1",
      fetch: fetchImpl as unknown as typeof fetch,
    });
    await client.auth.login({ email: "user@example.com", password: "pw" });

    expect(requests[0]!.url).toBe("https://sandbox.test/v1/login");
    expect(new Headers(requests[0]!.init.headers).has("X-Api-Key")).toBe(false);
    expect(new Headers(requests[0]!.init.headers).has("authorization")).toBe(false);
  });

  it.each([undefined, "workspace-token"])(
    "keeps workspace credentials off every public operation (%s)",
    async (accessToken) => {
      const { client, requests } = makeClient(Array.from({ length: 10 }, () => ({})), accessToken);

      await client.auth.login({ email: "user@example.test", password: "pw" });
      await client.auth.verifyMfa({ mfa_token: "challenge", code: "123456" });
      await client.auth.socialLogin({ provider: "google", token: "identity", has_accepted_terms: true });
      await client.auth.requestPasswordReset({ email: "user@example.test" });
      await client.auth.resetPassword({ email: "user@example.test", token: "reset", new_password: "new" });
      await client.documents.verify("signature-hash");
      await client.documents.publicGet("document");
      await client.documents.sendPublicToken("document", { channel: "email", recipient: "signer@example.test" });
      await client.signature.downloadDocument("signer", "document", "original");
      await client.auth.changePassword({ email: "user@example.test", password: "old", new_password: "new" });

      for (const request of requests.slice(0, -1)) {
        const headers = new Headers(request.init.headers);
        expect(headers.has("x-api-key")).toBe(false);
        expect(headers.has("authorization")).toBe(false);
      }
      const authenticated = new Headers(requests.at(-1)!.init.headers);
      expect(authenticated.get(accessToken ? "authorization" : "x-api-key"))
        .toBe(accessToken ? `Bearer ${accessToken}` : "test-key");
    },
  );

  it("uses the documented single API-key endpoints", async () => {
    const { client, requests } = makeClient([{ api_key: "masked" }, {}]);

    await client.auth.getApiKey();
    await client.auth.deleteApiKey();

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/users/api-keys",
      "DELETE /v1/users/api-keys",
    ]);
  });

  it("normalizes assignment aliases into the published request shape", async () => {
    const { client, requests } = makeClient([{}, {}, {}, {}, {}, {}, {}]);

    // Both convenience aliases must expand to `signers: [{ id }]` (the only shape
    // the API honors) and merge with any explicit `signers`.
    await client.assignments.create("doc 1", { method: "virtual", signerIds: ["s1"] });
    await client.assignments.create("doc 1", { method: "virtual", signer_ids: ["s2", "s3"] });
    await client.assignments.create("doc 1", {
      method: "virtual",
      signers: [{ id: "s1", step: 1 }],
      signer_ids: ["s1", "s2"],
    });
    await client.assignments.create("doc 1", {
      method: "virtual",
      signers: [{ id: "s1" }],
      expiration: "2030-08-03T21:00:00Z",
    });
    const entries = [{ page_id: "p1", fields: [{
      signer_id: "s1", field_id: "f1", display_settings: { left: 0, top: 0, width: 10, height: 10, fontSize: 10 },
    }] }];
    await client.assignments.create("doc 1", {
      method: "collect",
      signers: [{ id: "s1" }],
      entries,
    });
    await client.assignments.create("doc 1", {
      method: "virtual",
      signer_ids: ["s2", "s3"],
      signerIds: ["s1", "s2", "s1"],
    });
    await client.assignments.create("doc 1", {
      method: "virtual",
      signers: [{ id: "s1" }],
      copy_receiver_ids: ["copy-canonical"],
      copy_receivers: ["copy-legacy"],
      reminder: "weekly",
    });

    expect(requests[0]!.body).toEqual({ method: "virtual", signers: [{ id: "s1" }] });
    expect(requests[1]!.body).toEqual({ method: "virtual", signers: [{ id: "s2" }, { id: "s3" }] });
    // Explicit signers win; ids already present are not duplicated.
    expect(requests[2]!.body).toEqual({
      method: "virtual",
      signers: [{ id: "s1", step: 1 }, { id: "s2" }],
    });
    expect(requests[3]!.body).toEqual({
      method: "virtual",
      signers: [{ id: "s1" }],
      expires_at: "2030-08-03T21:00:00Z",
    });
    expect(requests[4]!.body).toEqual({
      method: "collect",
      signers: [{ id: "s1" }],
      entries,
    });
    expect(requests[5]!.body).toEqual({
      method: "virtual",
      signers: [{ id: "s2" }, { id: "s3" }, { id: "s1" }],
    });
    expect(requests[6]!.body).toEqual({
      method: "virtual",
      copy_receiver_ids: ["copy-canonical"],
      reminder: "weekly",
      signers: [{ id: "s1" }],
    });
  });

  it("rejects assignments that the API cannot execute", async () => {
    const { client, requests } = makeClient();

    await expect(
      client.assignments.create("doc", { method: "virtual" } as never),
    ).rejects.toThrow("at least one signer");
    await expect(
      client.assignments.create("doc", {
        method: "collect",
        signers: [{ id: "s1" }],
      } as never),
    ).rejects.toThrow("at least one field entry");
    await expect(client.assignments.create("doc", {
      method: "collect", entries: [{ page_id: "page", fields: [] }],
    })).rejects.toThrow("at least one field entry");
    // Both methods, and an omitted one, are priced per signer.
    await expect(client.assignments.estimateCost("doc", { method: "virtual" })).rejects.toThrow(
      "at least one signer",
    );
    await expect(client.assignments.estimateCost("doc", {})).rejects.toThrow("at least one signer");
    await expect(
      client.assignments.estimateCost("doc", { method: "collect", entries: [{ page_id: "page", fields: [] }] }),
    ).rejects.toThrow("at least one signer");
    expect(requests).toHaveLength(0);
  });

  it("sends only the priced signer settings in an assignment estimate", async () => {
    const { client, requests } = makeClient([{}, {}]);

    await client.assignments.estimateCost("doc", {
      method: "virtual",
      signers: [{ id: "s1", verification_method: "Whatsapp" }],
      signer_ids: ["s1", "s2"],
    });
    await client.assignments.estimateCost("doc", {
      method: "collect",
      signers: [{}],
    });

    expect(requests[0]!.body).toEqual({
      method: "virtual",
      signers: [{ id: "s1", verification_method: "Whatsapp" }, { id: "s2" }],
    });
    expect(requests[1]!.body).toEqual({ method: "collect", signers: [{}] });
  });

  it("rejects non-virtual digital-certificate assignments with a stable code", async () => {
    const { client, requests } = makeClient();
    const collect = {
      method: "collect" as const,
      signers: [{ verification_method: "DigitalCertificate" as const }],
      entries: [{ page_id: "p1", fields: [] }],
    };

    for (const call of [
      () => client.assignments.create("doc", {
        ...collect,
        signers: [{ id: "s1", verification_method: "DigitalCertificate" }],
      }),
      () => client.assignments.estimateCost("doc", collect),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL",
      });
    }
    expect(requests).toHaveLength(0);
  });

  it("estimates digital certificates using the API's default virtual method", async () => {
    const { client, requests } = makeClient([{ total_credits: 0.5 }]);
    await expect(client.assignments.estimateCost("doc", {
      signers: [{ verification_method: "DigitalCertificate" }],
    })).resolves.toEqual({ total_credits: 0.5 });
    expect(requests[0]!.body).toEqual({ signers: [{ verification_method: "DigitalCertificate" }] });
  });

  it.each([
    ["Email", "Email"], ["Whatsapp", "Whatsapp"],
    ["DigitalCertificate", "Email"], ["DigitalCertificate", "Whatsapp"],
    ["IdDocumentFaceMatchBasic", "Email"], ["IdDocumentFaceMatchBasic", "Whatsapp"],
  ] as const)(
    "forwards %s verification with %s notification through all send and estimate flows",
    async (verification_method, channel) => {
      const { client, requests } = makeClient();
      const options = { verification_method, notification_methods: [channel] };
      await client.assignments.create("d", { method: "virtual", signers: [{ id: "s", ...options }] });
      await client.assignments.estimateCost("d", { method: "virtual", signers: [options] });
      await client.templates.instantiate("acct", "t", { signers: [{ role_id: "r", id: "s", ...options }] });
      await client.templates.estimateCost("acct", "t", { signers: [{ role_id: "r", ...options }] });
      const signers = [{ id: "s", ...options }];
      const send_at = "2030-01-01T12:00:00Z";
      const envelope = { name: "Example", signers, documents: [{ id: "d", signer_ids: ["s"] }] };
      await client.assignments.schedule("d", { send_at, signers });
      await client.envelopes.estimateCost("acct", envelope);
      await client.envelopes.create("acct", envelope);
      await client.envelopes.schedule("acct", { ...envelope, send_at });
      expect(requests.map((request) => (request.body as { signers: unknown[] }).signers)).toEqual([
        signers, [options], [{ role_id: "r", id: "s", ...options }], [{ role_id: "r", ...options }],
        signers, signers, signers, signers,
      ]);
    },
  );

  it("omits undeclared assignment and template-estimate properties", async () => {
    const { client, requests } = makeClient([{}, {}]);
    await client.assignments.create("d", {
      method: "virtual", extra: "private", signers: [{ id: "s", extra: "private" }],
    } as never);
    await client.templates.estimateCost("acct", "t", {
      extra: "private", signers: [{ role_id: "r", id: "s", extra: "private" }],
    } as never);
    expect(requests.map((r) => r.body)).toEqual([
      { method: "virtual", signers: [{ id: "s" }] }, { signers: [{ role_id: "r" }] },
    ]);
  });

  it("allowlists collect placements for creation and estimates", async () => {
    const { client, requests } = makeClient([{}, {}]);
    const entries = [{
      page_id: "p", private: "not-sent",
      fields: [{
        signer_id: "s", field_id: "f", field_name: "Role", field_required: false, private: "not-sent",
        display_settings: { left: 1, top: 2, width: 3, height: 4, fontSize: 5, backgroundColor: "#ffffff", private: "not-sent" },
      }],
    }];
    await client.assignments.create("d", { method: "collect", signers: [{ id: "s" }], entries });
    await client.assignments.estimateCost("d", { method: "collect", signers: [{ id: "s" }], entries });
    const expected = {
      method: "collect", signers: [{ id: "s" }], entries: [{
        page_id: "p", fields: [{
          signer_id: "s", field_id: "f", field_name: "Role", field_required: false,
          display_settings: { left: 1, top: 2, width: 3, height: 4, fontSize: 5, backgroundColor: "#ffffff" },
        }],
      }],
    };
    expect(requests.map(({ body }) => body)).toEqual([expected, expected]);
  });

  it("forwards only declared account, signer, tag and webhook body fields", async () => {
    const { client, requests } = makeClient();
    const extra = { private: "not-sent" };
    const account = { name: "Workspace", notification_sender_type: "Account", ...extra };
    const signer = { full_name: "Signer", email: "signer@example.com", whatsapp_phone_number: "+5511999990000", government_id: "123", ...extra };
    const tag = { name: "Tag", color: null, ...extra };
    const endpoint = {
      url: "https://example.com/webhook", email: "ops@example.com", events: ["document_ready"],
      name: "Receiver", is_active: false, signing_enabled: true, ...extra,
    };
    await client.accounts.create(account);
    await client.accounts.update("acct", account);
    await client.signers.create("acct", signer);
    await client.signers.update("acct", "s", signer);
    await client.tags.create("acct", tag);
    await client.tags.update("acct", "t", tag);
    await client.webhooks.createEndpoint("acct", endpoint);
    await client.webhooks.updateEndpoint("acct", "ep", endpoint);
    await client.webhooks.updateSubscription("acct", endpoint);
    expect(requests.map((request) => request.body)).toEqual([
      { name: "Workspace", notification_sender_type: "Account" },
      { name: "Workspace", notification_sender_type: "Account" },
      { full_name: "Signer", email: "signer@example.com", whatsapp_phone_number: "+5511999990000", government_id: "123" },
      { full_name: "Signer", email: "signer@example.com", whatsapp_phone_number: "+5511999990000", government_id: "123" },
      { name: "Tag", color: null }, { name: "Tag", color: null },
      { url: endpoint.url, email: endpoint.email, events: endpoint.events, name: "Receiver", is_active: false, signing_enabled: true },
      { url: endpoint.url, email: endpoint.email, events: endpoint.events, name: "Receiver", is_active: false, signing_enabled: true },
      { url: endpoint.url, email: endpoint.email, events: endpoint.events, is_active: false },
    ]);
    await client.accounts.getStats("acct", { granularity: "daily", month: "2026-10", ...extra });
    expect(new URL(requests[9]!.url).searchParams.has("private")).toBe(false);
  });

  it("allowlists field and signing entries without changing free-form values or nulls", async () => {
    const { client, requests } = makeClient([[], {}]);
    const value = { private: "declared value data", nested: null };
    await client.fields.validateMultiple("acct", [
      { field_id: "f", value, private: "not-sent" },
      { field_id: "g", value: null, private: "not-sent" },
    ] as never);
    await client.assignments.sign("d", "a", "code", [
      { itemId: "i", fieldId: "f", pageId: "p", value: "signed", private: "not-sent" },
    ] as never);
    expect(requests.map((request) => request.body)).toEqual([
      [{ field_id: "f", value }, { field_id: "g", value: null }],
      [{ itemId: "i", fieldId: "f", pageId: "p", value: "signed" }],
    ]);
  });

  it("rejects field and template preparation errors through promises", async () => {
    const { client, requests } = makeClient();
    const calls = [
      () => client.fields.create("acct", null as never),
      () => client.fields.update("acct", "f", null as never),
      () => client.templates.instantiate("acct", "t", { signers: null } as never),
      () => client.templates.estimateCost("acct", "t", { signers: null } as never),
      () => client.accounts.create(null as never),
      () => client.signers.create("acct", null as never),
      () => client.tags.create("acct", null as never),
      () => client.webhooks.createEndpoint("acct", null as never),
    ];
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });

  it("covers assignment resend, resend-estimate, reset-expiration, and notifications", async () => {
    const { client, requests } = makeClient([{}, {}, {}, [], {}]);

    await client.assignments.resendToSigner("doc 1", "asn 1", "s1");
    await client.assignments.estimateResendCost("doc 1", "asn 1", "s1");
    await client.assignments.resetExpiration("doc 1", "asn 1", "2030-08-03T21:00:00Z");
    await client.assignments.whatsappNotifications("doc 1", "asn 1");
    await client.assignments.resetExpiration("doc 1", "asn 1", null);
    await expect(
      client.assignments.resetExpiration("doc 1", "asn 1", undefined as unknown as string),
    ).rejects.toThrow(ConfigurationError);

    expect(requests[0]!.method).toBe("PUT");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/documents/doc%201/assignments/asn%201/signers/s1/resend");
    expect(requests[1]!.method).toBe("POST");
    expect(new URL(requests[1]!.url).pathname).toBe(
      "/v1/documents/doc%201/assignments/asn%201/signers/s1/estimate-resend-cost",
    );
    expect(requests[2]!.method).toBe("PUT");
    expect(new URL(requests[2]!.url).pathname).toBe("/v1/documents/doc%201/assignments/asn%201/reset-expiration");
    expect(requests[2]!.body).toEqual({ expires_at: "2030-08-03T21:00:00Z" });
    expect(requests[3]!.method).toBe("GET");
    expect(new URL(requests[3]!.url).pathname).toBe(
      "/v1/documents/doc%201/assignments/asn%201/whatsapp-notifications",
    );
    // `null` clears the expiration; the key is always present.
    expect(requests[4]!.body).toEqual({ expires_at: null });
    expect(requests).toHaveLength(5);
  });

  it("serializes CSV document filters and sends only declared template list parameters", async () => {
    const { client, requests } = makeClient([[], []]);

    await client.documents.list("acct", {
      tags: ["tag1", "tag2"],
      status: ["metadata_ready", "pending_signature"],
      perPage: 10,
    });
    await client.templates.list("acct", { status: ["Ready", "Processing"], tags: ["tag1", "tag2"], sort: "-updated_at" });

    expect(new URL(requests[0]!.url).searchParams.get("tags")).toBe("tag1,tag2");
    expect(new URL(requests[0]!.url).searchParams.get("status")).toBe(
      "metadata_ready,pending_signature",
    );
    expect(new URL(requests[0]!.url).searchParams.get("per-page")).toBe("10");
    expect(new URL(requests[1]!.url).searchParams.get("tags")).toBe("tag1,tag2");
    expect(new URL(requests[1]!.url).searchParams.get("status")).toBe("Ready,Processing");
    expect(new URL(requests[1]!.url).searchParams.get("sort")).toBe("-updated_at");
  });

  it("preserves resend pricing and ISO WhatsApp notification timestamps", async () => {
    const estimate = { total: 0.45, breakdown: [], credit_balance: null, has_sufficient_credits: true };
    const notification = {
      sent_at: "2026-10-28T12:00:00Z", header: "Signature request", body: "Please sign",
      buttons: [{ text: "Open", url: "https://example.test/sign?code=test-code" }],
      phone_number: "+5511999990000", signer_id: "s1",
    };
    const { client } = makeClient([estimate, [notification]]);
    const cost = await client.assignments.estimateResendCost("d", "a", "s1");
    expect(cost).toEqual(estimate);
    expect(cost.has_sufficient_credits).toBe(true);
    expect(cost.credit_balance).toBeNull();
    const notifications = await client.assignments.whatsappNotifications("d", "a");
    expect(notifications[0]?.sent_at).toBe(notification.sent_at);
    expect(notifications[0]?.buttons[0]?.url).toBe(notification.buttons[0]!.url);
  });

  it("covers template get, instantiate, and estimate-cost paths", async () => {
    const { client, requests } = makeClient([{}, {}, {}]);

    await client.templates.get("acct", "tpl 1");
    await client.templates.instantiate("acct", "tpl 1", {
      signers: [{ role_id: "role1", id: "signer1" }],
    });
    await client.templates.estimateCost("acct", "tpl 1", [{ role_id: "role1" }]);

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/accounts/acct/templates/tpl%201",
      "POST /v1/accounts/acct/templates/tpl%201/documents",
      "POST /v1/accounts/acct/templates/tpl%201/documents/estimate-cost",
    ]);
    expect(requests[1]!.body).toEqual({ signers: [{ role_id: "role1", id: "signer1" }] });
    expect(requests[2]!.body).toEqual({ signers: [{ role_id: "role1" }] });
  });

  it("sends template signers and editor fields in the published shape", async () => {
    const { client, requests } = makeClient([{}]);

    await client.templates.instantiate("acct", "tpl", {
      signers: [
        { role_id: "r1", id: "s1", step: 1, email: "signer@example.com", full_name: "Legacy" } as never,
        { role_id: "r2", step: 2, email: "new@example.com", name: "New Signer", whatsapp_phone_number: "+5511999990000" },
      ],
      editor_fields: { f1: "value", f2: 42, f3: true },
      name: "Contract",
    });

    expect(requests[0]!.body).toEqual({
      signers: [
        { role_id: "r1", id: "s1", step: 1, email: "signer@example.com" },
        { role_id: "r2", step: 2, email: "new@example.com", name: "New Signer", whatsapp_phone_number: "+5511999990000" },
      ],
      editor_fields: [
        { field_id: "f1", value: "value" },
        { field_id: "f2", value: "42" },
        { field_id: "f3", value: true },
      ],
      name: "Contract",
    });
  });

  it("covers field CRUD and validation endpoint shapes", async () => {
    const { client, requests } = makeClient([{}, [], {}, {}, {}, {}, [], []]);

    await client.fields.create("acct", { type: "text", name: "Reference", is_active: true });
    await client.fields.list("acct", { include_standard: true, include_inactive: true });
    await client.fields.get("acct", "field 1");
    await client.fields.update("acct", "field 1", { name: "Reference ID", regex: null, type: "cpf" });
    await client.fields.validate("acct", "field 1", "abc");
    await client.fields.validateMultiple("acct", [{ field_id: "field 1", value: "abc" }]);
    await client.fields.listTypes();
    await client.fields.remove("acct", "field 1");

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "POST /v1/accounts/acct/fields",
      "GET /v1/accounts/acct/fields",
      "GET /v1/accounts/acct/fields/field%201",
      "PUT /v1/accounts/acct/fields/field%201",
      "POST /v1/accounts/acct/fields/field%201/validate",
      "POST /v1/accounts/acct/fields/validate-multiple",
      "GET /v1/field-types",
      "DELETE /v1/accounts/acct/fields/field%201",
    ]);
    expect(new URL(requests[1]!.url).searchParams.get("include_standard")).toBe("true");
    expect(new URL(requests[1]!.url).searchParams.has("per-page")).toBe(false);
    expect(requests[0]!.body).toEqual({ type: "text", name: "Reference", is_active: true });
    expect(requests[3]!.body).toEqual({ name: "Reference ID", regex: null, type: "cpf" });
    expect(new URL(requests[4]!.url).search).toBe("");
    expect(new Headers(requests[4]!.init.headers).get("x-api-key")).toBe("test-key");
    expect(requests[5]!.body).toEqual([{ field_id: "field 1", value: "abc" }]);
  });

  it.each([undefined, "workspace-token"])("uses only the signer code for document and field access (%s)", async (token) => {
    const { client, requests } = makeClient([], token);
    const options = { accessCode: "code&value" };
    await client.fields.validate("acct", "f", "x", options);
    await client.fields.validateMultiple("acct", [{ field_id: "f", value: "x" }], options);
    const doc = await client.documents.get("d", options);
    expectTypeOf(doc.assignment).toEqualTypeOf<import("../../src/client/types.js").SigningDocument["assignment"]>();
    await client.documents.download("d", "original", options);
    await client.documents.thumbnail("d", options);
    await client.documents.downloadPage("d", "p", options);
    await client.signature.downloadDocument("s", "d", "original", options.accessCode);
    expect(requests.map(({ url }) => new URL(url).pathname)).toEqual([
      "/v1/accounts/acct/fields/f/validate", "/v1/accounts/acct/fields/validate-multiple",
      "/v1/documents/d", "/v1/documents/d/download/original", "/v1/documents/d/thumbnail",
      "/v1/documents/d/pages/p/download", "/v1/signers/s/documents/d/download/original",
    ]);
    expect(requests[0]!.body).toEqual({ value: "x" });
    expect(requests[1]!.body).toEqual([{ field_id: "f", value: "x" }]);
    expect(new URL(requests[5]!.url).searchParams.has("artifact")).toBe(false);
    for (const { url, init } of requests) {
      expect(new URL(url).searchParams.get("signer-access-code")).toBe(options.accessCode);
      expect(new Headers(init.headers).has("x-api-key")).toBe(false);
      expect(new Headers(init.headers).has("authorization")).toBe(false);
    }
  });

  it("rejects empty signer options without falling back to workspace access", async () => {
    const { client, requests } = makeClient();
    const options = { accessCode: " " };
    for (const call of [
      () => client.fields.validate("acct", "f", "x", options),
      () => client.fields.validateMultiple("acct", [], { accessCode: undefined }),
      () => client.documents.get("d", options),
      () => client.documents.download("d", "original", options),
      () => client.documents.thumbnail("d", options),
      () => client.documents.downloadPage("d", "p", options),
      () => client.signature.downloadDocument("s", "d", "original", ""),
    ]) await expect(call()).rejects.toBeInstanceOf(ConfigurationError);
    expect(requests).toHaveLength(0);
  });

  it("covers webhook subscription, event type, dispatch, and retry paths", async () => {
    const { client, requests } = makeClient([null, {}, {}, [], [], {}]);

    await client.webhooks.getSubscription("acct");
    await client.webhooks.updateSubscription("acct", {
      events: ["document_ready"],
      is_active: true,
      url: "https://example.com/webhook",
      email: "ops@example.com",
    });
    await client.webhooks.inactivate("acct");
    await client.webhooks.listEventTypes();
    await client.webhooks.listDispatches("acct", { delivered: false, page: 2, perPage: 20 });
    await client.webhooks.retryDispatch("acct", "dispatch 1");

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/accounts/acct/webhooks/subscriptions",
      "PUT /v1/accounts/acct/webhooks/subscriptions",
      "PUT /v1/accounts/acct/webhooks/inactivate",
      "GET /v1/webhooks/event-types",
      "GET /v1/accounts/acct/webhooks",
      "POST /v1/accounts/acct/webhooks/dispatch%201/retry",
    ]);
    expect(requests[1]!.body).toMatchObject({ events: ["document_ready"], is_active: true });
    expect(new URL(requests[4]!.url).searchParams.get("delivered")).toBe("false");
  });

  it("covers webhook endpoint and signing-secret paths", async () => {
    const { client, requests } = makeClient([[], {}, {}, {}, [], {}, {}, []]);
    const input = {
      url: "https://example.com/webhook",
      email: "ops@example.com",
      events: ["document_ready"],
      signing_enabled: true,
    };

    await client.webhooks.listEndpoints("acct");
    await client.webhooks.createEndpoint("acct", input);
    await client.webhooks.getEndpoint("acct", "ep 1");
    await client.webhooks.updateEndpoint("acct", "ep 1", { is_active: false });
    await expect(client.webhooks.deleteEndpoint("acct", "ep 1")).resolves.toBeUndefined();
    await client.webhooks.getEndpointSecret("acct", "ep 1");
    await client.webhooks.rotateEndpointSecret("acct", "ep 1");
    await client.webhooks.listDispatches("acct", { endpoint_id: "ep 1" });

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/accounts/acct/webhooks/endpoints",
      "POST /v1/accounts/acct/webhooks/endpoints",
      "GET /v1/accounts/acct/webhooks/endpoints/ep%201",
      "PUT /v1/accounts/acct/webhooks/endpoints/ep%201",
      "DELETE /v1/accounts/acct/webhooks/endpoints/ep%201",
      "GET /v1/accounts/acct/webhooks/endpoints/ep%201/secret",
      "POST /v1/accounts/acct/webhooks/endpoints/ep%201/secret/rotate",
      "GET /v1/accounts/acct/webhooks",
    ]);
    expect(requests[1]!.body).toEqual(input);
    expect(requests[3]!.body).toEqual({ is_active: false });
    expect(new URL(requests[7]!.url).searchParams.get("endpoint_id")).toBe("ep 1");
  });

  it("filters webhook endpoints by exact URL and preserves generated secrets for OAuth receivers", async () => {
    const endpoint = { id: "ep", signing_enabled: true, secret: "whsec_test", is_held: false, held_since: null };
    const { client, requests } = makeClient([[], endpoint, endpoint, { secret: "whsec_rotated" }], "workspace-token");
    const url = "https://example.com/webhook?tenant=a+b&key=value";
    await client.webhooks.listEndpoints("account /", { url });
    const created = await client.webhooks.createEndpoint("acct", {
      url, email: "ops@example.com", events: ["document_ready"], signing_enabled: true,
    });
    const updated = await client.webhooks.updateEndpoint("acct", "ep", { signing_enabled: true });
    const rotated = await client.webhooks.rotateEndpointSecret("acct", "ep");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/accounts/account%20%2F/webhooks/endpoints");
    expect(new URL(requests[0]!.url).searchParams.get("url")).toBe(url);
    expect(created.secret).toBe(endpoint.secret);
    expect(updated.secret).toBe(endpoint.secret);
    expect(created.is_held).toBe(false);
    expect(created.held_since).toBeNull();
    expect(rotated.secret).toBe("whsec_rotated");
    for (const request of requests) {
      expect(new Headers(request.init.headers).get("authorization")).toBe("Bearer workspace-token");
    }
  });

  it("covers two-factor login and enrollment paths", async () => {
    const { client, requests } = makeClient([{ mfa_token: "t" }, {}, {}, {}, {}, {}, {}, { is_mfa_enabled: false }]);

    await expect(client.auth.login({ email: "user@example.com", password: "pw" })).resolves.toEqual({ mfa_token: "t" });
    await client.auth.verifyMfa({ mfa_token: "t", code: "123456" });
    await client.auth.listMfaMethods();
    await client.auth.startTotp();
    await client.auth.startTotp("My phone");
    await client.auth.confirmTotp({ id: "m1", code: "123456" });
    await client.auth.regenerateRecoveryCodes({ password: "pw" });
    await expect(client.auth.deleteMfaMethod("m 1", { code: "ABCD-EFGH-JKMN" }))
      .resolves.toEqual({ is_mfa_enabled: false });

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "POST /v1/login",
      "POST /v1/authentication/mfa/verify",
      "GET /v1/users/self/mfa",
      "POST /v1/users/self/mfa/totp",
      "POST /v1/users/self/mfa/totp",
      "PUT /v1/users/self/mfa/totp/confirm",
      "POST /v1/users/self/mfa/recovery-codes",
      "DELETE /v1/users/self/mfa/m%201",
    ]);
    expect(requests[1]!.body).toEqual({ mfa_token: "t", code: "123456" });
    expect(requests[3]!.body).toEqual({});
    expect(requests[4]!.body).toEqual({ label: "My phone" });
    expect(requests[6]!.body).toEqual({ password: "pw" });
    expect(requests[7]!.body).toEqual({ code: "ABCD-EFGH-JKMN" });
    expect(new Headers(requests[7]!.init.headers).get("content-type")).toBe("application/json");
  });

  it("covers signer-facing document and multi-sign endpoints", async () => {
    const { client, requests } = makeClient([{}, [], {}, {}, new Response("pdf")]);

    await client.signature.signContext("code", { hasAcceptedTerms: true });
    await client.signature.listDocuments("signer 1", "code", {
      tags: ["tag1", "tag2"],
      status: "pending_signature",
    });
    await client.signature.signMultiple("code", ["doc1", "doc2"]);
    await client.signature.declineMultiple("code", ["doc1"], "No");
    await client.signature.downloadDocument("signer 1", "doc 1", "original", "code");

    expect(requests[0]!.method).toBe("GET");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/sign");
    expect(new URL(requests[0]!.url).searchParams.get("has_accepted_terms")).toBe("true");
    expect(new URL(requests[1]!.url).pathname).toBe("/v1/signers/signer%201/documents");
    expect([...new URL(requests[1]!.url).searchParams]).toEqual([
      ["signer-access-code", "code"], ["status", "pending_signature"], ["tags", "tag1,tag2"],
    ]);
    expect(requests[2]!.body).toEqual({ document_ids: ["doc1", "doc2"] });
    expect(requests[3]!.body).toEqual({ document_ids: ["doc1"], decline_reason: "No" });
    expect(new URL(requests[4]!.url).pathname).toBe("/v1/signers/signer%201/documents/doc%201/download/original");
    expect(new URL(requests[4]!.url).searchParams.get("signer-access-code")).toBe("code");
  });

  it("rejects invalid pagination before transport", async () => {
    const { client, requests } = makeClient();

    await expect(client.signers.list("acct", { page: 0 })).rejects.toThrow("positive integer");
    await expect(client.documents.list("acct", { perPage: 51 })).rejects.toThrow("between 1 and 50");
    await expect(client.documents.search("acct", { page: 0 })).rejects.toThrow("positive integer");
    await expect(client.assignments.list({ page: 0 })).rejects.toThrow("positive integer");
    await expect(client.tags.list("acct", { page: 0 })).rejects.toThrow("positive integer");
    await expect(client.templates.list("acct", { page: 0 })).rejects.toThrow("positive integer");
    await expect(client.webhooks.listDispatches("acct", { page: 0 })).rejects.toThrow("positive integer");
    await expect(client.signature.listDocuments("signer", "code", { page: 0 })).rejects.toThrow("positive integer");
    expect(requests).toHaveLength(0);
  });

  it("covers signers resource CRUD paths and self confirm-data", async () => {
    const { client, requests } = makeClient([[], {}, {}, {}, {}, {}]);

    await client.signers.list("acct", { search: "alice", perPage: 5 });
    await client.signers.create("acct", { full_name: "Alice", email: "signer@example.test" });
    await client.signers.get("acct", "s 1");
    await client.signers.update("acct", "s 1", { full_name: "Alice B" });
    await client.signers.remove("acct", "s 1");
    await client.signers.confirmDataForDocument("doc 1", "code", {
      government_id: "123",
      whatsapp_phone_number: "+5511999999999",
      has_accepted_terms: true,
    });

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/accounts/acct/signers",
      "POST /v1/accounts/acct/signers",
      "GET /v1/accounts/acct/signers/s%201",
      "PUT /v1/accounts/acct/signers/s%201",
      "DELETE /v1/accounts/acct/signers/s%201",
      "PUT /v1/documents/doc%201/signers/confirm-data",
    ]);
    expect(new URL(requests[0]!.url).searchParams.get("per-page")).toBe("5");
    expect(new URL(requests[5]!.url).searchParams.get("signer-access-code")).toBe("code");
    expect(requests[5]!.body).toEqual({ whatsapp_phone_number: "+5511999999999", has_accepted_terms: true });
    expect(new Headers(requests[5]!.init.headers).has("X-Api-Key")).toBe(false);
  });

  it.each(["apiKey", "bearer"])("uses only the signer code for biometric sessions with %s clients", async (kind) => {
    const state = { can_start: true, status: null, url: null, expires_at: null, completed_at: null };
    const session = { id: "iv1", url: "https://example.test/capture#t=opaque", expires_at: null };
    const { client, requests } = makeClient([state, session], kind === "bearer" ? "workspace-token" : undefined);
    const signature = client.signature;

    await expect(signature.getIdentityVerification("code +/?")).resolves.toEqual(state);
    await expect(signature.startIdentityVerification("code +/?", {
      consent: true, extra: "not-sent",
    } as never)).resolves.toEqual(session);

    expect(requests.map((r) => r.method)).toEqual(["GET", "POST"]);
    for (const request of requests) {
      const url = new URL(request.url);
      expect(url.pathname).toBe("/v1/signers/identity-verification");
      expect(url.searchParams.get("signer-access-code")).toBe("code +/?");
      expect(new Headers(request.init.headers).has("authorization")).toBe(false);
      expect(new Headers(request.init.headers).has("x-api-key")).toBe(false);
    }
    expect(requests[0]!.body).toBeUndefined();
    expect(requests[1]!.body).toEqual({ consent: true });
  });

  it("requires explicit biometric consent before making a request", async () => {
    const { client, requests } = makeClient();
    for (const input of [undefined, null, {}, { consent: false }, { consent: "true" }]) {
      await expect(client.signature.startIdentityVerification("code", input as never))
        .rejects.toThrow(ConfigurationError);
    }
    expect(requests).toHaveLength(0);
  });

  it("never retries biometric session creation after a server error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 }));
    const client = new AssinafyClient({ fetch: fetchImpl as typeof fetch, maxRetries: 2 });
    await expect(client.signature.startIdentityVerification("code", { consent: true }))
      .rejects.toMatchObject({ status: 503 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("reads and decides identity reviews with workspace credentials and declared fields only", async () => {
    const review = { id: "iv1", status: "InReview", images: ["face"], evidence_available: true };
    const { client, requests } = makeClient([review, { ...review, status: "Approved" }, { ...review, status: "Declined" }]);
    await expect(client.assignments.getSignerIdentityReview("doc /", "assignment +", "signer ?"))
      .resolves.toEqual(review);
    await client.assignments.reviewSignerIdentity("doc /", "assignment +", "signer ?", {
      decision: "Approved", note: null, extra: "not-sent",
    } as never);
    await client.assignments.reviewSignerIdentity("doc /", "assignment +", "signer ?", { decision: "Rejected" });

    const path = "/v1/documents/doc%20%2F/assignments/assignment%20%2B/signers/signer%20%3F/identity-verification";
    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      `GET ${path}`, `POST ${path}/review`, `POST ${path}/review`,
    ]);
    expect(requests[1]!.body).toEqual({ decision: "Approved", note: null });
    expect(requests[2]!.body).toEqual({ decision: "Rejected" });
    for (const request of requests) {
      expect(new Headers(request.init.headers).get("x-api-key")).toBe("test-key");
      expect(new URL(request.url).search).toBe("");
    }
  });

  it("validates identity decisions and note length through promise rejection", async () => {
    const { client, requests } = makeClient();
    for (const input of [
      { decision: "Declined" }, { decision: "Approved", note: 1 },
      { decision: "Approved", note: "a".repeat(2001) },
    ]) {
      await expect(client.assignments.reviewSignerIdentity("d", "a", "s", input as never))
        .rejects.toThrow(ConfigurationError);
    }
    expect(requests).toHaveLength(0);
    await client.assignments.reviewSignerIdentity("d", "a", "s", { decision: "Approved", note: "😀".repeat(2000) });
    expect(requests).toHaveLength(1);
  });

  it("returns identity review images as an untouched binary Response", async () => {
    const response = new Response(new Uint8Array([0xff, 0, 0xfe]), {
      headers: { "content-type": "image/jpeg", "cache-control": "no-store" },
    });
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const client = new AssinafyClient({ apiKey: "test-key", fetch: fetchImpl as typeof fetch });
    await expect(client.assignments.downloadSignerIdentityReviewImage("d", "a", "s", "face"))
      .resolves.toBe(response);
    expect(fetchImpl.mock.calls[0]![0]).toBe(
      "https://api.assinafy.com.br/v1/documents/d/assignments/a/signers/s/identity-verification/images/face",
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([0xff, 0, 0xfe]));
  });

  it("deletes a webhook endpoint by its exact URL and rejects an empty URL", async () => {
    const { client, requests } = makeClient([[]]);
    const url = "https://example.test/hook?tenant=a+b&key=value#fragment";
    await expect(client.webhooks.deleteEndpointByUrl("account /", url)).resolves.toBeUndefined();
    expect(requests[0]!.method).toBe("DELETE");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/accounts/account%20%2F/webhooks/endpoints");
    expect(new URL(requests[0]!.url).searchParams.get("url")).toBe(url);
    expect(requests[0]!.body).toBeUndefined();
    for (const value of ["", "  ", undefined]) {
      await expect(client.webhooks.deleteEndpointByUrl("acct", value as never)).rejects.toThrow(ConfigurationError);
    }
    expect(requests).toHaveLength(1);
  });

  it("preserves nullable assignment-signer notification history", async () => {
    const { client } = makeClient([{
      id: "s1",
      full_name: "Alice",
      email: null,
      has_accepted_terms: false,
      completed: null,
      notification_history: null,
    }]);

    await expect(client.signers.get("acct", "s1")).resolves.toMatchObject({
      completed: null,
      notification_history: null,
    });
  });

  it("puts signer credentials in the query for reminder, terms, and verification operations", async () => {
    const { client, requests } = makeClient([{}, {}, {}]);

    await client.signature.stopReminders("the-code");
    await client.signature.acceptTerms("the-code");
    await client.signature.verify("the-code", "123456");

    expect(requests[0]!.method).toBe("PUT");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/signers/stop-reminders");
    expect(new URL(requests[0]!.url).searchParams.get("signer-access-code")).toBe("the-code");
    expect(requests[0]!.body).toBeUndefined();
    expect(new Headers(requests[0]!.init.headers).has("x-api-key")).toBe(false);

    expect(requests[1]!.method).toBe("PUT");
    expect(new URL(requests[1]!.url).pathname).toBe("/v1/signers/accept-terms");
    expect(new URL(requests[1]!.url).searchParams.get("signer-access-code")).toBe("the-code");
    expect(requests[1]!.body).toBeUndefined();

    expect(requests[2]!.method).toBe("POST");
    expect(new URL(requests[2]!.url).pathname).toBe("/v1/verify");
    expect(new URL(requests[2]!.url).searchParams.get("signer-access-code")).toBe("the-code");
    // The body carries ONLY the verification code — not the access code.
    expect(requests[2]!.body).toEqual({ "verification-code": "123456" });
  });

  it("sends the published send-token body and maps the legacy email form", async () => {
    const { client, requests } = makeClient([{}, {}]);

    await client.documents.sendPublicToken("doc 1", { channel: "email", recipient: "signer@example.com" });
    await client.documents.sendPublicToken("doc 1", { email: "signer@example.com" });

    expect(requests[0]!.method).toBe("PUT");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/public/documents/doc%201/send-token");
    expect(requests[0]!.body).toEqual({ channel: "email", recipient: "signer@example.com" });
    expect(requests[1]!.body).toEqual({ channel: "email", recipient: "signer@example.com" });
  });

  it("rejects send-token requests outside the published contract before transport", async () => {
    const { client, requests } = makeClient();

    await expect(client.documents.sendPublicToken("doc", undefined as never)).rejects.toThrow(ConfigurationError);
    await expect(
      client.documents.sendPublicToken("doc", { channel: "whatsapp", recipient: "+5511999999999" } as never),
    ).rejects.toThrow('only channel "email"');
    await expect(client.documents.sendPublicToken("doc", { channel: "email", recipient: " " })).rejects.toThrow(
      "recipient",
    );
    expect(requests).toHaveLength(0);
  });

  it("never retries a rejected notification request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 400, message: "invalid request", data: null }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    const client = new AssinafyClient({
      baseUrl: "https://sandbox.test/v1",
      fetch: fetchImpl as unknown as typeof fetch,
      maxRetries: 2,
    });

    await expect(
      client.documents.sendPublicToken("doc", { channel: "email", recipient: "signer@example.com" }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("sends signer operations with the access code only and rejects a blank code", async () => {
    const { client, requests } = makeClient([{}, [], []]);

    await client.signature.self("the-code");
    await client.signature.listDocumentsAsWorkspace("signer 1", { search: "nda", status: "certificated" });
    await client.signature.searchDocumentsAsWorkspace("signer 1", { search: "nda", envelope_id: "env 1" });

    const signerHeaders = new Headers(requests[0]!.init.headers);
    expect(signerHeaders.has("x-api-key")).toBe(false);
    expect(signerHeaders.has("authorization")).toBe(false);
    expect(new URL(requests[0]!.url).searchParams.get("signer-access-code")).toBe("the-code");
    for (const request of requests.slice(1)) {
      expect(new Headers(request.init.headers).get("x-api-key")).toBe("test-key");
      expect(new URL(request.url).searchParams.has("signer-access-code")).toBe(false);
    }
    expect(new URL(requests[1]!.url).pathname).toBe("/v1/signers/signer%201/documents");
    expect([...new URL(requests[1]!.url).searchParams.keys()]).toEqual(["status", "search"]);
    expect(new URL(requests[2]!.url).pathname).toBe("/v1/signers/signer%201/documents/search");
    expect(new URL(requests[2]!.url).searchParams.get("search")).toBe("nda");
    expect(new URL(requests[2]!.url).searchParams.get("envelope_id")).toBe("env 1");

    const png = new Uint8Array([1]);
    const blankCodeCalls: Array<(code: string) => Promise<unknown>> = [
      (code) => client.signature.self(code),
      (code) => client.signature.getIdentityVerification(code),
      (code) => client.signature.startIdentityVerification(code, { consent: true }),
      (code) => client.signature.stopReminders(code),
      (code) => client.signature.acceptTerms(code),
      (code) => client.signature.verify(code, "123456"),
      (code) => client.signature.upload(code, png),
      (code) => client.signature.download(code, "signature"),
      (code) => client.signature.signContext(code),
      (code) => client.signature.currentDocument("s", code),
      (code) => client.signature.listDocuments("s", code),
      (code) => client.signature.searchDocuments("s", code),
      (code) => client.signature.sign("d", "a", code, []),
      (code) => client.signature.decline("d", "a", code, "no"),
      (code) => client.signature.signMultiple(code, ["d"]),
      (code) => client.signature.declineMultiple(code, ["d"], "no"),
      (code) => client.signers.confirmDataForDocument("d", code, {}),
      (code) => client.assignments.sign("d", "a", code, []),
      (code) => client.assignments.decline("d", "a", code, "no"),
    ];
    for (const call of blankCodeCalls) {
      for (const code of ["", "   ", undefined as unknown as string]) {
        await expect(call(code)).rejects.toThrow(ConfigurationError);
      }
    }
    expect(requests).toHaveLength(3);
  });

  it("covers document search and rename", async () => {
    const { client, requests } = makeClient([[], {}]);

    await client.documents.search("acct", { search: "contract", status: "metadata_ready", sort: "-updated_at", perPage: 5 });
    await client.documents.rename("doc 1", "New Name.pdf");

    expect(requests[0]!.method).toBe("GET");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/accounts/acct/documents/search");
    expect(new URL(requests[0]!.url).searchParams.get("search")).toBe("contract");
    expect(new URL(requests[0]!.url).searchParams.get("status")).toBe("metadata_ready");
    expect(new URL(requests[0]!.url).searchParams.get("sort")).toBe("-updated_at");
    expect(new URL(requests[0]!.url).searchParams.get("per-page")).toBe("5");
    expect(requests[1]!.method).toBe("PATCH");
    expect(new URL(requests[1]!.url).pathname).toBe("/v1/documents/doc%201");
    expect(requests[1]!.body).toEqual({ name: "New Name.pdf" });
  });

  it("covers the accounts resource (CRUD, theme, logo, force delete)", async () => {
    const stats = [{
      period: "2026-08-01",
      documents_uploaded: 1,
      documents_sent: 1,
      signature_requests: 1,
      signature_requests_notification_email: 1,
      signature_requests_notification_whatsapp: 0,
      signature_requests_verification_email: 1,
      signature_requests_verification_whatsapp: 0,
      signature_requests_verification_digital_certificate: 0,
      signature_requests_viewed: 1,
      signature_requests_completed: 1,
      documents_certified: 1,
    }];
    const { client, requests } = makeClient([[], {}, {}, {}, {}, {}, stats, {}]);

    await client.accounts.list();
    await client.accounts.create({ name: "Acme", notification_sender_type: "Account" });
    await client.accounts.get("acct");
    await client.accounts.update("acct", { name: "Acme Inc." });
    await client.accounts.remove("acct", { force: true });
    await client.accounts.getTheme("acct");
    await expect(
      client.accounts.getStats("acct", { granularity: "daily", month: "2026-08" }),
    ).resolves.toEqual(stats);
    await client.accounts.deleteLogo("acct");

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      "GET /v1/accounts",
      "POST /v1/accounts",
      "GET /v1/accounts/acct",
      "PUT /v1/accounts/acct",
      "DELETE /v1/accounts/acct",
      "GET /v1/accounts/acct/theme",
      "GET /v1/accounts/acct/stats",
      "DELETE /v1/accounts/acct/logo",
    ]);
    expect(requests[1]!.body).toEqual({ name: "Acme", notification_sender_type: "Account" });
    expect(requests[4]!.body).toEqual({ force: true });
    expect(new URL(requests[6]!.url).searchParams.get("granularity")).toBe("daily");
    expect(new URL(requests[6]!.url).searchParams.get("month")).toBe("2026-08");
  });

  it("covers the authenticated-user profile, statistics, and preferences", async () => {
    const { client, requests } = makeClient([
      { user: { id: "u1", name: "User", email: "user@example.com" }, accounts: [] },
      [],
      { DocumentCompleted: true },
      { DocumentCompleted: false },
    ]);

    await expect(client.users.getCurrent()).resolves.toMatchObject({ id: "u1" });
    await client.users.getStats();
    await client.users.getNotificationPreferences();
    await client.users.updateNotificationPreferences({ DocumentCompleted: false });

    expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
      "GET /v1/users/self",
      "GET /v1/users/self/stats",
      "GET /v1/users/self/notification-preferences",
      "PUT /v1/users/self/notification-preferences",
    ]);
    expect(requests[3]!.body).toEqual({ DocumentCompleted: false });
  });

  it("preserves contract notification settings and accepts single-setting updates", async () => {
    const legacy: NotificationPreferences = {
      DocumentCompleted: true,
      SignerDeclined: true,
      DocumentCancelled: true,
      DocumentAboutToExpire: true,
      DocumentExpired: true,
      DocumentExpirationReset: true,
      DocumentProcessingFailed: true,
      TemplateProcessingFailed: true,
      SignerWhatsappFailed: true,
    };
    const preferences = {
      ...legacy,
      ContractRenewalNotice: true,
      ContractExpiring: true,
      ContractExpired: true,
      ContractRenewed: false,
    };
    const { client, requests } = makeClient([preferences, preferences]);

    await expect(client.users.getNotificationPreferences()).resolves.toEqual(preferences);
    await expect(client.users.updateNotificationPreferences({ ContractRenewed: false }))
      .resolves.toEqual(preferences);
    expect(requests[1]!.body).toEqual({ ContractRenewed: false });
    expectTypeOf({}).not.toMatchTypeOf<UpdateNotificationPreferences>();
    expectTypeOf<{ ContractRenewed: undefined }>().not.toMatchTypeOf<UpdateNotificationPreferences>();
  });

  it("covers assignments.list and auth.linkSocialLogin", async () => {
    const { client, requests } = makeClient([[], {}]);

    await client.assignments.list({ accountId: "account +/", sort: "-created_at", perPage: 10 });
    await client.auth.linkSocialLogin({ provider: "google", token: "tok" });

    expect(requests[0]!.method).toBe("GET");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/assignments");
    expect(new URL(requests[0]!.url).searchParams.get("per-page")).toBe("10");
    expect(new URL(requests[0]!.url).searchParams.get("accountId")).toBe("account +/");
    expect(new URL(requests[0]!.url).searchParams.get("sort")).toBe("-created_at");
    expect(requests[1]!.method).toBe("POST");
    expect(new URL(requests[1]!.url).pathname).toBe("/v1/auth/link-social-login");
    expect(requests[1]!.body).toEqual({ provider: "google", token: "tok" });
  });

  it("searches signer documents with the access code in the query", async () => {
    const { client, requests } = makeClient([[], {}]);

    await client.signature.searchDocuments("signer 1", "code", { search: "contract", envelope_id: "env 1" });
    await client.signature.downloadDocument("signer 1", "doc 1", "original");

    expect(requests[0]!.method).toBe("GET");
    expect(new URL(requests[0]!.url).pathname).toBe("/v1/signers/signer%201/documents/search");
    expect(new URL(requests[0]!.url).searchParams.get("signer-access-code")).toBe("code");
    expect(new URL(requests[0]!.url).searchParams.get("search")).toBe("contract");
    expect(new URL(requests[0]!.url).searchParams.get("envelope_id")).toBe("env 1");
    expect(new URL(requests[1]!.url).searchParams.has("signer-access-code")).toBe(false);
  });

  it("covers every authentication route and alias", async () => {
    const { client, requests } = makeClient([
      {}, {}, {}, { api_key: "masked" }, { api_key: "masked" }, {}, {}, {}, {}, {},
    ]);

    await client.auth.login({ email: "user@example.com", password: "old" });
    await client.auth.socialLogin({ provider: "google", token: "identity", has_accepted_terms: true });
    await client.auth.linkSocialLogin({ provider: "google", token: "identity" });
    await client.auth.getApiKey();
    await expect(client.auth.listApiKeys()).resolves.toHaveLength(1);
    await client.auth.deleteApiKey();
    await client.auth.revokeApiKeys();
    await client.auth.changePassword({ email: "user@example.com", password: "old", new_password: "new" });
    await client.auth.requestPasswordReset({ email: "user@example.com" });
    await client.auth.resetPassword({ email: "user@example.com", token: "token", new_password: "new" });

    expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
      "POST /v1/login",
      "POST /v1/authentication/social-login",
      "POST /v1/auth/link-social-login",
      "GET /v1/users/api-keys",
      "GET /v1/users/api-keys",
      "DELETE /v1/users/api-keys",
      "DELETE /v1/users/api-keys",
      "PUT /v1/authentication/change-password",
      "PUT /v1/authentication/request-password-reset",
      "PUT /v1/authentication/reset-password",
    ]);
  });

  it("covers document upload, lookup, binaries, public routes, cancellation, and removal", async () => {
    const { client, requests } = makeClient([{}, {}, {}, {}, {}, {}, [], {}, {}, {}, {}, {}]);

    await client.documents.upload("acct", {
      filename: "contract.pdf",
      body: new Uint8Array([1, 2, 3]),
      tags: ["legacy-tag"],
    });
    await client.documents.get("doc 1");
    await client.documents.download("doc 1", "original");
    await client.documents.thumbnail("doc 1");
    await client.documents.downloadPage("doc 1", "page 1");
    await client.documents.activities("doc 1", { sort: "-created_at" });
    await client.documents.verify("signature hash");
    await client.documents.publicGet("doc 1");
    await client.documents.sendPublicToken("doc 1", { channel: "email", recipient: "signer@example.com" });
    await client.documents.statuses();
    await client.documents.cancel("doc 1");
    await client.documents.remove("doc 1", { unassignedOnly: true });

    expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
      "POST /v1/accounts/acct/documents",
      "GET /v1/documents/doc%201",
      "GET /v1/documents/doc%201/download/original",
      "GET /v1/documents/doc%201/thumbnail",
      "GET /v1/documents/doc%201/pages/page%201/download",
      "GET /v1/documents/doc%201/activities",
      "GET /v1/documents/signature%20hash/verify",
      "GET /v1/public/documents/doc%201",
      "PUT /v1/public/documents/doc%201/send-token",
      "GET /v1/documents/statuses",
      "PUT /v1/documents/doc%201/cancel",
      "DELETE /v1/documents/doc%201",
    ]);
    const form = requests[0]!.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    // The upload operation takes a single `file` part; the deprecated tags are not sent.
    expect([...form.keys()]).toEqual(["file"]);
    expect(new URL(requests[5]!.url).searchParams.get("sort")).toBe("-created_at");
    expect(new URL(requests[11]!.url).searchParams.get("unassigned_only")).toBe("true");
    expect(requests[10]!.body).toBeUndefined();
  });

  it("honors upload MIME overrides and rejects files over 25 MB before transport", async () => {
    const { client, requests } = makeClient([{}]);

    await client.documents.upload("acct", {
      filename: "contract.pdf",
      body: new Blob(["pdf"], { type: "text/plain" }),
      contentType: "application/pdf",
    });
    const file = (requests[0]!.body as FormData).get("file") as Blob;
    expect(file.type).toBe("application/pdf");

    await expect(client.documents.upload("acct", {
      filename: "too-large.pdf",
      body: new ArrayBuffer(25 * 1024 * 1024 + 1),
    })).rejects.toBeInstanceOf(ConfigurationError);
    expect(requests).toHaveLength(1);
  });

  it("covers tag CRUD and document attachment routes with tag IDs", async () => {
    const { client, requests } = makeClient([[], {}, {}, [], [], [], {}, {}]);

    await client.tags.list("acct", "legal");
    await client.tags.create("acct", { name: "Legal", color: "#112233" });
    await client.tags.update("acct", "tag 1", { color: "#445566" });
    await client.tags.listForDocument("acct", "doc 1");
    await client.tags.setForDocument("acct", "doc 1", ["tag 1"]);
    await client.tags.addToDocument("acct", "doc 1", ["tag 2"]);
    await client.tags.removeFromDocument("acct", "doc 1", "tag 1");
    await client.tags.remove("acct", "tag 2", { force: true });

    expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual([
      "GET /v1/accounts/acct/tags",
      "POST /v1/accounts/acct/tags",
      "PUT /v1/accounts/acct/tags/tag%201",
      "GET /v1/accounts/acct/documents/doc%201/tags",
      "PUT /v1/accounts/acct/documents/doc%201/tags",
      "POST /v1/accounts/acct/documents/doc%201/tags",
      "DELETE /v1/accounts/acct/documents/doc%201/tags/tag%201",
      "DELETE /v1/accounts/acct/tags/tag%202",
    ]);
    expect(requests[4]!.body).toEqual({ tags: ["tag 1"] });
    expect(new URL(requests[7]!.url).searchParams.get("force")).toBe("true");
  });

  it("covers signer image, signer assignment, and account logo operations", async () => {
    const { client, requests } = makeClient([{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}]);

    await client.signature.self("secret");
    await client.signature.upload("secret", "signature", new Uint8Array([1]), "image/png");
    await client.signature.upload("secret", undefined, new Uint8Array([1]));
    await client.signature.download("secret", "signature");
    await client.signature.currentDocument("signer 1", "secret");
    await client.signature.sign("doc 1", "assignment 1", "secret", [
      { itemId: "item", fieldId: "field", pageId: "page", value: "yes" },
    ]);
    await client.signature.decline("doc 1", "assignment 1", "secret", "No");
    await client.assignments.sign("doc 1", "assignment 1", "secret", [
      { itemId: "item", fieldId: "field", pageId: "page", value: "yes" },
    ]);
    await client.assignments.decline("doc 1", "assignment 1", "secret", "No");
    await client.accounts.downloadLogo("acct");
    await client.accounts.uploadLogo("acct", { filename: "logo.png", body: new Uint8Array([1]) });
    await client.signature.upload("secret", new Uint8Array([1]));

    expect(requests[1]!.body).toBeInstanceOf(Blob);
    expect(new URL(requests[2]!.url).searchParams.has("type")).toBe(false);
    expect(requests[10]!.body).toBeInstanceOf(FormData);
    expect(new URL(requests[7]!.url).searchParams.get("signer-access-code")).toBe("secret");
    expect(new URL(requests[9]!.url).pathname).toBe("/v1/accounts/acct/logo");
  });

  it("iterates every signer page", async () => {
    const { client } = makeClient([[{ id: "s1" }]]);
    const ids: string[] = [];
    for await (const signer of client.signers.iterate("acct", { perPage: 1 })) ids.push(signer.id);
    expect(ids).toEqual(["s1"]);
  });

  it("iterates documents across pages and stops at the last one", async () => {
    const pages = [[{ id: "d1" }], [{ id: "d2" }], [{ id: "d3" }]];
    const requested: string[] = [];
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const page = Number(new URL(url).searchParams.get("page") ?? 1);
      requested.push(`page=${page}`);
      return new Response(JSON.stringify({ status: 200, message: "", data: pages[page - 1] ?? [] }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-pagination-current-page": String(page),
          "x-pagination-page-count": String(pages.length),
          "x-pagination-per-page": "1",
          "x-pagination-total-count": String(pages.length),
        },
      });
    });
    const client = new AssinafyClient({
      apiKey: "test-key",
      baseUrl: "https://sandbox.test/v1",
      fetch: fetchImpl as unknown as typeof fetch,
      maxRetries: 0,
    });

    const ids: string[] = [];
    for await (const document of client.documents.iterate("acct", { perPage: 1 })) {
      ids.push(document.id);
    }

    expect(ids).toEqual(["d1", "d2", "d3"]);
    // Stops after the final page rather than requesting a fourth empty one.
    expect(requested).toEqual(["page=1", "page=2", "page=3"]);
  });

  it("resumes iteration from an explicit starting page", async () => {
    const { client, requests } = makeClient([[{ id: "d9" }]]);
    const ids: string[] = [];
    for await (const document of client.documents.iterate("acct", { page: 4, perPage: 1 })) {
      ids.push(document.id);
    }
    expect(ids).toEqual(["d9"]);
    expect(new URL(requests[0]!.url).searchParams.get("page")).toBe("4");
  });
});

describe("workspace teams", () => {
  it("creates a team, manages members and moves its contents before deletion", async () => {
    const team = { id: "team/x", name: "Legal", visibility: "sender", member_ids: [] };
    const reach = { api_key: false, oauth_grants: [{ id: "grant", client: null, workspace_wide: false }] };
    const { client, requests } = makeClient([
      team, [team], team, { team, credentials: [{ user_id: "u", ...reach }] }, reach, reach,
      team, { documents: 1, envelopes: 0 }, { deleted: true },
    ]);
    const input = { name: team.name, visibility: "sender" as const, ignored: true };
    const account = "account/x";
    const created = await client.teams.create(account, input);
    expect(await client.teams.list(account)).toEqual([created]);
    await client.teams.update(account, created.id, { visibility: "team" });
    const added = await client.teams.addMembers(account, created.id, ["u"]);
    const member = added.credentials[0]!.user_id!;
    expect(await client.teams.getMemberCredentials(account, member)).toEqual(reach);
    const change = { api_key: false, oauth_grants: { grant: false }, ignored: true };
    expect(await client.teams.updateMemberCredentials(account, member, change)).toEqual(reach);
    expect(await client.teams.removeMember(account, created.id, member)).toEqual(team);
    expect(await client.teams.move(account, created.id, null)).toEqual({ documents: 1, envelopes: 0 });
    expect(await client.teams.remove(account, created.id)).toEqual({ deleted: true });
    const root = "/v1/accounts/account%2Fx";
    const path = root + "/teams/team%2Fx";
    expect(requests.map(({ method, url, body }) => [method, new URL(url).pathname, body])).toEqual([
      ["POST", root + "/teams", { name: "Legal", visibility: "sender" }],
      ["GET", root + "/teams", undefined],
      ["PUT", path, { visibility: "team" }],
      ["POST", path + "/members", { user_ids: ["u"] }],
      ["GET", root + "/members/u/credentials", undefined],
      ["PUT", root + "/members/u/credentials", { api_key: false, oauth_grants: { grant: false } }],
      ["DELETE", path + "/members/u", undefined],
      ["PUT", path + "/move", { team_id: null }],
      ["DELETE", path, undefined],
    ]);
    expect(requests.every(({ init }) => new Headers(init.headers).get("x-api-key") === "test-key")).toBe(true);
  });

  it("distinguishes protected deletion, workspace visibility and another team", async () => {
    const { client, requests } = makeClient();
    for (const target of [undefined, "", "a&b"]) await client.teams.remove("a", "t", target);
    expect(requests.map(({ url }) => new URL(url).search)).toEqual(["", "?team_id=", "?team_id=a%26b"]);
  });

  it("files uploads, template documents and envelopes under the selected team", async () => {
    const { client, requests } = makeClient([{ id: "d", team_id: "t" }]);
    const doc = await client.documents.upload("a", { filename: "file.pdf", body: new Uint8Array(1), team_id: "t" });
    expect((requests[0]!.body as FormData).get("team_id")).toBe(doc.team_id);
    await client.documents.setTeam(doc.id, null);
    await client.envelopes.setTeam("a", "e/x", "t");
    const signers = [{ role_id: "r", id: "s" }];
    await client.templates.instantiate("a", "tpl", { signers, team_id: null });
    expect(requests.slice(1).map(({ method, url, body }) => [method, new URL(url).pathname, body])).toEqual([
      ["PUT", "/v1/documents/d/team", { team_id: null }],
      ["PUT", "/v1/accounts/a/envelopes/e%2Fx/team", { team_id: "t" }],
      ["POST", "/v1/accounts/a/templates/tpl/documents", { signers, team_id: null }],
    ]);
  });
});

it("accepts virtual defaults, Unix expiry and collect signers inferred from fields", async () => {
  const { client, requests } = makeClient();
  const signers = [{ id: "s", verification_method: "DigitalCertificate" }];
  await client.assignments.create("d", { signers, expires_at: 0, max_total_credits: null });
  const entries = [{ page_id: "p", fields: [{
    signer_id: "s", field_id: "f", display_settings: { left: 1, top: 2, width: 3, height: 4, fontSize: 12 },
  }] }];
  await client.assignments.create("d", { method: "collect", entries, expires_at: null });
  expect(requests.map(({ body }) => body)).toEqual([
    { signers, expires_at: 0, max_total_credits: null },
    { method: "collect", entries, expires_at: null },
  ]);
});

it("files and unfiles a template and preserves role capacities for pricing and creation", async () => {
  const { client, requests } = makeClient([{ team_id: "team" }, { team_id: null }], "access");
  expect((await client.templates.setTeam("a/b", "t?", "team")).team_id).toBe("team");
  expect((await client.templates.setTeam("a/b", "t?", null)).team_id).toBeNull();
  const role = { role_id: "r", sign_as: "Witness" as const };
  await client.templates.estimateCost("a", "t", [role]);
  await client.templates.instantiate("a", "t", { signers: [{ ...role, id: "s" }], expires_at: 0 });
  for (const request of requests.slice(0, 2)) {
    expect(request.method).toBe("PUT");
    expect(new URL(request.url).pathname).toBe("/v1/accounts/a%2Fb/templates/t%3F/team");
    expect(new Headers(request.init.headers).get("authorization")).toBe("Bearer access");
  }
  expect(requests.map((r) => r.body)).toEqual([
    { team_id: "team" }, { team_id: null }, { signers: [role] }, { signers: [{ ...role, id: "s" }], expires_at: 0 },
  ]);
});

it("keeps the same contact in two capacities through estimate, scheduling and placement", async () => {
  const { client, requests } = makeClient();
  const signers = (["Sign", "Witness"] as const).map((sign_as) => ({ id: "s", sign_as, step: 1, embedded: false }));
  const entries = [{ page_id: "p", fields: signers.map(({ sign_as }, left) => ({
    signer_id: "s", sign_as, field_id: "f", display_settings: { left, top: 0, width: 1, height: 1, fontSize: 8 },
  })) }];
  const input = { method: "collect" as const, signers, entries };
  await client.assignments.estimateCost("d", input);
  await client.assignments.create("d", { ...input, require_scroll_to_end: true });
  await client.assignments.schedule("d", { ...input, send_at: 2000000000, require_scroll_to_end: false });
  await client.assignments.resetExpiration("d", "a", 0);
  await expect(client.assignments.resetExpiration("d", "a", NaN)).rejects.toThrow(ConfigurationError);
  expect(requests.map((r) => r.body)).toEqual([
    input, { ...input, require_scroll_to_end: true }, { ...input, send_at: 2000000000, require_scroll_to_end: false },
    { expires_at: 0 },
  ]);
});

it("only declares scrolling explicitly and preserves checkbox, numeric and optional values", async () => {
  const { client, requests } = makeClient([{ require_scroll_to_end: true }]);
  const context = await client.signature.signContext("code", { expand: ["envelope", "require_scroll_to_end"] });
  expect(context.require_scroll_to_end).toBe(true);
  expect(new URL(requests[0]!.url).searchParams.get("expand")).toBe("envelope,require_scroll_to_end");
  const entries = [false, 0, null, "Yes"].map((value, i) => ({ pageId: "p", itemId: String(i), fieldId: String(i), value }));
  await client.signature.sign("d", "a", "code", entries);
  await client.assignments.sign("d", "a", "code", [], { scrolled_to_end: true });
  await client.signature.signMultiple("code", ["d"], { scrolled_to_end: false });
  await expect(client.signature.signMultiple("code", ["d"], { scrolled_to_end: "yes" as never })).rejects.toThrow(ConfigurationError);
  expect(requests[1]!.body).toEqual(entries);
  expect(requests[3]!.body).toEqual({ document_ids: ["d"] });
  expect(requests.map(({ url }) => new URL(url).searchParams.get("scrolled_to_end"))).toEqual([null, null, "true", "false"]);
  for (const { init } of requests) expect(new Headers(init.headers).has("x-api-key")).toBe(false);
});

it("sends choice field options and workspace MFA only on the applicable operations", async () => {
  const input = { name: "Plan", type: "choice", choices: ["Monthly", "Yearly"], display: "radio" as const, is_required: false };
  const { client, requests } = makeClient([input]);
  expect((await client.fields.create("a", input)).choices).toEqual(input.choices);
  await client.fields.update("a", "f", { display: null, is_required: true });
  await client.accounts.update("a", { require_mfa: false });
  await client.accounts.create({ name: "Workspace", require_mfa: true } as never);
  expect(requests.map((r) => r.body)).toEqual([input, { display: null, is_required: true }, { require_mfa: false }, { name: "Workspace" }]);
});
