"use client";
import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { readPublicSettings } from "./sharedPublicSettings";

const OLD_NOYAU_SUBTITLE = "Le vote en cours et les dernières discussions.";
const NOYAU_SUBTITLE = "Découvre Belfoot et les discussions de la communauté.";

export const HOME_SECTIONS = [
  { key: "live", label: "Scores en direct", subtitle: "Tous les scores, sans quitter la première page.", action: "Voir tout le direct", max_matches: 8, empty_mode: "upcoming", background_color: "#101a2d", border_color: "#7f1d2d" },
  { key: "watch", label: "Les Belges à suivre aujourd'hui", subtitle: "Les rencontres des joueurs belges suivis à l'étranger.", action: "Voir tous les matchs" },
  { key: "form", label: "En forme", subtitle: "Les Belges qui performent ces dernières semaines.", action: "Voir tous les joueurs" },
  { key: "releve", label: "Le onze de la relève", subtitle: "Les 23 ans et moins qui jouent et marquent, 30 derniers jours.", action: "Voir tous les espoirs" },
  { key: "jpl", label: "Jupiler Pro League", subtitle: "Le championnat belge en un coup d'œil.", action: "Voir la compétition" },
  { key: "leagues", label: "Le tour des Belges", subtitle: "Nos championnats majeurs.", action: "Voir tous les championnats" },
  { key: "noyau", label: "En ce moment dans Le Noyau", subtitle: NOYAU_SUBTITLE, action: "Rejoindre Le Noyau" },
  { key: "news", label: "Dernières actualités", subtitle: "Toute l'actu du foot belge et de ses joueurs.", action: "Voir toutes les actus" },
  { key: "brief", label: "En bref", subtitle: "", action: "" },
  { key: "europe", label: "Les clubs belges en Europe", subtitle: "Les prochains rendez-vous européens des clubs belges.", action: "Tous les matchs", enabled: false },
];

export const HOME_HERO = {
  kicker: "Le football belge, sans frontières",
  title: "Les Belges.\nPartout dans le monde.",
  subtitle: "Le championnat, les Diables et tous les Belges qui font parler d'eux au-delà de nos frontières.",
  primary_label: "Suivre les Belges",
  primary_url: "/belges-a-l-etranger",
  secondary_label: "Voir les compétitions",
  secondary_url: "/competitions",
  image_url: "",
};

export const HOME_COMPETITION_CAROUSEL = {
  competition_ids: [],
  featured_competition_id: "",
};

export const HOME_FORM_SPOTLIGHT = {
  featured_player_id: "",
  note: "",
};

export function normalizeHomeConfig(value = {}) {
  const stored = value.sections || {};
  return {
    hero: { ...HOME_HERO, ...(value.hero || {}) },
    competition_carousel: { ...HOME_COMPETITION_CAROUSEL, ...(value.competition_carousel || {}) },
    form_spotlight: { ...HOME_FORM_SPOTLIGHT, ...(value.form_spotlight || {}) },
    sections: HOME_SECTIONS.map((section, index) => ({
      ...section,
      ...(stored[section.key] || {}),
      ...(section.key === "noyau" && stored.noyau?.subtitle === OLD_NOYAU_SUBTITLE ? { subtitle: NOYAU_SUBTITLE } : {}),
      enabled: stored[section.key]?.enabled ?? section.enabled ?? true,
      order: stored[section.key]?.order ?? index,
    })).sort((a, b) => a.order - b.order),
  };
}

let cache = null;
export function useHomeConfig() {
  const [config, setConfig] = useState(cache || normalizeHomeConfig());
  useEffect(() => {
    readPublicSettings(supabase).then((data) => {
      // ready : l'accueil lit ses matchs une seule fois, avec les bonnes compétitions.
      cache = { ...normalizeHomeConfig(data.home || {}), ready: true };
      setConfig(cache);
    }).catch(() => { setConfig((current) => ({ ...current, ready: true })); });
  }, []);
  return config;
}
