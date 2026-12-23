"use client";
import { createContext, useContext } from "react";

// Les fiches se remplissent dans le navigateur. En attendant, elles montrent l'essentiel
// déjà lu par le serveur (nom, club, compétition) : le visiteur n'attend plus devant une
// page vide, et un moteur de recherche y trouve un titre et des liens.
const Content = createContext(null);

export function FirstPaintProvider({ content, children }) {
  return <Content.Provider value={content}>{children}</Content.Provider>;
}

export default function FirstPaint({ fallback = <p className="text-muted">Chargement…</p> }) {
  return useContext(Content) ?? fallback;
}
