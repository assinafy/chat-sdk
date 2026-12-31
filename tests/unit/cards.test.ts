import { describe, it, expect } from "vitest";
import {
  Card,
  Text,
  Heading,
  Divider,
  LinkButton,
  Button,
  Fields,
  Actions,
  Image,
  Section,
  Table,
  Select,
  RadioSelect,
  DocumentPreview,
  SignerStatus,
  Children,
  renderText,
  renderMarkdown,
  renderHtml,
} from "../../src/cards/index.js";

describe("capitalized card builders", () => {
  it("builds a card with mixed children", () => {
    const message = Card({
      title: "Hello",
      subtitle: "world",
      children: Children(
        Heading(2, "Title"),
        Text("body"),
        Divider(),
        Section({ label: "Group", children: [Text("inside")] }),
        Fields([{ label: "Status", value: "pending" }]),
        Actions([
          LinkButton({ label: "Open", url: "https://example.com" }),
          Button({ id: "cancel", label: "Cancel", style: "danger" }),
        ]),
        Table({ headers: ["A", "B"], rows: [["1", "2"]] }),
        Select({ id: "sel", label: "Choose", options: [{ label: "A", value: "a" }] }),
        RadioSelect({ id: "rad", options: [{ label: "B", value: "b" }] }),
        DocumentPreview({ documentId: "d1", name: "Contract.pdf", status: "pending_signature" }),
        SignerStatus([{ name: "Alice", email: "a@x", completed: false }]),
      ),
    });
    expect(message.type).toBe("card");
    expect(message.children).toHaveLength(11);
  });

  it("Children() filters out falsy values", () => {
    const out = Children(Text("a"), null, false, undefined, Text("b"));
    expect(out.map((c) => (c as { type: string }).type)).toEqual(["text", "text"]);
  });

  it("lowercase aliases remain available", async () => {
    const { card, text } = await import("../../src/cards/index.js");
    const c = card({ children: [text("hi")] });
    expect(c.type).toBe("card");
  });
});

describe("renderers", () => {
  const sample = Card({
    title: "Doc",
    subtitle: "for signature",
    children: [
      Heading(2, "Contract.pdf"),
      Text("Please sign."),
      Divider(),
      Actions([LinkButton({ label: "Sign", url: "https://example.com/sign" })]),
      SignerStatus([
        { name: "Alice", email: "a@x", completed: true },
        { name: "Bob", email: "b@x", completed: false },
      ]),
    ],
  });

  it("renders plain text", () => {
    const out = renderText(sample);
    expect(out).toContain("DOC");
    expect(out).toContain("for signature");
    expect(out).toContain("Please sign.");
    expect(out).toContain("Sign: https://example.com/sign");
    expect(out).toContain("[x] Alice <a@x>");
    expect(out).toContain("[ ] Bob <b@x>");
  });

  it("escapes text marked as plain in Markdown and leaves other text as written", () => {
    const content = "[open](https://example.test)";
    expect(renderMarkdown(Card({ children: [Text(content)] }))).toBe(content);
    expect(renderMarkdown(Card({ children: [Text(content, { markdown: false })] })))
      .toBe("\\[open\\](https://example.test)");
  });

  it("renders markdown", () => {
    const out = renderMarkdown(sample);
    expect(out).toContain("## Doc");
    expect(out).toContain("[Sign](https://example.com/sign)");
    expect(out).toContain("- [x] Alice \\<a@x\\>");
  });

  it("renders html with escaping", () => {
    const xss = Card({ children: [Text("<script>")] });
    const out = renderHtml(xss);
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain("<script>");
  });

  it("maps runtime-invalid heading levels to a fixed tag", () => {
    const out = renderHtml({
      type: "card",
      children: [{ type: "heading", level: '1><b data-marker="x">x</b><h1' as never, content: "safe" }],
    });

    expect(out).toContain("<h3>safe</h3>");
    expect(out).not.toContain("data-marker");
  });

  it("neutralizes dangerous URL schemes in html href/src (XSS)", () => {
    const dangerous = Card({
      children: [
        Actions([LinkButton({ label: "x", url: "javascript:alert(1)" })]),
        LinkButton({ label: "y", url: "JaVaScRiPt:alert(2)" }),
        DocumentPreview({
          documentId: "d",
          name: "n",
          status: "pending_signature",
          thumbnailUrl: "data:text/html,<script>",
          signingUrl: "https://ok.example/sign",
        }),
      ],
    });
    const out = renderHtml(dangerous);
    const markdown = renderMarkdown(dangerous);
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("data:text/html");
    expect(markdown).not.toContain("javascript:");
    expect(markdown).not.toContain("data:text/html");
    expect(out).toContain('href="#"');
    // Legitimate https URLs are preserved.
    expect(out).toContain('href="https://ok.example/sign"');
  });

  it("escapes attribute quotes and strips control characters from URL schemes", () => {
    const out = renderHtml(Card({ children: [
      LinkButton({ label: "x", url: `https://ok.example/?a=1&b="'` }),
      LinkButton({ label: "y", url: "java\tscript:alert(1)" }),
    ] }));
    expect(out).toContain('href="https://ok.example/?a=1&amp;b=&quot;&#39;"');
    expect(out).toContain('href="#"');
    expect(out).not.toContain("script:");
  });

  it("does not let a safe-looking URL inject another Markdown link", () => {
    const markdown = renderMarkdown(
      Card({
        children: [
          LinkButton({
            label: "Open",
            url: "https://safe.example/) [Click](javascript:alert(1",
          }),
        ],
      }),
    );

    expect(markdown).not.toContain("](javascript:");
    expect(markdown).toContain("https://safe.example/%29%20%5BClick%5D%28javascript:alert%281");
  });

  it.each([
    ["javascript&#58;alert(1)", "javascript&amp;#58;alert%281%29"],
    ["javascript&#x3a;alert(1)", "javascript&amp;#x3a;alert%281%29"],
    ["javascript&colon;alert(1)", "javascript&amp;colon;alert%281%29"],
    ["&#106;avascript:alert(1)", "&amp;#106;avascript:alert%281%29"],
    ["https://example.test/?a=1&b=2", "https://example.test/?a=1&amp;b=2"],
  ])("preserves literal ampersands in Markdown URLs: %s", (url, escaped) => {
    const markdown = renderMarkdown(Card({ children: [
      LinkButton({ label: "Open", url }),
      Image({ alt: "Preview", url }),
      DocumentPreview({ documentId: "d1", name: "Document", status: "ready", signingUrl: url }),
    ] }));
    expect(markdown).toContain(`[Open](${escaped})`);
    expect(markdown).toContain(`![Preview](${escaped})`);
    expect(markdown).toContain(`[Open document](${escaped})`);
  });

  it("keeps safe http/https/mailto URLs intact", () => {
    const safe = Card({
      children: [Actions([LinkButton({ label: "mail", url: "mailto:a@example.test" })])],
    });
    expect(renderHtml(safe)).toContain('href="mailto:a@example.test"');
  });

  it("renders tables in markdown", () => {
    const t = Card({
      children: [Table({ headers: ["A", "B"], rows: [["1", "2"]], align: ["left", "right"] })],
    });
    const md = renderMarkdown(t);
    expect(md).toContain("| A | B |");
    expect(md).toContain("| --- | ---: |");
    expect(md).toContain("| 1 | 2 |");
  });

  it("escapes markdown in document, signer, field, option and cell data", () => {
    const link = "[open](https://evil.example)";
    const markdown = renderMarkdown(Card({ children: [
      DocumentPreview({ documentId: "d", name: link, status: `x\`${link}` }),
      SignerStatus([{ name: `!${link}`, email: "a@example.test><img src=x>", completed: false }]),
      Fields([{ label: "Name", value: `<b>${link}</b>` }]),
      Table({ headers: ["Name"], rows: [[link]] }),
      Text("**kept**"),
    ] }));
    expect(markdown).toContain(`Status: \`x${link}\``);
    expect(markdown).not.toMatch(/(?<!\\)<img/);
    const signer = renderMarkdown(Card({ children: [
      SignerStatus([{ name: "Name\r# Title", email: "javascript:alert(1)", completed: true }]),
    ] }));
    expect(signer).toBe("- [x] Name<br># Title \\<javascript:alert(1)\\>");
    expect(markdown).not.toContain("<b>");
    expect(markdown.match(/(?<!\\)\[open\]\(/g)).toHaveLength(1); // inside the status code span
    expect(markdown.match(/\\\[open\\\]\(/g)).toHaveLength(4);
    expect(markdown).toContain("**kept**");
  });

  it("escapes pipes and newlines in markdown table cells", () => {
    const t = Card({
      children: [Table({ headers: ["A|x", "B"], rows: [["line1\nline2", "a | b"]] })],
    });
    const md = renderMarkdown(t);
    expect(md).toContain("| A\\|x | B |");
    expect(md).toContain("| line1<br>line2 | a \\| b |");
  });

  it("renders every card primitive in text, markdown, and HTML", () => {
    const all = Card({
      title: "All elements",
      children: [
        Card({ children: [Text("nested")] }),
        Heading(3, "Heading"),
        Text("Text"),
        Divider(),
        Section({ label: "Section", children: [Text("inside")] }),
        Fields([{ label: "Status", value: "ready" }]),
        LinkButton({ label: "Open", url: "https://example.com" }),
        Button({ id: "approve", label: "Approve", value: "yes" }),
        Actions([Button({ id: "cancel", label: "Cancel" })]),
        Image({ url: "https://example.com/image.png", alt: "Preview" }),
        Table({ headers: ["A", "B", "C"], rows: [["1", "2", "3"]], align: ["left", "center", "right"] }),
        Select({
          id: "select",
          label: "Choose",
          placeholder: "Select one",
          options: [{ label: "One", value: "1" }],
        }),
        RadioSelect({ id: "radio", label: "Pick", options: [{ label: "One", value: "1" }] }),
        DocumentPreview({
          documentId: "d1",
          name: "Contract.pdf",
          status: "pending_signature",
          thumbnailUrl: "https://example.com/thumb.png",
          signingUrl: "https://example.com/sign",
        }),
        SignerStatus([{ name: "Alice", completed: true }]),
      ],
    });

    expect(renderText(all)).toContain("Document: Contract.pdf");
    expect(renderMarkdown(all)).toContain("[Open document](https://example.com/sign)");
    expect(renderHtml(all)).toContain('<option value="" disabled selected>Select one</option>');
    expect(renderHtml(all)).toContain('<button type="button" class="btn btn-primary"');
  });

  it("gives unlabeled controls accessible names", () => {
    const html = renderHtml(
      Card({
        children: [
          Select({
            id: "choice",
            placeholder: "Choose a signer",
            options: [{ label: "One", value: "1" }],
          }),
          RadioSelect({ id: "radio", options: [{ label: "One", value: "1" }] }),
        ],
      }),
    );
    expect(html).toContain('aria-label="Choose a signer"');
    expect(html).toContain('<fieldset aria-label="Options">');
  });
});
