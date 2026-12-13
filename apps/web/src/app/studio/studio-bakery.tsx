import type { StudioLanguage } from './studio-renderer';
import { BAKERY_FACE, BAKERY_MODEL, bakeryLayout, type BakeryIdentity, type BakeryView } from './studio-bakery-models';

// Original, editable engraving inspired by the approved concept. Not a third-party logo.
function BreadMark(){return <g fill="none" stroke="#714226" strokeLinecap="round" strokeLinejoin="round">
  <g transform="rotate(-13 124 138)">
    <path d="M21 145 C13 119 37 89 73 78 C118 63 170 68 202 88 C237 109 239 142 206 165 C174 190 103 200 54 183 C34 176 24 160 21 145Z" fill="#D49A53" strokeWidth="3.2"/>
    <path d="M23 144 C51 173 113 184 176 169 Q216 159 229 131 C229 152 206 176 177 185 C128 201 75 196 43 177 Q27 164 23 144Z" fill="#95552C" strokeWidth="1.4"/>
    <path d="M31 131 C49 101 76 93 112 87 C149 82 178 88 202 104" stroke="#E9C18B" strokeWidth="10" opacity=".7"/>
    <path d="M58 121 C70 105 75 90 94 79 C87 99 101 113 112 119 Q81 114 58 121Z M111 117 C125 100 133 86 152 81 C144 101 154 111 168 124 Q136 114 111 117Z M160 126 C176 111 185 101 199 103 C194 116 199 126 214 137 Q190 125 160 126Z" fill="#F5D4A0" strokeWidth="1.6"/>
    <path d="M58 121 C70 105 75 90 94 79 M111 117 C125 100 133 86 152 81 M160 126 C176 111 185 101 199 103" stroke="#6A3B20" strokeWidth="1.6"/>
    {Array.from({length:36},(_,i)=><path key={i} d={`M${29+i*5.2} ${144+Math.sin(i/8)*13}q4 8 6 18m-2 4 4 5`} strokeWidth=".85" opacity=".69"/>)}
    {Array.from({length:28},(_,i)=><path key={i} d={`M${35+i*6.6} ${152+Math.sin(i*.65)*8}l8 8`} strokeWidth=".7" opacity=".62"/>)}
    {Array.from({length:32},(_,i)=><path key={i} d={`M${37+i*5.8} ${128+Math.sin(i*2.1)*7}l2 3m2 2 1 2`} strokeWidth=".9" opacity=".66"/>)}
    <path d="M39 169 C87 194 171 192 213 158" strokeWidth="1.4"/>
  </g>
  <g transform="translate(6 -4) rotate(-23 36 132)" stroke="#754426">
    <path d="M24 187 Q29 102 55 11 M33 188 Q61 113 94 38" strokeWidth="2.4"/>
    {Array.from({length:8},(_,i)=><g key={i} transform={`translate(${33+i*2.7} ${119-i*13})`}><path d="M0 10 Q-21 2 -17 -15 Q0 -10 0 10 M0 10 Q22 -1 18 -18 Q5 -9 0 10" fill="#E0B36D" strokeWidth="1.3"/><path d="M-12 -8L-20 -27 M13 -9L23 -27 M-7 0L-12 -10 M6 0L13 -11" strokeWidth=".9"/></g>)}
    {Array.from({length:6},(_,i)=><g key={i} transform={`translate(${61+i*5.4} ${124-i*15})`}><path d="M0 9 Q-17 -2 -13 -15 Q2 -7 0 9 M0 9 Q18 0 17 -15 Q4 -8 0 9" fill="#E6C185" strokeWidth="1.15"/><path d="M-8 -8L-16 -24 M10 -8L19 -26" strokeWidth=".8"/></g>)}
  </g>
</g>}

export function BakerySign({data,view,lang,thumb=false}:{data:BakeryIdentity;view:BakeryView;lang:StudioLanguage;thumb?:boolean}){
  const l=bakeryLayout(data,lang), flat=view==='plat', night=view==='nuit', catalogue=view==='catalogue';
  const label=lang==='ar'?'لوحة مخبزة — معاينة توضيحية':'Le Fournil — aperçu indicatif';
  // Single live face. Identical geometry, text and palette in every view; illumination is exterior decoration.
  const face=<g data-studio-content="true" data-width={BAKERY_FACE.width} data-height={BAKERY_FACE.height}>
    <rect width="1200" height="300" fill={BAKERY_FACE.cream}/>
    <rect x="5" y="5" width="1190" height="290" fill="none" stroke={BAKERY_FACE.copper} strokeWidth="3"/>
    <path d="M32 17H1168Q1168 34 1183 34V266Q1168 266 1168 283H32Q32 266 17 266V34Q32 34 32 17Z" fill="none" stroke={BAKERY_FACE.brown} strokeWidth="2.3"/>
    {l.mark&&<g data-bakery-symbol="true">
      {data.logo?<image data-studio-logo="true" href={data.logo} x="46" y="36" width="294" height="228" preserveAspectRatio="xMidYMid meet"/>:<g transform="translate(64 40) scale(1.08)"><BreadMark/></g>}
      <path d="M365 42V258" stroke={BAKERY_FACE.brown} strokeWidth="1.8"/>
    </g>}
    {l.names.map(n=><text key={n.lang} data-studio-name={l.kind} x={n.x} y={n.y} fontFamily={n.lang==='fr'?"'Noto Serif', Georgia, serif":"'Noto Naskh Arabic', Arial, serif"} fontWeight="700" fontStyle={n.lang==='fr'?'italic':'normal'} fontSize={n.size} direction={n.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={BAKERY_FACE.brown}>{n.text}</text>)}
    {l.title&&<text data-studio-secondary="title" x={l.cx} y={l.titleY} fontFamily={lang==='ar'?"'Noto Naskh Arabic', Arial, serif":"'Noto Sans', Arial, sans-serif"} fontSize={l.titleSize} fontWeight="600" letterSpacing={lang==='fr'?1.2:0} textAnchor="middle" direction={lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" fill={BAKERY_FACE.brown}>{lang==='fr'?l.title.toLocaleUpperCase('fr-FR'):l.title}</text>}
    {l.adapt&&<rect x="9" y="9" width="1182" height="282" stroke="#b84b00" strokeWidth="2" strokeDasharray="10 6" fill="none"/>}
  </g>;
  // Scene coordinates are measured on the neutral illustration, not a real product specification.
  return <svg className="studio-sign studio-bakery-sign" data-bakery-model={BAKERY_MODEL} data-bakery-view={view} viewBox={flat?"0 0 1240 340":"100 45 1574 971"} role="img" aria-label={label}>
    {flat?<g><rect width="1240" height="340" fill="#f8f5ef"/><g transform="translate(20 20)">{face}</g></g>:<g>
      <image data-bakery-scene="common" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:night?'brightness(.43) saturate(.85)':catalogue?'saturate(.70) contrast(.98)':'saturate(1.12) contrast(1.035)'}}/>
      {night&&<g><rect x="0" y="0" width="1774" height="1016" fill="#19243b" opacity=".16"/><image data-bakery-scene-detail="true" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:"brightness(.88) saturate(1.2)",clipPath:"inset(58.27% 14.83% 8.07% 14.83%)"}}/><rect x="245" y="125" width="1299" height="331" fill="#ffcb78" opacity=".64" style={{filter:'blur(12px)'}}/></g>}
      <g transform="translate(247 129) scale(1.0775)">{face}</g>
      {night&&<rect x="248" y="130" width="1291" height="321" stroke="#FFCD7E" strokeWidth="4" fill="none" opacity=".85"/>}
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
