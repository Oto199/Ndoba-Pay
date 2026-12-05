/** Courier "delivery photos" rendered as SVG (demo stand-ins for real photos). Kinds: ok, damaged, wrong_item. */
export type PhotoKind = "ok" | "damaged" | "wrong_item";

export function deliveryPhotoSvg(kind: PhotoKind, emoji: string, label: string): string {
  const box =
    kind === "damaged"
      ? `<path d="M150 200 L330 170 L360 330 L170 370 Z" fill="#a16207" stroke="#422006" stroke-width="4"/>
         <path d="M150 200 L230 150 L410 130 L330 170 Z" fill="#ca8a04" stroke="#422006" stroke-width="4"/>
         <path d="M330 170 L410 130 L440 280 L360 330 Z" fill="#854d0e" stroke="#422006" stroke-width="4"/>
         <path d="M200 230 L240 260 L215 290 L260 330" stroke="#1c1917" stroke-width="6" fill="none"/>
         <path d="M300 200 L320 240 L290 270" stroke="#1c1917" stroke-width="5" fill="none"/>
         <circle cx="270" cy="345" r="26" fill="#1e3a8a" opacity="0.55"/>
         <text x="250" y="300" font-size="64" transform="rotate(-25 250 300)">${emoji}</text>
         <path d="M235 270 l40 35 M275 270 l-40 35" stroke="#dc2626" stroke-width="7"/>
         <text x="60" y="80" font-family="Arial" font-size="22" fill="#fecaca">CRUSHED BOX · WATER DAMAGE · ITEM CRACKED</text>`
      : `<rect x="160" y="170" width="200" height="170" fill="#ca8a04" stroke="#422006" stroke-width="4"/>
         <path d="M160 170 L220 130 L420 130 L360 170 Z" fill="#eab308" stroke="#422006" stroke-width="4"/>
         <path d="M360 170 L420 130 L420 300 L360 340 Z" fill="#a16207" stroke="#422006" stroke-width="4"/>
         <rect x="245" y="170" width="30" height="170" fill="#fde68a" opacity="0.8"/>
         <text x="215" y="285" font-size="72">${kind === "wrong_item" ? "🧸" : emoji}</text>
         <text x="60" y="80" font-family="Arial" font-size="22" fill="#d9f99d">${kind === "wrong_item" ? "PACKAGE INTACT · CONTENTS: PLUSH TOY" : "PACKAGE INTACT · SEAL UNBROKEN"}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="420" viewBox="0 0 520 420">
  <rect width="520" height="420" fill="#1f2937"/>
  <rect x="0" y="340" width="520" height="80" fill="#374151"/>
  ${box}
  <text x="60" y="400" font-family="Arial" font-size="18" fill="#e5e7eb">Courier photo · ${label}</text>
</svg>`;
}
