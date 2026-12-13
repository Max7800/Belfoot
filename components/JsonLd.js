import { createElement } from "react";

export default function JsonLd({ value }) {
  if (!value) return null;
  return createElement("script", {
    type: "application/ld+json",
    dangerouslySetInnerHTML: { __html: JSON.stringify(value).replace(/</g, "\\u003c") },
  });
}
