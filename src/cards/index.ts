/**
 * Card primitives + builders + renderers, re-exported in a flat namespace.
 *
 * `Card`, `LinkButton`, `DocumentPreview`, and `SignerStatus` are deliberately
 * exposed as **both** a type (the object shape) and a value (a builder
 * function). TypeScript keeps type and value namespaces separate, so the
 * merged declarations below let callers write either `import { Card }`
 * (the builder) or `import type { Card }` (the type) and get what they expect.
 */

export type * from "./types.js";
export { isCard } from "./types.js";

export {
  Card,
  LinkButton,
  DocumentPreview,
  SignerStatus,
  Text,
  CardText,
  Heading,
  Divider,
  Section,
  Fields,
  Button,
  Actions,
  Image,
  Table,
  Select,
  RadioSelect,
  Option,
  Children,
  card,
  text,
  heading,
  divider,
  section,
  fields,
  linkButton,
  button,
  actions,
  image,
  table,
  select,
  radioSelect,
  option,
  documentPreview,
  signerStatus,
  children,
} from "./builders.js";

// Renderers.
export { renderText, renderMarkdown, renderHtml } from "./render.js";
