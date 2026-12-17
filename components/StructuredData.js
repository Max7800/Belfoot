import { createElement } from "react";

export default function StructuredData({ value }) {
  return createElement("script", {
    type: "application/ld+json",
    dangerouslySetInnerHTML: { __html: JSON.stringify(value).replace(/</g, "\\u003c") },
  });
}
