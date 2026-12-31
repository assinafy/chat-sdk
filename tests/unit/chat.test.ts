import { describe, it, expect, beforeEach } from "vitest";
import { Chat } from "../../src/chat.js";
import { ConfigurationError } from "../../src/client/errors.js";
import { createMemoryAdapter, type MemoryAdapter } from "../../src/adapters/index.js";
import { MemoryStateAdapter } from "../../src/state/memory.js";
import { Card, Text } from "../../src/cards/index.js";

describe("Chat", () => {
  let adapter: MemoryAdapter;
  let chat: Chat;
  beforeEach(async () => {
    adapter = createMemoryAdapter();
    chat = new Chat({
      userName: "Test Bot",
      adapters: { memory: adapter },
      state: new MemoryStateAdapter(),
    });
    await chat.whenReady();
  });

  it("routes mentions to onNewMention", async () => {
    const seen: string[] = [];
    chat.onNewMention(async (thread, msg) => {
      seen.push(msg.text);
      await thread.post("ack");
    });
    await adapter.receive({ text: "hello bot", isMention: true });
    expect(seen).toEqual(["hello bot"]);
    expect(adapter.lastSent?.text).toBe("ack");
  });

  it("routes follow-ups to onSubscribedMessage when thread is subscribed", async () => {
    const events: string[] = [];
    chat.onNewMention(async (thread) => {
      await thread.subscribe();
      events.push("mention");
    });
    chat.onSubscribedMessage(async (_, msg) => {
      events.push(`follow:${msg.text}`);
    });
    const m1 = await adapter.receive({ text: "@bot start", isMention: true });
    await adapter.receive({ text: "second", isMention: false, threadId: m1.threadId });
    expect(events).toEqual(["mention", "follow:second"]);
  });

  it("matches /command syntax via onCommand", async () => {
    const args: string[] = [];
    chat.onCommand("status", async (_, msg) => {
      args.push(msg.text);
    });
    await adapter.receive({ text: "/status doc-1" });
    await adapter.receive({ text: "/status doc-1\nplease" });
    expect(args).toEqual(["/status doc-1", "/status doc-1\nplease"]);
  });

  it("gives slash commands priority over matching regexes", async () => {
    const hits: string[] = [];
    chat.onNewMessage(/status/, async () => { hits.push("regex"); });
    chat.onCommand("status", async () => { hits.push("command"); });
    await adapter.receive({ text: "/status" });
    expect(hits).toEqual(["command"]);
  });

  it("does not dispatch messages when an adapter failed to start", async () => {
    const failing = createMemoryAdapter();
    failing.initialize = async () => { throw new Error("start failed"); };
    const broken = new Chat({ userName: "Test Bot", adapters: { memory: failing }, state: new MemoryStateAdapter() });
    await expect(broken.processMessage(failing, { id: "m", threadId: "t", text: "hi", author: { id: "u" } } as never))
      .rejects.toThrow("start failed");
  });

  it("matches arbitrary regexes via onNewMessage", async () => {
    const hits: string[] = [];
    chat.onNewMessage(/hello\s+(\w+)/i, async (_, msg) => {
      hits.push(msg.text);
    });
    await adapter.receive({ text: "Hello WORLD" });
    await adapter.receive({ text: "goodbye world" });
    expect(hits).toEqual(["Hello WORLD"]);
  });

  it("matches a global (/g) regex deterministically across repeated messages", async () => {
    const hits: string[] = [];
    // A `/g` regex is stateful via lastIndex; without a reset the 2nd identical
    // message would intermittently miss.
    chat.onNewMessage(/status/g, async (_, msg) => {
      hits.push(msg.text);
    });
    await adapter.receive({ text: "status one" });
    await adapter.receive({ text: "status two" });
    await adapter.receive({ text: "status three" });
    expect(hits).toEqual(["status one", "status two", "status three"]);
  });

  it("whenReady() resolves after adapters initialize", async () => {
    const c = new Chat({
      userName: "ready-bot",
      adapters: { memory: createMemoryAdapter() },
      state: new MemoryStateAdapter(),
    });
    await expect(c.whenReady()).resolves.toBeUndefined();
  });

  it("routes events arriving immediately on the second adapter", async () => {
    const first = createMemoryAdapter({ name: "first" });
    const second = createMemoryAdapter({ name: "second" });
    const c = new Chat({ userName: "bot", adapters: { first, second } });
    const seen: string[] = [];
    c.onFallback((_, message) => { seen.push(message.text); });
    c.onAction((_, action) => { seen.push(action.actionId); });

    await Promise.all([
      second.receive({ text: "startup message" }),
      second.receiveAction({ threadId: "startup", actionId: "startup action" }),
    ]);
    expect(seen.sort()).toEqual(["startup action", "startup message"]);
  });

  it("waits for all initializers before teardown after a startup failure", async () => {
    const first = createMemoryAdapter({ name: "first" });
    const second = createMemoryAdapter({ name: "second" });
    const failure = new Error("startup failed");
    Object.assign(first, { initialize: () => { throw failure; } });
    const initialization = Promise.withResolvers<void>();
    const events: string[] = [];
    second.initialize = async () => {
      events.push("initializing");
      await initialization.promise;
      events.push("initialized");
    };
    Object.assign(second, { disconnect: async () => { events.push("disconnected"); } });
    const c = new Chat({ userName: "bot", adapters: { first, second } });
    const readiness = expect(c.whenReady()).rejects.toBe(failure);
    const shutdown = c.disconnect();

    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(events).toEqual(["initializing"]);
    initialization.resolve();
    await readiness;
    await shutdown;
    expect(events).toEqual(["initializing", "initialized", "disconnected"]);
    await expect(c.post("second", "thread", "must not send")).rejects.toBe(failure);
    expect(second.outbox).toHaveLength(0);
  });

  it("rejects a Chat with no adapters", () => {
    expect(() => new Chat({ userName: "ready-bot", adapters: {} })).toThrow(ConfigurationError);
  });

  it("post() sends to a thread without materializing a Thread first", async () => {
    await chat.post("memory", "thread-9", { text: "direct", fallbackText: "direct" });
    expect(adapter.outbox).toHaveLength(1);
    expect(adapter.outbox[0]).toMatchObject({ threadId: "thread-9", text: "direct" });
    await expect(chat.post("missing", "thread-9", "nope")).rejects.toThrow(
      'no adapter registered under name "missing"',
    );
  });

  it("rejects an unknown default adapter before initialization", () => {
    expect(
      () =>
        new Chat({
          userName: "ready-bot",
          adapters: { memory: createMemoryAdapter() },
          defaultAdapter: "missing",
        }),
    ).toThrow('no adapter registered under name "missing"');
  });

  it("rejects inherited object properties as adapter names", () => {
    expect(
      () =>
        new Chat({
          userName: "ready-bot",
          adapters: { memory: createMemoryAdapter() },
          defaultAdapter: "toString",
        }),
    ).toThrow('no adapter registered under name "toString"');
    expect(() => chat.thread("constructor", "thread-1")).toThrow(
      'no adapter registered under name "constructor"',
    );
  });

  it("waits for adapter initialization before posting through thread()", async () => {
    let finishInitialization!: () => void;
    const initialization = new Promise<void>((resolve) => {
      finishInitialization = resolve;
    });
    const slowAdapter = createMemoryAdapter({ name: "slow" });
    slowAdapter.initialize = async () => initialization;
    const c = new Chat({ userName: "ready-bot", adapters: { slow: slowAdapter } });

    const posting = c.thread("slow", "thread-1").post("queued");
    await Promise.resolve();
    expect(slowAdapter.outbox).toHaveLength(0);

    finishInitialization();
    await expect(posting).resolves.toMatchObject({ threadId: "thread-1" });
    expect(slowAdapter.lastSent?.text).toBe("queued");
  });

  it("snapshots the adapter map", async () => {
    const adapters = { memory: createMemoryAdapter() };
    const c = new Chat({ userName: "ready-bot", adapters });
    delete (adapters as Partial<typeof adapters>).memory;
    await expect(c.whenReady()).resolves.toBeUndefined();
    await expect(c.openThread("person@example.test")).resolves.toBeDefined();
  });

  it("openThread + post(Card(...)) round-trip", async () => {
    const thread = await chat.openThread("alice@example.com");
    await thread.post(Card({ title: "Hi", children: [Text("body")] }));
    expect(adapter.lastSent?.card?.title).toBe("Hi");
  });

  it("exposes subscription and key-value state through a thread", async () => {
    const thread = await chat.openThread("alice@example.com");
    await thread.subscribe();
    await expect(thread.isSubscribed()).resolves.toBe(true);
    await thread.set("document", { id: "d1" });
    await expect(thread.get("document")).resolves.toEqual({ id: "d1" });
    await thread.delete("document");
    await expect(thread.get("document")).resolves.toBeUndefined();
    await thread.unsubscribe();
    await expect(thread.isSubscribed()).resolves.toBe(false);
  });

  it("post accepts { card, fallbackText }", async () => {
    const thread = await chat.openThread("alice@example.com");
    await thread.post({
      card: Card({ title: "Order", children: [Text("Confirmed")] }),
      fallbackText: "Order confirmed",
    });
    expect(adapter.lastSent?.card?.title).toBe("Order");
    expect(adapter.lastSent?.fallbackText).toBe("Order confirmed");
  });

  it("isolates key-value data when adapters share a thread id", async () => {
    const first = createMemoryAdapter({ name: "first" });
    const second = createMemoryAdapter({ name: "second" });
    const c = new Chat({ userName: "bot", adapters: { first, second } });
    const a = c.thread("first", "shared");
    const b = c.thread("second", "shared");
    await a.set("document", "first-document");
    await expect(b.get("document")).resolves.toBeUndefined();
    await b.set("document", "second-document");
    await a.delete("document");
    await expect(b.get("document")).resolves.toBe("second-document");
    await expect(a.get("document")).resolves.toBeUndefined();
  });

  it("rejects duplicate adapter identities before initialization", () => {
    expect(() => new Chat({ userName: "bot", adapters: {
      first: createMemoryAdapter(), second: createMemoryAdapter(),
    } })).toThrow("unique names");
  });

  it("processAction fires onAction handlers", async () => {
    const seen: string[] = [];
    chat.onAction(async (_, action) => {
      seen.push(action.actionId);
    });
    await adapter.receiveAction({ threadId: "t1", actionId: "approve" });
    expect(seen).toEqual(["approve"]);
  });

  it("falls back to onFallback when nothing else matches", async () => {
    const seen: string[] = [];
    chat.onFallback(async (_, m) => {
      seen.push(m.text);
    });
    await adapter.receive({ text: "untargeted", isMention: false });
    expect(seen).toEqual(["untargeted"]);
  });

  it("disconnect() runs adapter.disconnect on adapters that implement it", async () => {
    let disconnected = false;
    const a = createMemoryAdapter({ name: "m2" });
    (a as unknown as { disconnect: () => Promise<void> }).disconnect = async () => {
      disconnected = true;
    };
    const c = new Chat({
      userName: "x",
      adapters: { m2: a },
      state: new MemoryStateAdapter(),
    });
    await c.disconnect();
    expect(disconnected).toBe(true);
  });

  it("disconnects the remaining adapters after a synchronous teardown failure", async () => {
    const first = createMemoryAdapter({ name: "first" });
    const second = createMemoryAdapter({ name: "second" });
    const failure = new Error("teardown failed");
    Object.assign(first, { disconnect: () => { throw failure; } });
    let disconnected = false;
    Object.assign(second, { disconnect: () => { disconnected = true; } });
    const c = new Chat({ userName: "bot", adapters: { first, second } });

    await expect(c.disconnect()).rejects.toBe(failure);
    expect(disconnected).toBe(true);
  });
});
