import { describe, expect, it, vi } from "vitest";
import { articleCoverFormat, articleMediaAttributes, articleMediaFromInput, articleMediaLink, editorialCoverRatio, mediaFocal, readArticleMediaAttributes } from "@/lib/articleMedia";

vi.mock("server-only", () => ({}));
const { sanitizeRichHtml } = await import("@/lib/sanitizeRichHtml");

describe("médias rédactionnels", () => {
  it("ne conserve que les identifiants des plateformes autorisées", () => {
    expect(articleMediaLink("https://youtu.be/7cjVj1ZyzyE?feature=shared")?.embed).toBe("https://www.youtube-nocookie.com/embed/7cjVj1ZyzyE");
    expect(articleMediaLink("https://www.instagram.com/reel/C09WWxx/?igsh=abc")?.embed).toBe("https://www.instagram.com/reel/C09WWxx/embed/");
    expect(articleMediaLink("https://x.com/club/status/123456?s=20")?.embed).toBe("https://platform.twitter.com/embed/Tweet.html?id=123456&dnt=true");
    expect(articleMediaLink("https://x.com.example.org/club/status/123456")).toBeNull();
    expect(articleMediaLink("https://x.com@evil.example/club/status/123456")).toBeNull();
    expect(articleMediaLink("javascript:alert(1)", "image")).toBeNull();
    expect(articleMediaLink("//evil.example/x.webp", "image")).toBeNull();
  });

  it("garde les légendes, crédits, alt, source et dimensions sans script ni iframe arbitraire", () => {
    const input = '<figure data-belfoot-media="1" data-media-url="https://youtu.be/7cjVj1ZyzyE" data-media-caption="L’action" data-media-credit="Club" data-media-source="Chaîne officielle" data-media-size="small" data-media-align="right" onclick="alert(1)"><script>alert(1)</script><iframe src="https://evil.example"></iframe></figure>';
    expect(sanitizeRichHtml(input)).toMatch(/data-media-url="https:\/\/www.youtube.com\/watch\?v=7cjVj1ZyzyE"/);
    expect(sanitizeRichHtml(input)).toContain('data-media-size="small"');
    expect(sanitizeRichHtml(input)).toContain('data-media-caption="L’action"');
    expect(sanitizeRichHtml(input)).not.toMatch(/script|iframe|onclick|evil/);
    const attrs = articleMediaAttributes({ url: "https://photo.example/image.jpg", kind: "image", alt: "Portrait", size: "zz" });
    expect(readArticleMediaAttributes(attrs)).toMatchObject({ kind: "image", alt: "Portrait", size: "full", align: "center" });
    expect(mediaFocal({ x: -12, y: 120 })).toBe("0% 100%");
    expect(articleCoverFormat(undefined, "banner")).toBe("banner");
    expect(articleCoverFormat("original", "banner")).toBe("original");
  });

  it("utilise le ratio réel, y compris les anciens panoramas et les photos", () => {
    expect(editorialCoverRatio(1500, 600)).toBe(2.5);
    expect(editorialCoverRatio(1600, 640)).toBe(2.5);
    expect(editorialCoverRatio(780, 311)).toBe(2.5); // arrondi de l'optimiseur
    expect(editorialCoverRatio(1600, 533)).toBeCloseTo(3, 2);
    expect(editorialCoverRatio(1600, 900)).toBeCloseTo(16 / 9);
    expect(editorialCoverRatio(800, 600)).toBeCloseTo(4 / 3);
    expect(editorialCoverRatio(0, 0)).toBe(2.5);
    expect(editorialCoverRatio(null, null)).toBe(2.5);
  });

  it("convertit le code officiel Getty en lecteur et conserve les proportions après assainissement", () => {
    const widget = `<a id="GettyToken"></a>
      <script>window.gie(function() { gie.widgets.load({
        id: 'GettyToken', sig: 'Example+Signature=', w: '594px', h: '396px',
        items: '1483115121', caption: true, tld: 'com', is360: false
      }); });</script><script src="//embed-cdn.gettyimages.com/widgets.js"></script>`;
    const media = articleMediaFromInput(widget);
    expect(media).toMatchObject({
      kind: "getty", width: "594", height: "396",
      original: "https://www.gettyimages.com/detail/1483115121",
      embed: "https://embed.gettyimages.com/embed/1483115121?et=GettyToken&tld=com&sig=Example%2BSignature%3D&caption=true&ver=2",
    });
    const attributes = articleMediaAttributes({ ...media, caption: "Légende" });
    expect(readArticleMediaAttributes(attributes)).toMatchObject({ ...media, caption: "Légende" });
    const figure = `<figure ${Object.entries(attributes).map(([name, value]) => `${name}="${value}"`).join(" ")}></figure>`;
    expect(sanitizeRichHtml(figure + widget)).toMatch(/data-media-width="594" data-media-height="396"/);
    expect(sanitizeRichHtml(figure + widget)).not.toMatch(/<script|<iframe|widgets\.load/);
  });

  it("accepte un iframe Getty officiel et écarte les sources arbitraires", () => {
    const html = '<iframe src="//embed.gettyimages.com/embed/1483115121?et=GettyToken&amp;sig=Signature=" width="594" height="396" onload="evil()"></iframe>';
    expect(articleMediaFromInput(html)).toMatchObject({ kind: "getty", width: "594", height: "396" });
    expect(articleMediaFromInput(html.replace("embed.gettyimages.com", "embed.gettyimages.com.example.org"))).toBeNull();
    expect(articleMediaFromInput("https://www.gettyimages.com/detail/1483115121")).toBeNull();
    expect(articleMediaFromInput("https://embed.gettyimages.com/embed/1483115121?et=token")).toBeNull();
    expect(articleMediaFromInput("<script>alert(1)</script>")).toBeNull();
  });
});
