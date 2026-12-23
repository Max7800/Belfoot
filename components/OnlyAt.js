"use client";
import { usePathname } from "next/navigation";

// Fil d'Ariane d'une rubrique, préparé par son layout : absent des pages en dessous, qui ont le leur.
export default function OnlyAt({ path, children }) {
  return usePathname()?.replace(/\/+$/, "") === path ? children : null;
}
