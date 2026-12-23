import { ImageResponse } from "next/og";
import { imageFonts } from "./_fonts";

// Aperçu de partage des pages sans image à elles (WhatsApp, Facebook, X…). Créé une fois,
// à la compilation.
export const alt = "Belfoot, le foot belge et les Belges partout dans le monde";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ShareImage() {
  return new ImageResponse(
    <div style={{ fontFamily: "Liberation", width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: 80, background: "#0f172a", color: "#ffffff" }}>
      <div style={{ display: "flex", fontSize: 150, fontWeight: 700, letterSpacing: -6, lineHeight: 1 }}>Belfoot</div>
      <div style={{ display: "flex", fontSize: 44, marginTop: 24, color: "#cbd5e1" }}>Le foot belge, et les Belges partout dans le monde</div>
      <div style={{ display: "flex", marginTop: 56 }}>
        {["#000000", "#facc15", "#ef4444"].map((color) => <div key={color} style={{ width: 150, height: 16, background: color }} />)}
      </div>
    </div>, { ...size, fonts: await imageFonts() });
}
