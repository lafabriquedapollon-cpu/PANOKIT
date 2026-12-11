import { useId } from "react";
import type { StudioLanguage, View } from "./studio-renderer";
import { dentalDisplayNames, type DentalModel, type DentalIdentity } from "./studio-dental-models";

// Optical preview only: these are drawing coordinates, never manufacturing dimensions.
const W = 1000, H = 250;
const AR = /[\u0600-\u06ff]/u;
const TOOTH = "M13 41 C1 13 20 2 36 10 Q50 17 64 10 C80 2 99 13 87 41 C82 54 79 72 72 85 Q65 94 59 76 L54 61 Q50 49 46 61 L41 76 Q35 94 28 85 C21 72 18 54 13 41 Z";
const CROWN = "M12 47 C-1 15 20 2 37 11 Q50 19 63 11 C80 2 101 15 88 47 L79 65 Q71 74 67 60 M12 47 L21 65 Q29 74 33 60";
const IMPLANT = "M32 67 Q50 76 68 67 L64 87 59 99 55 107 50 110 45 107 41 99 36 87 Z";
const SWASH = "M8 75 C8 54 42 57 66 42 Q96 24 91 15 Q110 35 87 53 C60 74 21 64 12 91 Q6 84 8 75Z";
const FR_TITLE = "CHIRURGIEN-DENTISTE", AR_TITLE = "طبيب الأسنان";
const isArabic = (s: string) => AR.test(s);
// A deliberately conservative deterministic width estimate; no text truncation or arbitrary scaling.
const fit = (s: string, max: number, width: number) => {
  const units = isArabic(s) ? Array.from(s).length * .72 : Array.from(s).reduce((n,c)=>n+(/[MW@]/u.test(c)?1.08:/[Iil1 .-]/u.test(c)?.46:.68),0);
  return Math.min(max, width / Math.max(1,units));
};

export function DentalSign({ model, data, view, lang, thumb = false }: { model: DentalModel; data: DentalIdentity; view: View; lang: StudioLanguage; thumb?: boolean }) {
  const prefix = "dent-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (s: string) => prefix + "-" + s;
  const url = (s: string) => `url(#${id(s)})`;
  const flat = view === "plat" || thumb, night = view === "nuit" && !thumb;
  const marble = model === "DENT-D01-v1", royal = model === "DENT-D02-v1", black = model === "DENT-D03-v1";
  const medical = !marble && !royal && !black, warm = marble || black;
  const display = dentalDisplayNames(data,lang), fr = display.fr, ar = display.ar, both = !!fr && !!ar;
  const showMark = !!data.logo || data.symbol;
  const gold = url("gold"), white = url("letter-white"), lime = url("lime");
  const latinFont = marble ? "Georgia, 'Times New Roman', serif" : "Arial, sans-serif";
  const panelFill = marble ? url("marble") : royal ? url("royal") : black ? url("black") : url("medical");
  // Only the text-free surroundings of the approved mockup are raster assets.
  // The full sign face, its identity, emblem and light effects remain live SVG.
  const sceneSrc = `/visuals/studio/dent-d0${marble?1:royal?2:black?3:4}-scene.webp`;
  const sceneTransform = "translate(25 128) scale(1.15 1.16)";
  const edge = warm ? "#d59b40" : "#93daff";
  const glow = warm ? "#ffba43" : "#a1e7ff";

  // Text is always live, editable, and measured in the same face coordinates as the layout.
  // Shadows/glows are decorative duplicates only; semantic/test markers belong to the foreground.
  function lettering(value: string, x: number, y: number, max: number, width: number, kind: "name" | "title", color: string, opts: { lines?: string[]; leading?: number; dark?: boolean; italic?: boolean; condensed?: boolean } = {}) {
    if (!value) return null;
    const rtl = isArabic(value), lines = opts.lines ?? [value], longest = lines.reduce((a,b)=>a.length>=b.length?a:b,"");
    const size = opts.condensed ? max : fit(longest,max,width), leading = opts.leading ?? size*1.12;
    const common = {x,y,textAnchor:"middle" as const,direction:rtl?"rtl" as const:"ltr" as const,unicodeBidi:"plaintext" as const,fontSize:size,textLength:opts.condensed?width-10:undefined,lengthAdjust:opts.condensed?"spacingAndGlyphs" as const:undefined,fontFamily:rtl?"Arial, 'Noto Sans Arabic', sans-serif":latinFont,fontWeight:700,fontStyle:opts.italic&&!rtl?"italic" as const:"normal" as const};
    const words = lines.length===1 ? value : lines.map((line,i)=><tspan key={i} x={x} y={y+i*leading}>{line}</tspan>);
    const depth=opts.dark?2:flat?4:royal||medical?12:9;
    const shade=opts.dark?"#81ab08":marble?"#694318":black?"#603917":"#263f68";
    return <g>
      <g aria-hidden="true">
        {!opts.dark&&night&&<text {...common} fill={warm?"#ffd27b":"#d9f7ff"} stroke={warm?"#ffc05f":"#98e6ff"} strokeWidth="2.7" filter={url("glow")} opacity=".8">{words}</text>}
        {!opts.dark&&<text {...common} transform="translate(4 8)" fill="#11151c" filter={url("shadow")} opacity={flat?.36:.72}>{words}</text>}
        {Array.from({length:depth},(_,i)=><text key={i} {...common} transform={`translate(${(depth-i)*.65} ${(depth-i)*.85})`} fill={shade} opacity={opts.dark?.35:1}>{words}</text>)}
        {!opts.dark&&<text {...common} transform="translate(.8 1.2)" fill="none" stroke={warm?"#684213":"#8197b4"} strokeWidth="2" opacity=".85">{words}</text>}
      </g>
      <text {...common} data-studio-name={kind==="name"?display.kind:undefined} data-studio-secondary={kind==="title"?"title":undefined} fill={color} stroke={opts.dark?"none":warm?"#ffe4a0":"#f8fbff"} strokeWidth={opts.dark?0:marble?.9:.8} paintOrder="stroke fill">{words}</text>
    </g>;
  }
  // Solid layered strokes avoid invalid object-bounding-box gradients on straight lines.
  function line(x1:number,x2:number,y:number,color:string=gold){
    const metallic=color===gold;
    return <g aria-hidden="true">
      {(night||black)&&<path d={`M${x1} ${y}H${x2}`} stroke={metallic?"#ffb84a":"#9ee7ff"} strokeWidth="7" filter={url("glow")} opacity={night?.9:.45}/>}
      <path d={`M${x1} ${y+1.4}H${x2}`} stroke={metallic?"#79501c":"#365582"} strokeWidth="4.2" strokeLinecap="round"/>
      <path d={`M${x1} ${y}H${x2}`} stroke={metallic?"#dcae54":"#f3f8ff"} strokeWidth="3.4" strokeLinecap="round"/>
      <path d={`M${x1} ${y-1}H${x2}`} stroke={metallic?"#ffe3a0":"#fff"} strokeWidth="1.1" strokeLinecap="round"/>
    </g>;
  }
  function mark(cx:number,cy:number,scale:number){
    if(!showMark)return null;
    return <g transform={`translate(${cx-50*scale} ${cy-55*scale}) scale(${scale})`} data-dental-symbol="true">
      {data.logo?<image data-studio-logo="true" href={data.logo} x="0" y="5" width="100" height="100" preserveAspectRatio="xMidYMid meet"/>:<>
        {marble?<>
          {night&&<g filter={url("glow")} stroke="#ffb840" strokeWidth="10" fill="#ffc868"><path d={CROWN} fill="none"/><path d={IMPLANT}/></g>}
          <path d={CROWN} fill="none" stroke="#59370f" strokeWidth="10" transform="translate(2 3)"/>
          <path d={CROWN} fill="none" stroke={gold} strokeWidth="8" strokeLinecap="round"/>
          <path d={IMPLANT} fill={gold} stroke="#6e4817" strokeWidth="1.2"/>
          {[72,78,84,90,96,102].map((y,i)=><path key={y} d={`M${30+i*2} ${y} Q50 ${y+8} ${70-i*2} ${y}`} fill="none" stroke={gold} strokeWidth="4.2" strokeLinecap="round"/>)}
        </>:black?<>
          <g filter={url("glow")} fill="none" stroke="#ffba3e" strokeWidth="9" opacity={night?.95:.42}><path d={TOOTH}/><path d={SWASH}/></g>
          <path d={TOOTH} fill="none" stroke="#6b410a" strokeWidth="9" transform="translate(2 3)"/>
          <path d={TOOTH} fill="none" stroke={gold} strokeWidth="7.5"/>
          <path d={SWASH} fill={gold} stroke="#eab34b" strokeWidth=".8"/>
        </>:<>
          {night&&<path d={TOOTH} fill="none" stroke="#a6e9ff" strokeWidth="10" filter={url("glow")}/>}
          <path d={TOOTH} fill="none" stroke="#557bba" strokeWidth="11" transform="translate(2 3)"/>
          <path d={TOOTH} fill="none" stroke={white} strokeWidth="8"/>
          <path d={SWASH} fill={medical?lime:url("cyan")} stroke={medical?"#dfff8a":"#9cecff"} strokeWidth=".6"/>
        </>}
      </>}
    </g>;
  }

  // Each approved concept owns its composition. The shared renderer is not a shared sign template.
  function marbleComposition(){
    const end=showMark?760:958, mid=(34+end)/2;
    return <g data-dental-layout="marble-editorial">
      <rect width={W} height={H} fill={panelFill}/>
      <g aria-hidden="true" opacity=".88" fill="none" strokeLinecap="round">
        <path d="M-25 210 C92 167 120 78 228 68 S388 141 508 63 S676 33 804-15 M108 268 C155 195 235 214 313 154 S421 77 456-12 M552 262 C624 169 684 180 775 104 S894 48 1007 13 M774 262 C831 195 933 205 1015 147" stroke="#a88665" strokeWidth="1.4" opacity=".76"/>
        <path d="M-25 216 C92 173 120 84 228 74 S388 147 508 69 S676 39 804-9 M113 268 C160 200 240 219 318 159 S426 82 461-7 M557 262 C629 174 689 185 780 109 S899 53 1012 18" stroke="#c9b7a3" strokeWidth=".8"/>
        {Array.from({length:10},(_,i)=><path key={i} d={`M${i*107-80} -10 Q${i*107-36} 32 ${i*107+14} 45 T${i*107+84} 110 T${i*107+136} 175`} stroke={i%2?"#b9a38d":"#ece2d8"} strokeWidth={i%3?.9:2.8} opacity=".45"/>)}
      </g>
      <g aria-hidden="true" fill="none" strokeLinecap="round" opacity=".58">
        <path d="M-5 232 L65 201 98 174 143 162 177 130 206 103 228 68 274 50 303 27 328 0 M177 130 L195 161 245 190 267 223 305 250 M228 68 L256 86 286 94 322 124 M552 250 L602 212 624 169 671 152 704 119 775 104 820 66 864 52 922 20 960 0 M671 152 L701 190 744 213 769 251" stroke="#9e7453" strokeWidth="1.15"/>
        <path d="M0 230 L67 204 100 177 145 165 180 132 210 105 232 71 277 54 307 30 332 0 M550 250 L605 216 628 172 675 156 708 123 779 108 824 70 869 56 927 24 965 0" stroke="#c9a17c" strokeWidth="3.1" opacity=".45"/>
      </g>
      <rect width={W} height={H} fill="#927d6b" filter={url("mineral")} opacity=".18" aria-hidden="true"/>
      <rect width={W} height={H} fill={url("marble-light")} opacity=".28"/>
      <rect x="2" y="2" width="996" height="246" rx="1" stroke={gold} fill="none" strokeWidth="2.4"/>
      {both?<>
        {lettering(FR_TITLE,mid,76,64,end-34,"title",gold)}
        {line(40,end-8,98)}
        {lettering(fr,(34+end*.55)/2,190,73,end*.51-30,"name",gold)}
        <g aria-hidden="true"><path d={`M${end*.55+1.5} 112V224`} stroke="#845b26" strokeWidth="3.8"/><path d={`M${end*.55} 112V224`} stroke="#e4b961" strokeWidth="2.8"/><path d={`M${end*.55-1} 112V224`} stroke="#fff1c7" strokeWidth=".9"/></g>
        {lettering(AR_TITLE,end*.78,151,49,end*.39-12,"title","#754819")}
        {lettering(ar,end*.78,215,53,end*.39-12,"name",gold)}
      </>:<>
        {lettering(fr?FR_TITLE:AR_TITLE,mid,86,fr?54:49,end-45,"title",gold)}
        {line(42,end-10,112)}
        {lettering(fr||ar,mid,197,78,end-45,"name",gold)}
      </>}
      {mark(875,125,1.73)}
    </g>;
  }
  function royalComposition(){
    const end=showMark?811:970, mid=(34+end)/2;
    return <g data-dental-layout="royal-monumental">
      <rect width={W} height={H} fill={panelFill}/>
      <path d="M0 0H1000V41 Q697 75 0 53Z" fill={url("royal-reflection")} opacity=".65"/>
      <path d="M68 0H240L122 250H0Z M530 0H610L495 250H418Z" fill="#78a0eb" opacity=".065"/>
      <path d="M0 195 Q110 159 210 186 T430 192 Q530 161 613 175 T1000 155V250H0Z" fill={url("royal-reflection")} opacity=".17"/>
      <path d="M0 25 Q90 2 190 32 T410 21 T650 42 T1000 16 V0H0Z" fill="#92b7ff" opacity=".17" filter={url("reflection-blur")}/>
      <rect x="2" y="2" width="996" height="246" fill="none" stroke="#669af0" strokeOpacity=".65" strokeWidth="2"/>
      {both?<>
        {lettering(FR_TITLE,mid,86,82,end-35,"title",white,{condensed:true})}
        {lettering(fr,(34+end*.57)/2,189,82,end*.53-22,"name",white)}
        <path d={`M${end*.55} 138 Q${end*.73} 104 ${end-8} 111 Q${end*.73} 114 ${end*.55} 146Z`} fill={white}/>
        {lettering(AR_TITLE,end*.78,175,41,end*.39-14,"title",white)}
        {lettering(ar,end*.78,224,41,end*.39-14,"name",white)}
      </>:<>
        {lettering(fr?FR_TITLE:AR_TITLE,mid,87,60,end-40,"title",white)}
        {lettering(fr||ar,mid,199,82,end-40,"name",white)}
        {line(42,end-12,219,white)}
      </>}
      {mark(907,125,1.66)}
    </g>;
  }
  function blackComposition(){
    const split=showMark?395:500, right=1000-split, leftX=split/2, rightX=1000-leftX;
    return <g data-dental-layout="black-triptych">
      <rect width={W} height={H} fill={panelFill}/>
      <rect x="7" y="7" width="986" height="236" fill="none" stroke="#342314" strokeWidth="11"/>
      <rect x="9" y="9" width="982" height="232" fill="none" stroke={gold} strokeWidth="3"/>
      <path d="M12 240H988" stroke="#ffb53b" strokeWidth="9" opacity={night?.85:.4} filter={url("glow")}/>
      <path d="M12 240H988" stroke="#e9bc65" strokeWidth="2" opacity=".9"/>
      {showMark&&<>
        <rect x={split} y="0" width={right-split} height="250" fill={url("black-medallion")}/>
        <rect x={split+2} y="2" width={right-split-4} height="246" fill="none" stroke="#6b4b26" strokeWidth="4"/>
        <path d={`M${split} 11V239 M${right} 11V239`} stroke="#fdb746" strokeWidth="10" filter={url("glow")} opacity={night?.95:.48}/>
        <path d={`M${split} 11V239 M${right} 11V239`} stroke="#8b5d28" strokeWidth="5"/>
        <path d={`M${split} 11V239 M${right} 11V239`} stroke="#f5ce75" strokeWidth="2.5"/>
        <path d={`M${split+1} 11V239 M${right+1} 11V239`} stroke="#fff0ba" strokeWidth=".8"/>
      </>}
      {both?<>
        {lettering(FR_TITLE,leftX,56,48,split-35,"title",white,{lines:["CHIRURGIEN-","DENTISTE"],leading:47,italic:true})}
        {line(31,split-25,128)}
        {lettering(fr,leftX,197,59,split-35,"name",gold,{italic:true})}
        {lettering(AR_TITLE,rightX,96,54,split-35,"title",white)}
        {line(right+25,969,128)}
        {lettering(ar,rightX,197,62,split-35,"name",gold)}
      </>:<>
        {lettering(fr?FR_TITLE:AR_TITLE,leftX,fr?55:95,41,split-35,"title",white,fr?{lines:["CHIRURGIEN-","DENTISTE"],leading:46,italic:true}:{})}
        {line(31,split-25,128)}
        {lettering(fr||ar,rightX,142,58,split-35,"name",gold,{italic:!!fr})}
      </>}
      {mark(500,125,1.86)}
    </g>;
  }
  function medicalComposition(){
    const start=showMark?228:24, area=1000-start, mid=start+area/2;
    const arX=start+area*.78, frX=start+area*.24;
    return <g data-dental-layout="medical-asymmetric">
      <rect width={W} height={H} fill={panelFill}/>
      {showMark&&<>
        <rect width="218" height="250" fill={url("medical-logo")}/>
        <path d="M208 0H218V250H208Z" fill="#052d59" opacity=".7"/>
        <path d="M3 1H210" stroke="#8fc4f4" strokeWidth="2" opacity=".7"/>
        {night&&<path d="M219 0V250" stroke="#99edff" strokeWidth="7" filter={url("glow")}/>}
        <path d="M219 0V250" stroke="#e2f6ff" strokeWidth="3"/>
        <path d="M4 246H214" stroke="#87eaff" strokeWidth="8" filter={url("glow")} opacity={night?.95:.55}/>
        <path d="M4 246H214" stroke="#c9f6ff" strokeWidth="2.8"/>
      </>}
      <path d={`M${start} 237 H${start+area*.39} L${start+area*.54} 145 H1000 V250 H${start}Z`} fill={lime}/>
      <path d={`M${start} 237 H${start+area*.39} L${start+area*.54} 145 H1000`} stroke="#dcff9a" strokeWidth="2.2" fill="none"/>
      <path d={`M${start+area*.407} 245 L${start+area*.56} 153`} stroke="#07528b" strokeWidth="10" fill="none"/>
      {both?<>
        {lettering(FR_TITLE,mid,84,76,area-28,"title",white,{condensed:true})}
        {lettering(fr,frX,166,68,area*.45-18,"name",white)}
        {lettering(AR_TITLE,arX,182,37,area*.38-15,"title","#123d71",{dark:true})}
        {lettering(ar,arX,230,39,area*.38-15,"name","#123d71",{dark:true})}
      </>:fr?<>
        {lettering(FR_TITLE,mid,66,49,area-34,"title",white)}
        {lettering(fr,start+area*.42,135,58,area*.7,"name",white)}
      </>:<>
        {lettering(AR_TITLE,mid,65,46,area-34,"title",white)}
        {lettering(ar,start+area*.42,135,57,area*.7,"name",white)}
      </>}
      {mark(109,125,1.84)}
    </g>;
  }
  const description = `${lang==="ar"?"معاينة توضيحية غير معتمدة":"Aperçu indicatif, non BAT"} — ${model}`;
  return <svg className="studio-sign studio-dental-sign" data-dental-model={model} data-dental-view={thumb?"plat":view} role="img" aria-label={description} viewBox={thumb?"0 -20 1000 270":flat?"0 0 1120 340":"0 0 1200 620"}>
    <defs>
      <clipPath id={id("face")}><rect width={W} height={H}/></clipPath>
      <linearGradient id={id("gold")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff0ba"/><stop offset=".16" stopColor="#b27a24"/><stop offset=".39" stopColor="#f8d17a"/><stop offset=".56" stopColor="#b47b24"/><stop offset=".83" stopColor="#f2c664"/><stop offset="1" stopColor="#825014"/></linearGradient>
      <linearGradient id={id("letter-white")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset=".76" stopColor="#fafcff"/><stop offset="1" stopColor="#d3dce9"/></linearGradient>
      <linearGradient id={id("marble")} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff9ef"/><stop offset=".33" stopColor="#e7d9c9"/><stop offset=".63" stopColor="#fff9f0"/><stop offset="1" stopColor="#dfc8b2"/></linearGradient>
      <radialGradient id={id("marble-light")} cx="36%" cy="25%" r="80%"><stop stopColor="#fff" stopOpacity=".65"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></radialGradient>
      <linearGradient id={id("royal")} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#123cae"/><stop offset=".25" stopColor="#07359e"/><stop offset=".62" stopColor="#00135c"/><stop offset="1" stopColor="#0a287c"/></linearGradient>
      <linearGradient id={id("royal-reflection")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#a0d1ff" stopOpacity=".52"/><stop offset="1" stopColor="#8abaff" stopOpacity="0"/></linearGradient>
      <linearGradient id={id("black")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#242326"/><stop offset=".5" stopColor="#0b0c0d"/><stop offset="1" stopColor="#19191b"/></linearGradient>
      <radialGradient id={id("black-medallion")}><stop stopColor="#573a17"/><stop offset="1" stopColor="#1a1713"/></radialGradient>
      <linearGradient id={id("medical")} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#205ea2"/><stop offset=".55" stopColor="#06427e"/><stop offset="1" stopColor="#082950"/></linearGradient>
      <linearGradient id={id("medical-logo")} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#002f7e"/><stop offset="1" stopColor="#1262b1"/></linearGradient>
      <linearGradient id={id("lime")} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#dcff58"/><stop offset=".44" stopColor="#b4ee14"/><stop offset="1" stopColor="#91d005"/></linearGradient>
      <linearGradient id={id("cyan")}><stop stopColor="#d7f6ff"/><stop offset=".53" stopColor="#41cbff"/><stop offset="1" stopColor="#008dce"/></linearGradient>
      <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1"><stop stopColor={night?"#555459":"#e4d7c9"}/><stop offset="1" stopColor={night?"#232326":"#b4a18d"}/></linearGradient>
      <linearGradient id={id("wood")}><stop stopColor={night?"#3d2115":"#704222"}/><stop offset=".22" stopColor={night?"#9f5a2c":"#b77945"}/><stop offset=".48" stopColor={night?"#d69c5e":"#dba675"}/><stop offset="1" stopColor="#4c2b19"/></linearGradient>
      <linearGradient id={id("glass")} x1="0" y1="0" x2="1" y2="1"><stop stopColor={night?"#283338":"#718e9b"}/><stop offset=".4" stopColor={night?"#806b4e":"#d0d8d7"}/><stop offset="1" stopColor={night?"#252b2f":"#6d7c80"}/></linearGradient>
      <linearGradient id={id("inside")} x1="0" y1="0" x2="0" y2="1"><stop stopColor={night?"#e6a358":"#efe3cf"}/><stop offset="1" stopColor={night?"#735638":"#b7a690"}/></linearGradient>
      <radialGradient id={id("lamp")}><stop stopColor="#ffd7a0" stopOpacity=".8"/><stop offset="1" stopColor="#ffd7a0" stopOpacity="0"/></radialGradient>
      <filter id={id("glow")} x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="3.8"/></filter>
      <filter id={id("shadow")} x="-30%" y="-50%" width="160%" height="200%"><feGaussianBlur stdDeviation="1.8"/></filter>
      <filter id={id("halo")} x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="13"/></filter>
      {/* Deterministic mineral and stone grain; no photographs, network calls or generated assets. */}
      <filter id={id("mineral")} x="0%" y="0%" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency=".012 .045" numOctaves="4" seed="17"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope=".64" intercept=".25"/><feFuncG type="linear" slope=".58" intercept=".26"/><feFuncB type="linear" slope=".53" intercept=".27"/></feComponentTransfer></filter>
      <filter id={id("stone-grain")} x="0%" y="0%" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".47" numOctaves="3" seed="23"/><feColorMatrix type="saturate" values="0"/></filter>
      <filter id={id("reflection-blur")} x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
      <linearGradient id={id("interior-depth")} x1="0" y1="0" x2="0" y2="1"><stop stopColor={night?"#513824":"#8b7962"}/><stop offset=".58" stopColor={night?"#d5a76a":"#d8c5a7"}/><stop offset="1" stopColor={night?"#543c2b":"#a28f75"}/></linearGradient>
    </defs>
    {!thumb&&flat&&<rect width="1120" height="340" fill="#f8f5ef"/>}
    {!thumb&&!flat&&<g aria-hidden="true">
      <rect width="1200" height="620" fill={url("wall")}/>
      <image data-dental-scene={model} href={sceneSrc} x="0" y="0" width="1200" height="620" preserveAspectRatio="none"/>
      {night&&!black&&<rect width="1200" height="620" fill="#101b37" opacity=".32"/>}
      {!night&&black&&<rect width="1200" height="620" fill="#e6d9c5" opacity=".14"/>}
    </g>}
    {!thumb&&<g aria-hidden="true" transform={flat?"translate(60 45)":sceneTransform}>
      {!flat&&<>
        <rect x="-7" y="-3" width="1016" height="270" fill="#161718" opacity=".46" filter={url("shadow")}/>
        {(night||marble)&&<rect x="-5" y="-5" width="1010" height="260" fill={glow} opacity={night?.85:.42} filter={url("halo")}/>}
        <path d="M0 250H1000L1014 278H14Z" fill={warm?"#563a22":"#132a43"}/>
        <path d="M0 251H1000" stroke={warm?"#d39a42":"#6399c4"} strokeWidth="3" opacity=".85"/>
        {(night||marble||black||medical)&&<path d="M0 251H1000" stroke={glow} strokeWidth="7" filter={url("glow")} opacity={night?.8:.48}/>}
        {(black||medical)&&<path d="M2 253H998" stroke={black?"#ffd077":"#c1f3ff"} strokeWidth="2.8" opacity=".9"/>}
        <path d="M1000 0L1014 12V278L1000 250Z" fill={warm?"#45331e":"#15375d"}/>
        {[130,375,625,870].map(x=><g key={x}>
          <ellipse cx={x} cy="269" rx="12" ry="4.3" fill="#fff2ce" opacity={night?.98:.8}/>
          <path d={`M${x-8} 273 L${x-68} 326 H${x+68} L${x+8} 273Z`} fill="#ffd59a" filter={url("reflection-blur")} opacity={night?.22:.12}/>
        </g>)}
      </>}
      <rect width="1000" height="250" fill={panelFill} stroke={edge} strokeWidth="1.4"/>
    </g>}
    <g transform={thumb?undefined:flat?"translate(60 45)":sceneTransform}>
      {/* Raised decorative caps match the approved silhouette; not fabrication specifications. */}
      {medical&&showMark&&<g aria-hidden="true"><rect x="0" y="-20" width="218" height="20" fill={url("medical-logo")} stroke="#175aa0" strokeWidth="1"/>{!thumb&&!flat&&<><path d="M0 -20H218L229 -12H11Z" fill="#357dbd"/><path d="M218 -20L229 -12V250L218 250Z" fill="#082e61"/></>}</g>}
      {black&&showMark&&<rect x="395" y="-12" width="210" height="12" fill={url("black-medallion")} stroke="#6b4b26" strokeWidth="1"/>}
      <g data-studio-content="true" data-width={W} data-height={H} clipPath={url("face")}>
        {marble?marbleComposition():royal?royalComposition():black?blackComposition():medicalComposition()}
        {night&&<rect x="1.5" y="1.5" width="997" height="247" fill="none" stroke={edge} strokeWidth="3.5" opacity=".72"/>}
        {display.kind==="adapt"&&<rect x="4" y="4" width="992" height="242" rx="3" fill="none" stroke="#f49b48" strokeWidth="3" strokeDasharray="10 6"/>}
      </g>
    </g>
    <title>{description}</title>
  </svg>;
}
