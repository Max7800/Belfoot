"use client";

import Image from "next/image";
import { useState } from "react";
import { homeCoverObjectFit, mediaFocal } from "@/lib/articleMedia";

function coverSource(value) {
  if (typeof value !== "string") return null;
  if (value.startsWith("/") && !value.startsWith("//")) return { src: value, optimized: true };
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    return { src: url.href, optimized: url.origin === project.origin && url.pathname.startsWith("/storage/v1/object/public/") && !url.search };
  } catch {
    return null;
  }
}

export default function HomeCarouselCover({ src, focal, fit, priority = false, preview = false }) {
  const image = coverSource(src);
  const [dimensions, setDimensions] = useState(null);
  const ratio = dimensions && dimensions.src === src ? dimensions.ratio : null;
  const crop = homeCoverObjectFit(fit, ratio) === "cover";
  return (
    <div className="relative aspect-[2.25] overflow-hidden bg-[#152b23] sm:aspect-[2.45] lg:aspect-[2.65]">
      {image ? <Image src={image.src} alt="" fill sizes={preview ? "(max-width: 639px) 100vw, 450px" : "(max-width: 1023px) calc(100vw - 32px), 780px"}
        className={crop ? "object-cover lg:object-[center_33%] motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.025]" : "object-contain"}
        unoptimized={preview || !image.optimized} loading={preview ? "lazy" : "eager"} fetchPriority={preview ? undefined : priority ? "high" : "low"}
        style={crop && focal ? { objectPosition: mediaFocal(focal) } : undefined}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          if (naturalHeight > 0) setDimensions({ src, ratio: naturalWidth / naturalHeight });
        }} />
        : <div aria-hidden className="absolute inset-0 bg-[repeating-linear-gradient(90deg,transparent_0%,transparent_10%,rgba(255,255,255,.035)_10%,rgba(255,255,255,.035)_20%)]">
          <div className="absolute inset-[12%] border border-white/35" />
          <div className="absolute inset-y-[12%] left-1/2 border-l border-white/35" />
          <div className="absolute left-1/2 top-1/2 aspect-square h-[37%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/35" />
          <div className="absolute inset-y-[28%] left-[12%] w-[13%] border border-l-0 border-white/35" />
          <div className="absolute inset-y-[28%] right-[12%] w-[13%] border border-r-0 border-white/35" />
        </div>}
    </div>
  );
}
