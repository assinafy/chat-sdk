import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import {
  verifyWebhookSignature,
  isValidWebhookSignature,
  verifyStandardWebhook,
} from "../../src/adapters/webhook.js";
import { WebhookSignatureError } from "../../src/client/errors.js";

function sign(secret: string, payload: string, encoding: "hex" | "base64" = "hex"): string {
  return createHmac("sha256", secret).update(payload).digest(encoding);
}

describe("verifyWebhookSignature", () => {
  const secret = "shh";
  const body = `{"event":"signed","document_id":"d-1"}`;

  it("accepts a valid signature", () => {
    const sig = sign(secret, body);
    expect(verifyWebhookSignature({ secret, body, signature: sig })).toBe(true);
  });

  it("rejects a tampered body", () => {
    const sig = sign(secret, body);
    expect(() =>
      verifyWebhookSignature({ secret, body: body + "tampered", signature: sig }),
    ).toThrow(WebhookSignatureError);
  });

  it("rejects with the wrong secret", () => {
    const sig = sign(secret, body);
    expect(() =>
      verifyWebhookSignature({ secret: "other", body, signature: sig }),
    ).toThrow(WebhookSignatureError);
  });

  it("supports the Slack/Stripe-style `${timestamp}.${body}` payload", () => {
    const ts = Math.floor(Date.now() / 1000);
    const payload = `${ts}.${body}`;
    const sig = sign(secret, payload);
    expect(
      verifyWebhookSignature({ secret, body, signature: `v0=${sig}`, timestamp: ts }),
    ).toBe(true);
  });

  it("rejects timestamps outside the tolerance window", () => {
    const ts = Math.floor(Date.now() / 1000) - 3600; // an hour ago
    const sig = sign(secret, `${ts}.${body}`);
    expect(() =>
      verifyWebhookSignature({ secret, body, signature: sig, timestamp: ts, toleranceSeconds: 300 }),
    ).toThrow(/tolerance/);
  });

  it("rejects invalid timestamp tolerances instead of disabling replay protection", () => {
    const ts = Math.floor(Date.now() / 1000) - 3600;
    const sig = sign(secret, `${ts}.${body}`);
    expect(() =>
      verifyWebhookSignature({
        secret,
        body,
        signature: sig,
        timestamp: ts,
        toleranceSeconds: Number.NaN,
      }),
    ).toThrow(/tolerance/);
  });

  it("accepts a base64-encoded signature when configured", () => {
    const sig = sign(secret, body, "base64");
    expect(
      verifyWebhookSignature({ secret, body, signature: sig, encoding: "base64" }),
    ).toBe(true);
  });

  it("rejects trailing junk instead of accepting a partially decoded digest", () => {
    const hex = sign(secret, body);
    const base64 = sign(secret, body, "base64");

    expect(() =>
      verifyWebhookSignature({ secret, body, signature: `${hex}zz` }),
    ).toThrow(WebhookSignatureError);
    expect(() =>
      verifyWebhookSignature({ secret, body, signature: `${base64}!!`, encoding: "base64" }),
    ).toThrow(WebhookSignatureError);
  });

  it("isValidWebhookSignature returns boolean instead of throwing", () => {
    const sig = sign(secret, body);
    expect(isValidWebhookSignature({ secret, body, signature: sig })).toBe(true);
    expect(
      isValidWebhookSignature({ secret, body: "altered", signature: sig }),
    ).toBe(false);
  });

  it("supports an empty Uint8Array body", () => {
    const empty = new Uint8Array(0);
    const sig = sign(secret, "");
    expect(verifyWebhookSignature({ secret, body: empty, signature: sig })).toBe(true);
  });

  it("fails closed when the secret is missing or empty", () => {
    const sig = sign("", body);
    expect(() => verifyWebhookSignature({ secret: "", body, signature: sig })).toThrow(
      WebhookSignatureError,
    );
    expect(isValidWebhookSignature({ secret: "", body, signature: sig })).toBe(false);
  });

  it("verifies a binary body with a timestamp without corrupting non-UTF-8 bytes", () => {
    const ts = Math.floor(Date.now() / 1000);
    const raw = new Uint8Array([0xff, 0x00, 0xfe, 0x80]); // invalid UTF-8
    const prefix = new TextEncoder().encode(`${ts}.`);
    const payload = new Uint8Array(prefix.length + raw.length);
    payload.set(prefix, 0);
    payload.set(raw, prefix.length);
    const sig = createHmac("sha256", secret).update(payload).digest("hex");
    expect(verifyWebhookSignature({ secret, body: raw, signature: sig, timestamp: ts })).toBe(true);
  });
});

describe("verifyStandardWebhook", () => {
  const key = Buffer.from("assinafy-test-signing-key-32byte");
  const secret = `whsec_${key.toString("base64")}`;
  const id = "9f86d081884c7d659a2feaa0c55ad015";
  const body = `{"event":"document_ready","account_id":"acct"}`;
  const now = () => String(Math.floor(Date.now() / 1000));
  const sign = (timestamp: string, content = body) =>
    `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${content}`).digest("base64")}`;

  it("accepts a matching v1 entry among several, for string and byte bodies", () => {
    const timestamp = now();
    const signature = `v1,AAAA v2,${sign(timestamp).slice(3)} ${sign(timestamp)}`;
    expect(verifyStandardWebhook({ secret, id, timestamp, body, signature })).toBe(true);
    expect(verifyStandardWebhook({
      secret, id, timestamp: Number(timestamp), body: new TextEncoder().encode(body), signature,
    })).toBe(true);
  });

  it("rejects tampering, a rotated secret, replays and malformed input", () => {
    const timestamp = now();
    const signature = sign(timestamp);
    const other = `whsec_${Buffer.from("another-key").toString("base64")}`;
    const stale = String(Number(timestamp) - 301);
    const cases = [
      { secret, id, timestamp, body: `${body} `, signature },
      { secret: other, id, timestamp, body, signature },
      { secret, id: "other", timestamp, body, signature },
      { secret, id, timestamp: stale, body, signature: sign(stale) },
      { secret, id, timestamp: "", body, signature },
      { secret, id: "", timestamp, body, signature },
      { secret: "", id, timestamp, body, signature },
      { secret: "whsec_", id, timestamp, body, signature },
      { secret, id, timestamp, body, signature: "v1," },
      { secret, id, timestamp, body, signature: undefined as never },
      { secret, id, timestamp, body, signature: `${signature}!!` },
      { secret, id, timestamp, body, signature: `${signature},junk` },
      { secret: `${secret}!!`, id, timestamp, body, signature },
      { secret, id, timestamp, body, signature, toleranceSeconds: -1 },
    ];
    for (const options of cases) {
      expect(() => verifyStandardWebhook(options)).toThrow(WebhookSignatureError);
    }
  });

  it("skips a malformed signature entry when another v1 entry matches", () => {
    const timestamp = now();
    expect(verifyStandardWebhook({
      secret, id, timestamp, body, signature: `v1,!! ${sign(timestamp)}`,
    })).toBe(true);
  });
});

describe("Standard Webhooks version and clock checks", () => {
  const secret = `whsec_${Buffer.from("standard-webhook-key").toString("base64")}`;
  const delivery = (offset: number, version = "v1") => {
    const timestamp = Math.floor(Date.now() / 1000) + offset;
    const digest = createHmac("sha256", "standard-webhook-key").update(`msg.${timestamp}.{}`).digest("base64");
    return { secret, id: "msg", timestamp, body: "{}", signature: `${version},${digest}` };
  };

  it("accepts only v1 signatures inside the window in both directions", () => {
    expect(verifyStandardWebhook(delivery(0))).toBe(true);
    expect(() => verifyStandardWebhook(delivery(0, "v2"))).toThrow(WebhookSignatureError);
    expect(() => verifyStandardWebhook(delivery(3600))).toThrow(/tolerance/);
  });
});
