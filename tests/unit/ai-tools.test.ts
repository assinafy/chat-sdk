import { describe, it, expect, vi } from "vitest";
import { createChatTools, runTool, toAiMessages, defaultSystemPrompt } from "../../src/ai/index.js";
import type { AssinafyClient } from "../../src/client/index.js";
import { ConfigurationError } from "../../src/client/errors.js";

function fakeClient(): AssinafyClient {
  return {
    accountId: "acct",
    signers: {
      list: vi.fn().mockResolvedValue({
        data: [{ id: "s1", full_name: "Alice" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      create: vi.fn().mockResolvedValue({ id: "s2", full_name: "Bob" }),
      get: vi.fn().mockResolvedValue({ id: "s1", full_name: "Alice" }),
      update: vi.fn().mockResolvedValue({ id: "s1", full_name: "Alice Updated" }),
      remove: vi.fn().mockResolvedValue(undefined),
    },
    documents: {
      list: vi.fn().mockResolvedValue({
        data: [{ id: "d1" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      get: vi.fn().mockResolvedValue({ id: "d1" }),
      remove: vi.fn().mockResolvedValue(undefined),
      statuses: vi.fn().mockResolvedValue([{ code: "uploading", deletable: false }]),
      activities: vi.fn().mockResolvedValue([]),
      rename: vi.fn().mockResolvedValue({ id: "d1", name: "Renamed" }),
      search: vi.fn().mockResolvedValue({
        data: [{ id: "d1" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      sendPublicToken: vi.fn().mockResolvedValue({ document: { id: "d1", name: "D", page_count: "1" } }),
      verify: vi.fn().mockResolvedValue({ id: "d1" }),
    },
    fields: {
      list: vi.fn().mockResolvedValue({
        data: [{ id: "f1", name: "Text", type: "text" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      create: vi.fn().mockResolvedValue({ id: "f2", name: "Text", type: "text" }),
      get: vi.fn().mockResolvedValue({ id: "f1", name: "Text", type: "text" }),
      update: vi.fn().mockResolvedValue({ id: "f1", name: "Text 2", type: "text" }),
      remove: vi.fn().mockResolvedValue(undefined),
      validate: vi.fn().mockResolvedValue({ type: "text", success: true, error_message: "" }),
      validateMultiple: vi.fn().mockResolvedValue([{ field_id: "f1", success: true, error_message: "" }]),
      listTypes: vi.fn().mockResolvedValue([{ type: "text", name: "Text" }]),
    },
    assignments: {
      create: vi.fn().mockResolvedValue({ id: "a1" }),
      estimateCost: vi.fn().mockResolvedValue({ total: 100, currency: "BRL" }),
    },
    templates: {
      list: vi.fn().mockResolvedValue({
        data: [{ id: "t1", name: "T" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      instantiate: vi.fn().mockResolvedValue({ id: "d2" }),
    },
    tags: {
      list: vi.fn().mockResolvedValue({
        data: [{ id: "tag1", name: "x" }],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
      }),
      create: vi.fn().mockResolvedValue({ id: "tag2", name: "x" }),
      setForDocument: vi.fn().mockResolvedValue([{ id: "tag1", name: "x" }]),
    },
    webhooks: {
      listEndpoints: vi.fn().mockResolvedValue([]),
      getEndpoint: vi.fn().mockResolvedValue({ id: "ep1" }),
      createEndpoint: vi.fn().mockResolvedValue({ id: "ep1" }),
      updateEndpoint: vi.fn().mockResolvedValue({ id: "ep1" }),
      deleteEndpoint: vi.fn().mockResolvedValue(undefined),
      getSubscription: vi.fn().mockResolvedValue(null),
      updateSubscription: vi.fn().mockResolvedValue({
        events: ["document_ready"],
        is_active: true,
        url: "https://example.com/webhook",
        email: "ops@example.com",
      }),
      inactivate: vi.fn().mockResolvedValue({ is_active: false }),
      listEventTypes: vi.fn().mockResolvedValue([{ id: "document_ready", description: "ready" }]),
      listDispatches: vi.fn().mockResolvedValue({
        data: [],
        pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 0 },
      }),
      retryDispatch: vi.fn().mockResolvedValue({ id: "wh1", delivered: true }),
    },
    accounts: {
      list: vi.fn().mockResolvedValue([{ id: "acct", name: "Account" }]),
    },
  } as unknown as AssinafyClient;
}

describe("createChatTools", () => {
  it("validates and forwards assignment capacities for creation and estimates", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    for (const sign_as of ["Witness", null]) {
      const signers = [{ id: "s1", sign_as, embedded: true }];
      await runTool(tools, "create_assignment", { documentId: "d1", method: "virtual", signers });
      await runTool(tools, "estimate_assignment_cost", { documentId: "d1", signers });
      expect(client.assignments.create).toHaveBeenLastCalledWith("d1", expect.objectContaining({ signers }));
      expect(client.assignments.estimateCost).toHaveBeenLastCalledWith("d1", expect.objectContaining({ signers }));
    }
    await expect(runTool(tools, "create_assignment", {
      documentId: "d1", method: "virtual", signers: [{ id: "s1", sign_as: "invalid" }],
    })).rejects.toBeInstanceOf(ConfigurationError);
    expect(client.assignments.create).toHaveBeenCalledTimes(2);
  });

  it("ships every documented tool", () => {
    const tools = createChatTools(fakeClient());
    const names = tools.map((t) => t.name).sort();
    expect(names).toContain("list_signers");
    expect(names).toContain("create_signer");
    expect(names).toContain("get_signer");
    expect(names).toContain("update_signer");
    expect(names).toContain("delete_signer");
    expect(names).toContain("list_documents");
    expect(names).toContain("get_document");
    expect(names).toContain("delete_document");
    expect(names).toContain("document_activities");
    expect(names).toContain("create_assignment");
    expect(names).toContain("estimate_assignment_cost");
    expect(names).toContain("instantiate_template");
    expect(names).toContain("list_templates");
    expect(names).toContain("list_tags");
    expect(names).toContain("create_tag");
    expect(names).toContain("tag_document");
    expect(names).toContain("list_fields");
    expect(names).toContain("create_field");
    expect(names).toContain("get_field");
    expect(names).toContain("update_field");
    expect(names).toContain("delete_field");
    expect(names).toContain("validate_field");
    expect(names).toContain("validate_fields");
    expect(names).toContain("list_field_types");
    expect(names).toContain("get_webhook_subscription");
    expect(names).toContain("update_webhook_subscription");
    expect(names).toContain("inactivate_webhook_subscription");
    expect(names).toContain("list_webhook_event_types");
    for (const name of [
      "list_webhook_endpoints",
      "get_webhook_endpoint",
      "create_webhook_endpoint",
      "update_webhook_endpoint",
      "delete_webhook_endpoint",
    ]) expect(names).toContain(name);
    expect(names).toContain("list_webhook_dispatches");
    expect(names).toContain("retry_webhook_dispatch");
    expect(names).toContain("send_public_token");
    expect(names).toContain("verify_document");
    expect(names).toContain("list_document_statuses");
  });

  it("each tool has input_schema and parameters that point to the same object", () => {
    const tools = createChatTools(fakeClient());
    for (const t of tools) {
      expect(t.input_schema).toBe(t.parameters);
    }
  });

  it("isolates mutable schemas between tools", () => {
    const tools = createChatTools(fakeClient());
    const pageSchema = (name: string) => {
      const tool = tools.find((candidate) => candidate.name === name)!;
      const properties = tool.input_schema.properties as Record<string, Record<string, unknown>>;
      return properties.page!;
    };
    const signerPage = pageSchema("list_signers");
    const documentPage = pageSchema("list_documents");

    expect(signerPage).not.toBe(documentPage);
    signerPage.minimum = 2;
    expect(documentPage.minimum).toBe(1);
  });

  it("advertises only supported estimate-assignment signer fields", () => {
    const tool = createChatTools(fakeClient()).find((candidate) =>
      candidate.name === "estimate_assignment_cost",
    )!;
    const properties = tool.input_schema.properties as Record<string, Record<string, unknown>>;
    const signerProperties = (properties.signers!.items as Record<string, unknown>).properties as Record<
      string,
      unknown
    >;
    expect(signerProperties).toHaveProperty("id");
    expect(signerProperties).toHaveProperty("step");
    expect(signerProperties).toHaveProperty("embedded");
  });

  it("filters by include / exclude", () => {
    const client = fakeClient();
    const onlyRead = createChatTools(client, { include: ["list_signers", "get_document"] });
    expect(onlyRead.map((t) => t.name).sort()).toEqual(["get_document", "list_signers"]);
    const noDelete = createChatTools(client, { exclude: ["delete_signer", "delete_document"] });
    expect(noDelete.find((t) => t.name === "delete_signer")).toBeUndefined();
    expect(noDelete.find((t) => t.name === "delete_document")).toBeUndefined();
  });

  it("runTool dispatches by name and resolves the client call", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    const result = await runTool(tools, "list_signers", { search: "Alice" });
    expect((client.signers.list as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith("acct", {
      search: "Alice",
      page: undefined,
      perPage: undefined,
    });
    expect(result).toEqual({
      data: [{ id: "s1", full_name: "Alice" }],
      pagination: { currentPage: 1, pageCount: 1, perPage: 50, totalCount: 1 },
    });
  });

  it("create_signer respects default accountId", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    await runTool(tools, "create_signer", { full_name: "Bob", email: "b@example.com" });
    expect((client.signers.create as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith("acct", {
      full_name: "Bob",
      email: "b@example.com",
      whatsapp_phone_number: undefined,
    });
  });

  it("supports biometric signer creation, assignments, templates and document filtering", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    await runTool(tools, "create_signer", { full_name: "Example Signer", government_id: "52998224725" });
    expect(client.signers.create).toHaveBeenCalledWith("acct", expect.objectContaining({ government_id: "52998224725" }));
    const signer = { id: "s1", verification_method: "IdDocumentFaceMatchBasic", notification_methods: ["Email"] };
    await runTool(tools, "create_assignment", { documentId: "d1", method: "virtual", signers: [signer] });
    await runTool(tools, "instantiate_template", { templateId: "t1", signers: [{ role_id: "r1", ...signer }] });
    expect(client.assignments.create).toHaveBeenCalledWith("d1", expect.objectContaining({ signers: [signer] }));
    expect(client.templates.instantiate).toHaveBeenCalledWith("acct", "t1", expect.objectContaining({
      signers: [{ role_id: "r1", ...signer }],
    }));
    await runTool(tools, "list_documents", { status: "pending_identity_review" });
    expect(client.documents.list).toHaveBeenCalledWith("acct", expect.objectContaining({ status: "pending_identity_review" }));
  });

  it("allowlists the assignment payload sent by the AI tool", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    await runTool(tools, "create_assignment", {
      documentId: "d1",
      method: "virtual",
      signers: [{ id: "s1" }],
      copy_receiver_ids: ["copy1"],
      reminder: "daily",
      unexpected: "do-not-send",
    });

    const input = (client.assignments.create as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect(input).not.toHaveProperty("documentId");
    expect(input).not.toHaveProperty("unexpected");
    expect(input).toMatchObject({ copy_receiver_ids: ["copy1"], reminder: "daily" });
  });

  it("supports placed signers and passes the template team without requiring workspace tools", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    const entries = [{ page_id: "p", fields: [{
      signer_id: "s", field_id: "f", display_settings: { left: 0, top: 0, width: 10, height: 10, fontSize: 10 },
    }] }];
    await runTool(tools, "create_assignment", { documentId: "d", method: "collect", entries, expires_at: 0 });
    expect(client.assignments.create).toHaveBeenCalledWith("d", expect.objectContaining({ entries, expires_at: 0 }));
    await expect(runTool(tools, "create_assignment", {
      documentId: "d", method: "virtual", entries,
    })).rejects.toBeInstanceOf(ConfigurationError);
    await runTool(tools, "instantiate_template", { templateId: "t", team_id: "team", signers: [{ role_id: "r", id: "s" }] });
    expect(client.templates.instantiate).toHaveBeenCalledWith("acct", "t", expect.objectContaining({ team_id: "team" }));
  });

  it("accepts the defaults, nulls and descending sorts the API accepts", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    await runTool(tools, "create_assignment", { documentId: "d", signers: [{ id: "s" }] });
    expect(client.assignments.create).toHaveBeenCalledOnce();
    await expect(runTool(tools, "create_assignment", { documentId: "d", entries: [] }))
      .rejects.toBeInstanceOf(ConfigurationError);
    await runTool(tools, "instantiate_template", {
      templateId: "t", name: null, message: null, max_total_credits: null, signers: [{ role_id: "r", id: "s" }],
    });
    expect(client.templates.instantiate).toHaveBeenCalledWith("acct", "t", expect.objectContaining({ name: null, max_total_credits: null }));
    await runTool(tools, "list_documents", { sort: "-updated_at" });
    expect(client.documents.list).toHaveBeenCalledWith("acct", expect.objectContaining({ sort: "-updated_at" }));
  });

  it("uses the configured workspace when the model sends an empty accountId", async () => {
    const client = fakeClient();
    await runTool(createChatTools(client), "list_documents", { accountId: "" });
    expect(client.documents.list).toHaveBeenCalledWith("acct", expect.anything());
  });

  it("protects AI document deletion from cancelling assigned documents", async () => {
    const client = fakeClient();
    await runTool(createChatTools(client), "delete_document", { documentId: "d1" });
    expect(client.documents.remove).toHaveBeenCalledWith("d1", { unassignedOnly: true });
  });

  it("preserves zero credit ceilings and rejects invalid limits before creating anything", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    const assignment = { documentId: "d1", method: "virtual", signers: [{ id: "s1" }] };
    const template = { templateId: "t1", signers: [{ role_id: "r1", id: "s1" }] };
    for (const [name, args] of [["create_assignment", assignment], ["instantiate_template", template]] as const) {
      await runTool(tools, name, { ...args, max_total_credits: 0 });
      for (const max_total_credits of [-1, NaN, "0"]) {
        await expect(runTool(tools, name, { ...args, max_total_credits })).rejects.toBeInstanceOf(ConfigurationError);
      }
      const tool = tools.find((candidate) => candidate.name === name)!;
      expect(tool.input_schema.properties).toMatchObject({ max_total_credits: { type: ["number", "null"], minimum: 0 } });
    }
    expect(client.assignments.create).toHaveBeenCalledExactlyOnceWith("d1", expect.objectContaining({ max_total_credits: 0 }));
    expect(client.templates.instantiate).toHaveBeenCalledExactlyOnceWith("acct", "t1", expect.objectContaining({ max_total_credits: 0 }));
  });

  it("rejects multiple notification channels before assignment, template or estimate requests", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    const signer = { id: "s1", role_id: "r1", notification_methods: ["Email", "Whatsapp"] };
    for (const [name, args] of [
      ["create_assignment", { documentId: "d1", method: "virtual", signers: [signer] }],
      ["instantiate_template", { templateId: "t1", signers: [signer] }],
      ["estimate_assignment_cost", { documentId: "d1", signers: [signer] }],
    ] as const) {
      await expect(runTool(tools, name, args)).rejects.toThrow(/at most 1/);
    }
    expect(client.assignments.create).not.toHaveBeenCalled();
    expect(client.templates.instantiate).not.toHaveBeenCalled();
    expect(client.assignments.estimateCost).not.toHaveBeenCalled();
  });

  it("accepts template signers by email and validates their contact fields", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    const signer = {
      role_id: "r1",
      email: "signer@example.test",
      name: "Example Signer",
      whatsapp_phone_number: "+5511999999999",
    };
    await runTool(tools, "instantiate_template", { templateId: "t1", signers: [signer] });
    expect(client.templates.instantiate).toHaveBeenCalledWith("acct", "t1", expect.objectContaining({
      signers: [signer],
    }));
    await expect(runTool(tools, "instantiate_template", {
      templateId: "t1", signers: [{ ...signer, email: "invalid" }],
    })).rejects.toThrow(/invalid email/);
    expect(client.templates.instantiate).toHaveBeenCalledTimes(1);
  });

  it("allowlists the webhook endpoint payload sent by the AI tool", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);
    await runTool(tools, "update_webhook_endpoint", {
      endpointId: "ep1",
      is_active: false,
      unexpected: "do-not-send",
    });

    expect((client.webhooks.updateEndpoint as ReturnType<typeof vi.fn>).mock.calls[0]?.slice(1))
      .toEqual(["ep1", { is_active: false }]);
  });

  it("withholds webhook signing secrets from tool results without changing the client response", async () => {
    const client = fakeClient();
    const expected = {
      id: "ep1",
      name: null,
      url: "https://example.test/webhook",
      email: "ops@example.test",
      events: ["document_ready"],
      is_active: true,
      signing_enabled: true,
      created_at: "2026-10-28T12:00:00Z",
      updated_at: "2026-10-28T12:00:00Z",
    };
    const endpoint = { ...expected, secret: "whsec_example" };
    vi.mocked(client.webhooks.listEndpoints).mockResolvedValue([endpoint]);
    vi.mocked(client.webhooks.getEndpoint).mockResolvedValue(endpoint);
    vi.mocked(client.webhooks.createEndpoint).mockResolvedValue(endpoint);
    vi.mocked(client.webhooks.updateEndpoint).mockResolvedValue(endpoint);
    const tools = createChatTools(client);

    await expect(runTool(tools, "list_webhook_endpoints", {})).resolves.toEqual([expected]);
    await expect(runTool(tools, "get_webhook_endpoint", { endpointId: "ep1" })).resolves.toEqual(expected);
    await expect(runTool(tools, "create_webhook_endpoint", {
      url: "https://example.test/webhook",
      email: "ops@example.test",
      events: ["document_ready"],
      signing_enabled: true,
    })).resolves.toEqual(expected);
    await expect(runTool(tools, "update_webhook_endpoint", {
      endpointId: "ep1", signing_enabled: true,
    })).resolves.toEqual(expected);
    expect(endpoint.secret).toBe("whsec_example");
  });

  it("runTool rejects unknown tool names", async () => {
    const tools = createChatTools(fakeClient());
    const result = runTool(tools, "no_such_tool", {});
    await expect(result).rejects.toBeInstanceOf(ConfigurationError);
    await expect(result).rejects.toThrow(/unknown tool/);
  });

  it("rejects an empty account id with ConfigurationError before calling the client", async () => {
    const client = fakeClient();
    const tools = createChatTools(client, { accountId: "" });
    const result = runTool(tools, "list_signers", { accountId: "" });
    await expect(result).rejects.toBeInstanceOf(ConfigurationError);
    await expect(result).rejects.toThrow("accountId is required (no default configured)");
    expect(client.signers.list).not.toHaveBeenCalled();
  });

  it("validates untrusted tool arguments before calling the client", async () => {
    const client = fakeClient();
    const tools = createChatTools(client);

    const invalidSigner = runTool(tools, "create_signer", { email: "not-an-email" });
    await expect(invalidSigner).rejects.toBeInstanceOf(ConfigurationError);
    await expect(invalidSigner).rejects.toThrow(
      /full_name.*required/,
    );
    await expect(runTool(tools, "list_signers", { perPage: 51 })).rejects.toThrow(/at most 50/);
    await expect(runTool(tools, "list_templates", { page: 0 })).rejects.toThrow(/at least 1/);
    await expect(
      runTool(tools, "estimate_assignment_cost", { documentId: "document" }),
    ).rejects.toThrow(/any allowed shape/);
    await expect(
      runTool(tools, "instantiate_template", {
        templateId: "template",
        signers: [{ role_id: "role" }],
      }),
    ).rejects.toThrow(/arguments do not match any allowed shape/);
    expect(client.signers.create).not.toHaveBeenCalled();
  });

  it("executes every documented tool with a valid minimal payload", async () => {
    const tools = createChatTools(fakeClient());
    const args: Record<string, Record<string, unknown>> = {
      list_signers: {},
      create_signer: { full_name: "Alice" },
      get_signer: { signerId: "s1" },
      update_signer: { signerId: "s1", full_name: "Alice Updated" },
      delete_signer: { signerId: "s1" },
      list_documents: {},
      get_document: { documentId: "d1" },
      delete_document: { documentId: "d1" },
      document_activities: { documentId: "d1" },
      rename_document: { documentId: "d1", name: "Renamed" },
      search_documents: {},
      list_document_statuses: {},
      create_assignment: { documentId: "d1", method: "virtual", signers: [{ id: "s1" }] },
      estimate_assignment_cost: { documentId: "d1", signers: [{}] },
      list_templates: {},
      instantiate_template: { templateId: "t1", signers: [{ role_id: "r1", id: "s1" }] },
      list_tags: {},
      create_tag: { name: "Legal" },
      tag_document: { documentId: "d1", tags: ["Tag"] },
      list_fields: {},
      create_field: { type: "text", name: "Reference" },
      get_field: { fieldId: "f1" },
      update_field: { fieldId: "f1", name: "Reference Updated" },
      delete_field: { fieldId: "f1" },
      validate_field: { fieldId: "f1", value: "ABC" },
      validate_fields: { entries: [{ field_id: "f1", value: "ABC" }] },
      list_field_types: {},
      get_webhook_subscription: {},
      update_webhook_subscription: {
        events: ["document_ready"],
        is_active: true,
        url: "https://example.com/webhook",
        email: "ops@example.com",
      },
      inactivate_webhook_subscription: {},
      list_webhook_endpoints: {},
      get_webhook_endpoint: { endpointId: "ep1" },
      create_webhook_endpoint: {
        url: "https://example.com/webhook",
        email: "ops@example.com",
        events: ["document_ready"],
        signing_enabled: true,
      },
      update_webhook_endpoint: { endpointId: "ep1", is_active: false },
      delete_webhook_endpoint: { endpointId: "ep1" },
      list_webhook_event_types: {},
      list_webhook_dispatches: {},
      retry_webhook_dispatch: { dispatchId: "wh1" },
      send_public_token: { documentId: "d1", recipient: "signer@example.com" },
      verify_document: { signatureHash: "0".repeat(64) },
      list_accounts: {},
    };

    expect(Object.keys(args).sort()).toEqual(tools.map((tool) => tool.name).sort());
    for (const tool of tools) await expect(tool.execute(args[tool.name]!)).resolves.toBeDefined();
  });
});

describe("toAiMessages", () => {
  it("converts incoming messages into chat-shaped messages", () => {
    const ai = toAiMessages(
      [
        {
          id: "m1",
          threadId: "t",
          text: "hi",
          author: { id: "u1", displayName: "Alice" },
          isMention: false,
          sentAt: new Date(),
          raw: null,
        },
        {
          id: "m2",
          threadId: "t",
          text: "hi back",
          author: { id: "bot" },
          isMention: false,
          sentAt: new Date(),
          raw: null,
        },
      ],
      "bot",
    );
    expect(ai).toEqual([
      { role: "user", content: "hi", name: "Alice" },
      { role: "assistant", content: "hi back", name: undefined },
    ]);
  });

  it("summarizes attachments", () => {
    const ai = toAiMessages([
      {
        id: "m1",
        threadId: "t",
        text: "see attached",
        author: { id: "u1" },
        isMention: false,
        sentAt: new Date(),
        attachments: [{ filename: "x.pdf", contentType: "application/pdf", url: "https://x" }],
        raw: null,
      },
    ]);
    expect(ai[0]!.content).toContain("Attachments:");
    expect(ai[0]!.content).toContain("x.pdf");
  });

  it("sanitizes display names to the charset OpenAI accepts for `name`", () => {
    const ai = toAiMessages([
      {
        id: "m1",
        threadId: "t",
        text: "hi",
        author: { id: "u1", displayName: "Test User (Acct #2)" },
        isMention: false,
        sentAt: new Date(),
        raw: null,
      },
      {
        id: "m2",
        threadId: "t",
        text: "yo",
        author: { id: "u2", displayName: "***" },
        isMention: false,
        sentAt: new Date(),
        raw: null,
      },
    ]);
    expect(ai[0]!.name).toBe("Test_User_Acct_2");
    expect(/^[a-zA-Z0-9_-]+$/.test(ai[0]!.name!)).toBe(true);
    expect(ai[1]!.name).toBeUndefined();
  });
});

describe("defaultSystemPrompt", () => {
  it("includes the bot name", () => {
    expect(defaultSystemPrompt("My Bot")).toContain("My Bot");
  });
});

it("validates choice fields and template filters and forwards the scroll policy", async () => {
  const client = fakeClient();
  const tools = createChatTools(client);
  const field = { name: "Cycle", type: "choice", choices: ["Monthly", "Yearly"], display: "radio", is_active: false };
  await runTool(tools, "create_field", field);
  expect(client.fields.create).toHaveBeenCalledWith("acct", field);
  await expect(runTool(tools, "update_field", { fieldId: "f", choices: ["One"] })).rejects.toThrow(ConfigurationError);
  const filters = { status: "Ready", tags: ["t"], sort: "name" };
  await runTool(tools, "list_templates", filters);
  expect(client.templates.list).toHaveBeenCalledWith("acct", expect.objectContaining(filters));
  const signers = [{ id: "s", role_id: "r", sign_as: "Witness" }];
  await runTool(tools, "instantiate_template", { templateId: "t", signers, expires_at: 0 });
  expect(client.templates.instantiate).toHaveBeenCalledWith("acct", "t", expect.objectContaining({ signers, expires_at: 0 }));
  await runTool(tools, "create_assignment", { documentId: "d", method: "virtual", signer_ids: ["s"], require_scroll_to_end: false });
  expect(client.assignments.create).toHaveBeenCalledWith("d", expect.objectContaining({ require_scroll_to_end: false }));
});
