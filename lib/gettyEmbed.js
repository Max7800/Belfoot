const VIEWER = "https://embed.gettyimages.com";
const ASSET = /^\d{1,20}$/;
const TOKEN = /^[\w+-]{1,128}={0,2}$/;
const DOMAIN = /^[a-z]{2,3}(?:\.[a-z]{2})?$/;

function dimension(value) {
  const number = /^\d{2,4}(?:px)?$/.test(value || "") ? Number.parseInt(value, 10) : 0;
  return number >= 100 && number <= 2400 ? String(number) : "";
}

function viewerLink(asset, fields) {
  const { et, sig, tld, caption, ver, viewMoreLink } = fields;
  if (!ASSET.test(asset || "") || !TOKEN.test(et || "") || !TOKEN.test(sig || "")) return null;
  const query = new URLSearchParams({ et });
  if (DOMAIN.test(tld || "")) query.set("tld", tld);
  if (viewMoreLink === "on") query.set("viewMoreLink", viewMoreLink);
  query.set("sig", sig);
  if (caption === "true" || caption === "false") query.set("caption", caption);
  if (ver === "2") query.set("ver", ver);
  return {
    kind: "getty",
    label: "Getty Images",
    original: `https://www.gettyimages.com/detail/${asset}`,
    embed: `${VIEWER}/embed/${asset}?${query}`,
  };
}

export function gettyViewer(url) {
  if (url?.origin !== VIEWER) return null;
  const asset = /^\/embed\/(\d{1,20})\/?$/.exec(url.pathname)?.[1];
  if (!asset) return null;
  // The official widget interpolates its signature into the URL without escaping '+'.
  const params = new URLSearchParams(url.search.replaceAll("+", "%2B"));
  return viewerLink(asset, Object.fromEntries(params));
}

export function gettyEmbedInput(input) {
  if (typeof input !== "string" || input.length > 6000) return null;
  const widget = /\bgie\.widgets\.load\(\s*\{([^{}]*)\}\s*\)/.exec(input)?.[1];
  if (widget) {
    const fields = Object.fromEntries(Array.from(widget.matchAll(
      /(?:^|,)\s*(id|sig|w|h|items|tld|caption)\s*:\s*(?:"([^"]*)"|'([^']*)'|(true|false))\s*(?=,|$)/g,
    ), ([, key, double, single, literal]) => [key, double ?? single ?? literal]));
    const link = viewerLink(fields.items, { ...fields, et: fields.id, ver: "2" });
    return link && { url: link.embed, width: dimension(fields.w), height: dimension(fields.h) };
  }
  const iframe = /<iframe\s+([^>]*)>/i.exec(input)?.[1];
  if (!iframe) return null;
  const attr = (name) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(iframe)?.slice(1).find((value) => value !== undefined);
  try {
    const url = new URL(attr("src")?.replaceAll("&amp;", "&").replace(/^\/\//, "https://"));
    if (url.username || url.password) return null;
    const link = gettyViewer(url);
    return link && { url: link.embed, width: dimension(attr("width")), height: dimension(attr("height")) };
  } catch {
    return null;
  }
}

export function gettyDimensions(attributes) {
  const width = dimension(attributes.width);
  const height = dimension(attributes.height);
  return width && height ? { width, height } : {};
}
