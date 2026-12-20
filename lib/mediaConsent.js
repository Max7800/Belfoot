import { useSyncExternalStore } from "react";

export const MEDIA_PROVIDERS = {
  getty: { label: "Getty Images", purpose: "Photographies", privacy: "https://www.gettyimages.com/company/privacy-policy" },
  youtube: { label: "YouTube", purpose: "Vidéos", privacy: "https://policies.google.com/privacy?hl=fr" },
  x: { label: "X", purpose: "Publications", privacy: "https://x.com/fr/privacy" },
  instagram: { label: "Instagram", purpose: "Publications", privacy: "https://privacycenter.instagram.com/policy/" },
};

const KEY = "belfoot.media-consent.v1";
const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
const listeners = new Set();
let temporaryChoices;

export function readMediaChoices(value, now = Date.now()) {
  let saved;
  try { saved = JSON.parse(value); } catch { return {}; }
  return Object.fromEntries(Object.keys(MEDIA_PROVIDERS).flatMap((kind) => {
    const until = saved?.[kind];
    return Number.isFinite(until) && until > now && until <= now + MAX_AGE ? [[kind, until]] : [];
  }));
}

function currentValue() {
  if (temporaryChoices !== undefined) return temporaryChoices;
  try { return window.localStorage.getItem(KEY) || ""; } catch { return ""; }
}

function notify() {
  for (const listener of listeners) listener();
}

function syncStorage(event) {
  if (event.key === KEY || event.key === null) notify();
}

function subscribe(listener) {
  if (!listeners.size) {
    window.addEventListener("storage", syncStorage);
    window.addEventListener("focus", notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("storage", syncStorage);
      window.removeEventListener("focus", notify);
    }
  };
}

const choicesSnapshot = () => JSON.stringify(readMediaChoices(currentValue()));
const serverValue = () => "{}";

export function useMediaChoices() {
  return JSON.parse(useSyncExternalStore(subscribe, choicesSnapshot, serverValue));
}

export function setMediaChoice(kind, allowed) {
  if (!Object.hasOwn(MEDIA_PROVIDERS, kind)) return;
  const choices = readMediaChoices(currentValue());
  if (allowed) choices[kind] = Date.now() + MAX_AGE;
  else delete choices[kind];
  const value = JSON.stringify(choices);
  try {
    window.localStorage.setItem(KEY, value);
    temporaryChoices = undefined;
  } catch {
    temporaryChoices = value;
  }
  notify();
}
