import { ImageResponse } from "next/og";
import { imageFonts } from "./_fonts";

// Icône d'écran d'accueil et logo donné aux moteurs, d'après app/icon.svg.
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default async function AppleIcon() {
  return new ImageResponse(
    <div style={{ fontFamily: "Liberation", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0f172a", color: "#ffffff" }}>
      <div style={{ display: "flex", fontSize: 330, fontWeight: 700, lineHeight: 1 }}>B</div>
      <div style={{ display: "flex", marginTop: 6 }}>
        {["#000000", "#facc15", "#ef4444"].map((color) => <div key={color} style={{ width: 90, height: 34, background: color }} />)}
      </div>
    </div>, { ...size, fonts: await imageFonts() });
}
