import { useId } from "react";
import type { StudioLanguage, View } from "./studio-renderer";

// Optical previews only. Dimensions below are normalized drawing units, not a factory specification.
import { dentalDisplayNames, type DentalModel, type DentalIdentity } from "./studio-dental-models";
const AR = /[\u0600-\u06ff]/u;
const sizeFor = (s: string, max: number, width: number) => Math.min(max, width / Math.max(1, Array.from(s).length) / 1.05);
const W = 1000, H = 250;
const tooth = "M 8 38 C -3 9 15 -4 35 4 Q 50 12 65 4 C 85 -4 103 9 92 38 C 86 52 84 77 75 94 Q 67 106 61 85 L 55 62 Q 50 48 45 62 L 39 85 Q 33 106 25 94 C 16 77 14 52 8 38 Z";

export function DentalSign({ model, data, view, lang, thumb = false }: { model: DentalModel; data: DentalIdentity; view: View; lang: StudioLanguage; thumb?: boolean }) {
  // React useId keeps SVG gradients/filters isolated across the live preview and all gallery cards.
  const prefix = "dent-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (s: string) => prefix + "-" + s;
  const url = (s: string) => `url(#${id(s)})`;
  const flat = view === "plat" || thumb, night = view === "nuit" && !thumb;
  const marble = model === "DENT-D01-v1", royal = model === "DENT-D02-v1", black = model === "DENT-D03-v1";
  const board = marble ? "#e6dfd2" : royal ? "#17266a" : black ? "#141416" : "#174a80";
  const metal = marble || black;
  const main = metal ? (night ? "#ffe6a0" : marble ? "#a87519" : "#e5bc5b") : "#f9fcff";
  const secondary = metal ? (marble ? "#7b581a" : "#f3d68a") : "#ffffff";
  const display=dentalDisplayNames(data,lang), long=display.kind==="adapt";
  const frName=display.fr, arName=display.ar;
  const both = !!frName && !!arName, showMark = !!data.logo || data.symbol;
  const titleFr = "CHIRURGIEN-DENTISTE", titleAr = "طبيب الأسنان";
  const nameKind = display.kind;
  const latinFont = marble ? "Georgia, 'Times New Roman', serif" : "Arial, sans-serif";
  function lettering(value: string, x: number, y: number, max: number, width: number, kind: "name" | "title", color = main) {
    if (!value) return null;
    const rtl = AR.test(value), size = kind==="title"&&!rtl?Math.min(max,width/Math.max(1,Array.from(value).length)/.79):sizeFor(value,max,width);
    const common = { x, y, textAnchor: "middle" as const, direction: rtl ? "rtl" as const : "ltr" as const, unicodeBidi: "plaintext" as const, fontSize: size, fontFamily: rtl ? "Arial, 'Noto Sans Arabic', sans-serif" : latinFont, fontWeight: 700, fontStyle: black && !rtl ? "italic" as const : "normal" as const };
    const depth = kind === "name" || royal ? (royal ? 5 : 3) : 2;
    return <g>
      {/* Offsets are separate from the editable foreground. No duplicated accessible name. */}
      <g aria-hidden="true" opacity={night ? .65 : .8}>
        {night && <text {...common} fill={color} filter={url("glow")} stroke={color} strokeWidth="2.6">{value}</text>}
        {Array.from({ length: depth }, (_, k) => <text key={k} {...common} transform={`translate(${(depth-k)*.8} ${(depth-k)*.8})`} fill={marble ? "#6b511e" : royal ? "#8293b3" : "#101b30"}>{value}</text>)}
      </g>
      <text {...common} data-studio-name={kind === "name" ? nameKind : undefined} data-studio-secondary={kind === "title" ? "title" : undefined} fill={metal && kind === "name" && !night ? url("gold") : color}>{value}</text>
    </g>;
  }
  function mark(cx: number, cy: number, scale: number) {
    if (!showMark) return null;
    return <g transform={`translate(${cx-50*scale} ${cy-50*scale}) scale(${scale})`} data-dental-symbol="true">
      {data.logo ? <image data-studio-logo="true" href={data.logo} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid meet"/> : <>
        {night && <path d={tooth} fill={metal ? "#ffcf60" : "#d9f5ff"} filter={url("glow")} opacity=".75"/>}
        <path d={tooth} fill={metal ? url("gold") : "#ffffff"} stroke={metal ? "#d5a347" : royal ? "#9dbde1" : "#cee86b"} strokeWidth="3"/>
        <path d="M26 29 Q49 14 74 29 M35 44 Q50 36 65 44" fill="none" stroke={metal ? "#8c5b1b" : board} strokeWidth="3.5" strokeLinecap="round"/>
        {marble && <path d="M42 58 H58 M44 65 H56 M46 72 H54" stroke="#866226" strokeWidth="2.5" strokeLinecap="round"/>}
      </>}
    </g>;
  }
  const rightMark = !black && showMark;
  const center = rightMark ? (marble || royal ? 412 : 590) : 500;
  const width = rightMark ? 710 : 880;
  const oneName = frName || arName;
  const oneTitle = arName ? titleAr : titleFr;
  const content = <g data-studio-content="true" data-width={W} data-height={H} clipPath={url("face")}>
    {marble && <>
      <rect width={W} height={H} fill={url("marble")}/>
      <g fill="none" strokeLinecap="round" aria-hidden="true">
        <path d="M-15 18 C155 65 130 91 285 103 S495 71 615 128 S805 202 1020 212 M36 -5 C150 28 194 94 210 158 S286 210 377 260 M485 -5 C557 40 606 48 707 36 S857 72 1008 56" stroke="#9f9787" opacity=".28" strokeWidth="3"/>
        <path d="M-12 23 C155 68 130 96 285 108 S495 76 615 133 S805 207 1020 217 M39 -4 C153 30 198 97 215 161 S292 216 382 264" stroke="#ffffff" opacity=".68" strokeWidth="2"/>
        <path d="M180 -8 Q258 43 327 38 T471 71 M650 250 Q678 190 772 166 T1008 143 M14 210 Q91 160 156 178 T298 231" stroke="#b6a68d" opacity=".28" strokeWidth="1.5"/>
      </g>
    </>}
    {royal && <>
      <rect width={W} height={H} fill={url("royal")}/>
      <g opacity=".24" aria-hidden="true">{Array.from({length: 12}, (_,i)=><path key={i} d={`M${i*94-50} 0 h22 l-50 250 h-22 Z`} fill={url("shine")}/>)}</g>
      <path d="M0 3H1000 M0 247H1000" stroke="#b9c7eb" strokeOpacity=".36" strokeWidth="2"/>
    </>}
    {black && <rect width={W} height={H} fill={url("black")}/>}
    {!marble&&!royal&&!black&&<>
      <rect width={W} height={H} fill={url("medical")}/>
      <path d="M0 226 H1000 V250 H0 Z" fill="#b9d94d"/>
      <path d="M0 220 H1000" stroke="#e3ecaa" strokeWidth="2"/>
      {showMark&&<path d="M176 35V202" stroke="#b9d94d" strokeWidth="2.5"/>}
    </>}
    {black && both ? <>
      {lettering(titleFr,showMark?230:250,87,36,showMark?378:420,"title",secondary)}
      {lettering(frName,showMark?230:250,153,46,showMark?378:420,"name")}
      {lettering(titleAr,showMark?770:750,87,39,showMark?378:420,"title",secondary)}
      {lettering(arName,showMark?770:750,153,48,showMark?378:420,"name")}
      {mark(500,125,1.32)}
    </> : black ? <>
      {lettering(oneTitle,showMark?415:500,93,51,showMark?700:880,"title",secondary)}
      {lettering(oneName,showMark?415:500,166,65,showMark?700:880,"name")}
      {mark(850,125,1.42)}
    </> : both ? <>
      {/* Separate bilingual baselines using the measured FR/AR font extents from real Chromium. */}
      {lettering(frName,center,61,46,width,"name")}
      {lettering(titleFr,center,105,24,width,"title",secondary)}
      {lettering(arName,center,156,43,width,"name")}
      {lettering(titleAr,center,202,23,width,"title",secondary)}
      {mark(marble||royal?865:94,125,1.28)}
    </> : <>
      {lettering(oneTitle,center,89,marble?57:royal?60:49,width,"title",secondary)}
      {lettering(oneName,center,170,marble?68:royal?75:66,width,"name")}
      {mark(marble||royal?865:94,125,1.35)}
    </>}
    {long && <rect x="4" y="4" width="992" height="242" rx="3" fill="none" stroke="#f49b48" strokeWidth="3" strokeDasharray="10 6"/>}
  </g>;
  const description = `${lang === "ar" ? "معاينة توضيحية غير معتمدة" : "Aperçu indicatif, non BAT"} — ${model}`;
  return <svg className="studio-sign studio-dental-sign" data-dental-model={model} data-dental-view={thumb ? "plat" : view} role="img" aria-label={description} viewBox={thumb ? "0 0 1000 250" : "0 0 1200 620"}>
    <defs>
      <clipPath id={id("face")}><rect width={W} height={H}/></clipPath>
      <linearGradient id={id("gold")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff0aa"/><stop offset=".32" stopColor="#c49436"/><stop offset=".58" stopColor="#f4d478"/><stop offset="1" stopColor="#91621b"/></linearGradient>
      <linearGradient id={id("marble")} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ede8dd"/><stop offset=".47" stopColor="#d9d2c6"/><stop offset=".76" stopColor="#f0ece2"/><stop offset="1" stopColor="#d7d1c5"/></linearGradient>
      <linearGradient id={id("royal")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#34458f"/><stop offset=".18" stopColor="#22337d"/><stop offset=".64" stopColor="#14235e"/><stop offset="1" stopColor="#101d4e"/></linearGradient>
      <linearGradient id={id("medical")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#285d98"/><stop offset="1" stopColor="#14376a"/></linearGradient>
      <linearGradient id={id("black")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#29292a"/><stop offset=".3" stopColor="#121214"/><stop offset="1" stopColor="#08090a"/></linearGradient>
      <linearGradient id={id("shine")}><stop stopColor="#ffffff" stopOpacity="0"/><stop offset=".5" stopColor="#b8c4ff"/><stop offset="1" stopColor="#ffffff" stopOpacity="0"/></linearGradient>
      <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1"><stop stopColor={night?"#333538":"#d3c1ad"}/><stop offset="1" stopColor={night?"#14171c":"#a99783"}/></linearGradient>
      <linearGradient id={id("wood")}><stop stopColor={night?"#362317":"#86522c"}/><stop offset=".45" stopColor={night?"#76502c":"#c58e53"}/><stop offset="1" stopColor={night?"#34251a":"#6d3e21"}/></linearGradient>
      <linearGradient id={id("glass")} x1="0" y1="0" x2="1" y2="1"><stop stopColor={night?"#17212c":"#647b88"}/><stop offset=".45" stopColor={night?"#25333f":"#a5bec8"}/><stop offset="1" stopColor={night?"#11171e":"#50616b"}/></linearGradient>
      <filter id={id("glow")} x="-45%" y="-60%" width="190%" height="220%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id={id("halo")} x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="15"/></filter>
    </defs>
    {!thumb && <>
      <rect width="1200" height="620" fill={flat?"#f8f5ef":url("wall")}/>
      {!flat && (marble ? <g aria-hidden="true">{Array.from({length: 64},(_,i)=><rect key={i} x={i*19} y="0" width="16" height="620" fill={url("wood")}/>)}</g> : <g aria-hidden="true">
        <rect x="0" y="28" width="1200" height="110" fill={url("glass")}/><rect x="0" y="450" width="1200" height="170" fill={url("glass")}/>
        {[90,310,530,750,970,1190].map(x=><g key={x}><rect x={x} y="28" width="10" height="110" fill="#353b3e"/><rect x={x} y="450" width="10" height="170" fill="#353b3e"/></g>)}
        <path d="M0 144H1200 M0 447H1200" stroke={night?"#15191d":"#766b5c"} strokeWidth="13"/>
      </g>)}
      <rect x="107" y="192" width="1000" height="250" rx="3" fill="#101316" opacity={flat?.13:.4}/>
      {!flat&&(night||marble)&&<rect x="96" y="176" width="1008" height="258" fill={metal?"#ffb744":"#c4e6ff"} opacity={night?.8:.48} filter={url("halo")}/>}
      <rect x="100" y="185" width="1000" height="250" rx="2" fill={board} stroke={metal?"#5e4b30":"#14233a"} strokeWidth="2"/>
    </>}
    <g transform={thumb?undefined:"translate(100 185)"}>{content}</g>
    <title>{description}</title>
  </svg>;
}
