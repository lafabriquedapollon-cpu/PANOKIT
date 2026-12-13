import type { StudioLanguage } from './studio-renderer';
import { BAKERY_FACE, BAKERY_MODEL, bakeryLayout, type BakeryIdentity, type BakeryView } from './studio-bakery-models';

// Original, editable engraving inspired by the approved concept. Not a third-party logo.
function BreadMark(){return <g strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {/* A hand-engraved wheat sprig and scored artisan loaf; all original vector strokes. */}
  <g fill="none" stroke="#74401F" transform="translate(-2 0)">
    {[{x:38,y:7,r:-19},{x:63,y:18,r:-9},{x:87,y:35,r:12}].map(({x,y,r},j)=><g key={j} transform={`translate(${x} ${y}) rotate(${r} 0 95)`}>
      <path d="M0 182Q-9 94 0 12" strokeWidth="2.1"/>
      {Array.from({length:9},(_,i)=><g key={i} transform={`translate(${Math.sin(i*.36)*-3} ${20+i*11})`}>
        <path d="M0 10Q-16 5 -13 -9Q0 -6 0 10M0 10Q17 5 14 -9Q2 -5 0 10" fill="#D9A660" strokeWidth="1.05"/>
        <path d="M-2 6L-21 -23M2 6L21 -23M-5 1L-12 -8M5 1L12 -8" strokeWidth=".95"/>
      </g>)}
      <path d="M0 16Q-6 3 0 -7Q5 4 0 16" fill="#E1B371" strokeWidth="1"/>
    </g>)}
  </g>
  <g transform="translate(18 6) rotate(-20 132 142)" stroke="#633517">
    <path d="M24 141C19 117 40 94 73 86C112 74 167 73 205 91C232 105 240 130 227 151C211 177 160 190 108 189C62 188 30 173 24 141Z" fill="#B8783D" strokeWidth="2.8"/>
    <path d="M27 133C36 105 71 91 114 86C161 80 202 90 222 112C243 139 205 168 169 174C114 185 53 172 34 152Q23 143 27 133Z" fill="#DFA45E" strokeWidth="1.3"/>
    <path d="M32 129C49 105 83 95 120 91C154 88 188 94 204 104C176 96 146 102 122 105C86 110 60 117 48 138Z" fill="#F0CF9B" stroke="none"/>
    <path d="M30 149C48 169 88 177 128 177C172 177 211 162 226 145C216 168 180 182 144 186C92 192 48 178 32 159Z" fill="#945326" strokeWidth="1.1"/>
    {[{x:62,y:113},{x:108,y:107},{x:157,y:111}].map(({x,y},i)=><g key={i} transform={`translate(${x} ${y}) rotate(${i*4-5})`}>
      <path d="M-10 19C-4 2 12 -15 25 -24C19 -6 21 6 37 13C21 12 8 15 -10 19Z" fill="#F8DCAE" strokeWidth="1.5"/>
      <path d="M-10 19C-4 2 12 -15 25 -24M-4 15Q7 -4 19 -15M5 12Q13 -1 21 -5" fill="none" strokeWidth="1.35"/>
      <path d="M10 14Q19 8 27 11" stroke="#FFF0CB" strokeWidth="2.1" fill="none"/>
    </g>)}
    {Array.from({length:36},(_,i)=>{const x=34+i*5.15,y=144+22*Math.sin(Math.PI*i/35);return <path key={'a'+i} d={`M${x} ${y-6}q4 10 8 14m-5 -2 5 5`} strokeWidth=".85" opacity=".88" fill="none"/>})}
    {Array.from({length:29},(_,i)=>{const x=39+i*6.0,y=153+15*Math.sin(Math.PI*i/28);return <path key={'b'+i} d={`M${x} ${y+5}l8 -8m-5 11 7 -5`} stroke="#663719" strokeWidth=".72" opacity=".8" fill="none"/>})}
    {Array.from({length:35},(_,i)=>{const x=36+i*5.25,y=137+5*Math.sin(i*1.85);return <path key={'c'+i} d={`M${x} ${y}l2 -2m2 4 1 -1`} stroke="#865027" strokeWidth="1.1" opacity=".7"/>})}
    <path d="M41 154Q108 195 212 152M47 160Q120 194 204 164M38 122Q48 105 67 101" fill="none" strokeWidth="1.15"/>
  </g>
</g>}

// Construction strokes belong to the facade, never to the live customer face.
function SketchGuides(){return <g aria-hidden="true" fill="none" strokeLinecap="round">
  {/* Architectural construction strokes traced against the common scene. */}
  <g stroke="#50483D" strokeWidth="2" opacity=".72">
    <path d="M228 111H1558V473H228ZM241 122H1545V459H241M269 478H1506L1561 548H226ZM226 548V589H1561V548M268 590V963H1505V590M328 592V961M722 591V960M1069 591V960M1449 591V960M894 592V962"/>
    <path d="M276 850H721M1070 850H1497M342 741H711M1076 781H1439M349 791H711M1076 834H1439M344 862H712M344 878H510V932H344ZM530 878H708V932H530ZM1088 876H1244V932H1088ZM1263 876H1433V932H1263Z" strokeWidth="1.4"/>
    <path d="M757 610H878V937H757ZM909 610H1030V937H909ZM881 753V807M905 753V807M746 955H1045M99 965H1680M229 590L213 963M1562 591L1576 963" strokeWidth="1.3"/>
  </g>
  <g stroke="#6C5C4C" strokeWidth="1.15" opacity=".43">
    <path d="M101 103L1677 105M99 475L1680 477M97 590H1682M91 961H1683M228 60V1003M1558 60V1003M267 577L264 998M1505 575L1509 998M81 110L255 68M1504 68L1692 113M91 963L267 1006M1683 962L1506 1006"/>
    {Array.from({length:19},(_,i)=><path key={i} d={`M${102+i*6} ${600+i*14}l-27 39M${1673-i*6} ${600+i*14}l27 39M${293+i*66} 965l-35 26`} />)}
    <path d="M230 101L1559 99M226 477L1562 475M226 552L1561 554M269 966L1505 967" strokeWidth=".8"/>
  </g>
  <g stroke="#B77E4C" opacity=".34" strokeWidth="3.2"><path d="M102 90L288 48M109 108L321 58M1502 52L1681 104M1491 60L1692 118M107 943L284 1004M1669 945L1492 1004"/></g>
</g>}

export function BakerySign({data,view,lang,thumb=false}:{data:BakeryIdentity;view:BakeryView;lang:StudioLanguage;thumb?:boolean}){
  const l=bakeryLayout(data,lang), flat=view==='plat', night=view==='nuit', catalogue=view==='catalogue';
  const label=lang==='ar'?'لوحة مخبزة — معاينة توضيحية':'Le Fournil — aperçu indicatif';
  // Single live face. Identical geometry, text and palette in every view; illumination is exterior decoration.
  const face=<g data-studio-content="true" data-width={BAKERY_FACE.width} data-height={BAKERY_FACE.height}>
    <rect width="1200" height="300" fill={BAKERY_FACE.cream}/>
    <rect x="5" y="5" width="1190" height="290" fill="none" stroke={BAKERY_FACE.copper} strokeWidth="5"/><path d="M7 293H1193V7" fill="none" stroke="#84512C" strokeWidth="1.5"/><path d="M7 292V7H1192" fill="none" stroke="#FFFAEA" strokeWidth="2"/>
    <path d="M32 17H1168Q1168 34 1183 34V266Q1168 266 1168 283H32Q32 266 17 266V34Q32 34 32 17Z" fill="none" stroke={BAKERY_FACE.brown} strokeWidth="2.3"/>
    {l.mark&&<g data-bakery-symbol="true">
      {data.logo?<image data-studio-logo="true" href={data.logo} x="46" y="36" width="294" height="228" preserveAspectRatio="xMidYMid meet"/>:<g transform="translate(58 29) scale(1.10)"><BreadMark/></g>}
      <path d="M365 42V258" stroke={BAKERY_FACE.brown} strokeWidth="1.8"/>
    </g>}
    {l.names.map(n=><text key={n.lang} data-studio-name={l.kind} x={n.x} y={n.y} fontFamily={n.lang==='fr'?"'Noto Serif', Georgia, serif":"'Noto Naskh Arabic', Arial, serif"} fontWeight="700" fontStyle={n.lang==='fr'?'italic':'normal'} fontSize={n.size} direction={n.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={BAKERY_FACE.brown}>{n.text}</text>)}
    {l.title&&<text data-studio-secondary="title" x={l.cx} y={l.titleY} fontFamily={lang==='ar'?"'Noto Naskh Arabic', Arial, serif":"'Noto Sans', Arial, sans-serif"} fontSize={l.titleSize} fontWeight={lang==='fr'?'500':'600'} letterSpacing={lang==='fr'?.35:0} textAnchor="middle" direction={lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" fill={BAKERY_FACE.brown}>{l.title}</text>}
    {l.adapt&&<rect x="9" y="9" width="1182" height="282" stroke="#b84b00" strokeWidth="2" strokeDasharray="10 6" fill="none"/>}
  </g>;
  // Scene coordinates are measured on the neutral illustration, not a real product specification.
  return <svg className="studio-sign studio-bakery-sign" data-bakery-model={BAKERY_MODEL} data-bakery-view={view} viewBox={flat?"0 0 1240 340":"100 45 1574 971"} role="img" aria-label={label}>
    {flat?<g><rect width="1240" height="340" fill="#f8f5ef"/><rect x="22" y="25" width="1200" height="300" fill="#302013" opacity=".26" style={{filter:"blur(5px)"}}/><g transform="translate(20 20)">{face}</g></g>:<g>
      <image data-bakery-scene="common" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:night?'brightness(.32) saturate(.75)':catalogue?'grayscale(.93) sepia(.22) brightness(1.31) contrast(.92)':'saturate(1.15) contrast(1.07)'}}/>
      {catalogue&&<g><rect width="1774" height="1016" fill="#FAF7ED" opacity=".36"/><SketchGuides/></g>}
      {night&&<g><rect x="0" y="0" width="1774" height="1016" fill="#172038" opacity=".12"/><image data-bakery-scene-detail="true" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:"brightness(1.08) saturate(1.35)",clipPath:"inset(58.27% 14.83% 8.07% 14.83%)"}}/>{[170,1622].map(x=><g key={x} aria-hidden="true"><ellipse cx={x} cy="595" rx="55" ry="92" fill="#FFB15A" opacity=".40" style={{filter:"blur(25px)"}}/><ellipse cx={x} cy="603" rx="15" ry="30" fill="#FFE3AC" opacity=".7" style={{filter:"blur(8px)"}}/><rect x={x-10} y="572" width="20" height="54" rx="3" fill="#FFF0C6" opacity=".93"/></g>)}<rect x="245" y="125" width="1299" height="331" fill="#ffcb78" opacity=".88" style={{filter:'blur(18px)'}}/><path d="M262 459H1533" stroke="#FFC36C" strokeWidth="26" opacity=".57" style={{filter:"blur(16px)"}}/></g>}
      <g transform="translate(247 129) scale(1.0775)">{face}</g>
      {night&&<rect x="248" y="130" width="1291" height="321" stroke="#FFCD7E" strokeWidth="7" fill="none" opacity=".95"/>}
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
