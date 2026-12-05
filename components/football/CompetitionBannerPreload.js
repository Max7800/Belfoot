"use client";

import { preload } from "react-dom";

// L'adresse issue de la base arrive dans le flux HTML avant le chargement du composant de page.
export default function CompetitionBannerPreload({ href }) {
  if (href) preload(href, { as: "image", fetchPriority: "high" });
  return null;
}
