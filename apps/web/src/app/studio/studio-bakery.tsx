import { PATISSERIE_MODEL, PatisserieSign, type PatisserieLayout } from './studio-bakery-patisserie';
import type { StudioLanguage } from './studio-renderer';
import { BAKERY_FACE, BAKERY_MODEL, bakeryLayout, type BakeryIdentity, type BakeryView, type BakeryModel } from './studio-bakery-models';

import { SIGNATURE_MODEL, SIGNATURE_FACE, signatureFont, signatureLayout, type SignatureLayout } from './studio-bakery-signature';

// Original, editable engraving inspired by the approved concept. Not a third-party logo.
function BreadMark(){return <g strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {/* Original etched round loaf and a fan of wheat, drawn in SVG. */}
  <g fill="none" stroke="#704522">
    {[{x:181,y:17,r:12},{x:194,y:34,r:28},{x:202,y:54,r:43}].map(({x,y,r},j)=><g key={j} transform={`translate(${x} ${y}) rotate(${r} 0 86)`}>
      <path d="M0 176Q-7 93 0 8" strokeWidth="2"/>
      {Array.from({length:8},(_,i)=><g key={i} transform={`translate(${Math.sin(i*.4)*-3} ${20+i*10})`}>
        <path d="M0 10Q-14 4 -12 -9Q-1 -7 0 10M0 10Q15 4 12 -9Q1 -7 0 10" fill="#D5A56B" strokeWidth="1.2"/>
        <path d="M-2 5L-17 -19M2 5L17 -19M-3 2L-8 -5M3 2L8 -5" strokeWidth=".85"/>
      </g>)}
    </g>)}
    <path d="M158 194Q199 185 239 155M159 199Q211 185 246 179" strokeWidth="1.8"/>
  </g>
  <g transform="translate(0 16)" stroke="#633517">
    <path d="M12 149C7 124 27 95 54 79C86 60 131 59 160 73C190 87 207 112 205 141C203 174 165 190 112 190C61 190 20 177 12 149Z" fill="#DAB17D" strokeWidth="2.9"/>
    <path d="M16 147C27 170 65 180 111 181C155 182 191 165 201 147C190 179 159 186 111 187C63 188 27 175 16 154Z" fill="#A16A38" strokeWidth="1.3"/>
    <path d="M23 132C38 100 70 78 111 74C139 71 161 79 176 91C143 81 113 84 87 92C61 101 39 115 23 132Z" fill="#F6DDB5" stroke="none"/>
    {[{x:48,y:107,r:-25},{x:88,y:91,r:-12},{x:131,y:93,r:9}].map(({x,y,r},i)=><g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
      <path d="M-8 24C-3 8 9 -8 25 -21C18 -4 20 9 30 18C16 17 5 20 -8 24Z" fill="#F6DDB5" strokeWidth="1.6"/>
      <path d="M-8 24Q3 0 25 -21M-1 20Q6 5 16 -5M8 17L17 9" fill="none" strokeWidth="1.2"/>
    </g>)}
    {Array.from({length:33},(_,i)=>{const x=23+i*5.25,y=148+25*Math.sin(Math.PI*i/32);return <path key={'h'+i} d={`M${x} ${y-15}l7 10m-6 -4 10 10m-12 -1 7 6m-3 -9 7 -8`} strokeWidth=".95" opacity=".83" fill="none"/>})}
    {Array.from({length:52},(_,i)=>{const x=30+(i%13)*12.3,y=115+Math.floor(i/13)*9+Math.sin(i*2.1)*3;return <path key={'s'+i} d={`M${x} ${y}l1.8 -1.2m1.5 4 1 -1`} strokeWidth="1.1" opacity=".64"/>})}
    <path d="M18 152Q101 202 200 151M22 160Q100 202 192 166" fill="none" strokeWidth="1.3"/>
    {Array.from({length:25},(_,i)=><path key={'g'+i} d={`M${19+i*7.4} ${185+4*Math.sin(i*.5)}l-12 5`} strokeWidth="1.1" opacity=".64"/>)}
  </g>
</g>}

// Exact wheat paths and palette from the approved BOU-02 V1 vector face.
function SignatureMark(){return <g fill="none" stroke={SIGNATURE_FACE.accent} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M183 246Q186 153 182 63" strokeWidth="5.5"/><path d="M183 230Q160 194 134 170M183 218Q211 181 234 159" strokeWidth="3.5"/>
  <path d="M182 66Q161 43 183 30Q203 44 182 66Z" fill={SIGNATURE_FACE.accent} stroke="none"/>
  {Array.from({length:6},(_,i)=><g key={i} transform={`translate(${182+i*.25} ${78+i*24}) scale(${1-i*.055})`}><path d="M-2 20C-33 16 -44 -1 -47 -18C-18 -14 -5 1 -2 20ZM2 20C33 16 44 -1 47 -18C18 -14 5 1 2 20Z" fill={SIGNATURE_FACE.accent} stroke="none"/></g>)}
</g>}
function SignatureFace({data,layout:l}:{data:BakeryIdentity;layout:SignatureLayout}){return <g data-studio-content="true" data-width={1200} data-height={300}>
  <rect width="1200" height="300" fill={SIGNATURE_FACE.board}/><rect x="9" y="9" width="1182" height="282" fill="none" stroke={SIGNATURE_FACE.accent} strokeWidth="3"/>
  {l.mark&&<g data-bakery-symbol="true">{data.logo?<image data-studio-logo="true" href={data.logo} x="84" y="48" width="200" height="204" preserveAspectRatio="xMidYMid meet"/>:<SignatureMark/>}<path d="M343 50V250" stroke={SIGNATURE_FACE.accent} strokeWidth="2" opacity=".7"/></g>}
  {l.names.map(n=><text key={n.lang} data-studio-name={l.kind} x={n.x} y={n.y} fontFamily={signatureFont(n.lang)} fontWeight={n.weight} fontSize={n.size} direction={n.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={SIGNATURE_FACE.lettering}>{n.text}</text>)}
  {l.title.text&&<text data-studio-secondary="title" x={l.title.x} y={l.title.y} fontFamily={signatureFont(l.title.lang)} fontWeight={l.title.weight} fontSize={l.title.size} direction={l.title.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={SIGNATURE_FACE.lettering}>{l.title.text}</text>}
  {l.adapt&&<rect x="14" y="14" width="1172" height="272" stroke="#E6B45A" strokeWidth="2" strokeDasharray="10 6" fill="none"/>}
</g>}

// BOU-01 catalogue only: approved neutral illustration, never the customer face.
// The existing SVG master and projection below remain the sole source of identity.
function CatalogueSketch(){return <image data-bakery-scene="catalogue-hd-r8" href="/visuals/studio/bou-catalogue-hd.webp" x="100" y="45" width="1574" height="971" preserveAspectRatio="none" aria-hidden="true"/>}

export function BakerySign({data,view,lang,thumb=false,model=BAKERY_MODEL,signature,patisserie}:{data:BakeryIdentity;view:BakeryView;lang:StudioLanguage;thumb?:boolean;model?:BakeryModel;signature?:SignatureLayout;patisserie?:PatisserieLayout}){
  if(model===PATISSERIE_MODEL)return <PatisserieSign data={data} view={view} lang={lang} thumb={thumb} layout={patisserie}/>;
  const l=bakeryLayout(data,lang), flat=view==='plat', night=view==='nuit', catalogue=view==='catalogue';
  const isSignature=model===SIGNATURE_MODEL;
  const label=lang==='ar'?'لوحة مخبزة — معاينة توضيحية':isSignature?'Maison du Pain — aperçu indicatif':'Le Fournil — aperçu indicatif';
  // Single live face. Identical geometry, text and palette in every view; illumination is exterior decoration.
  const face=isSignature?<SignatureFace data={data} layout={signature??signatureLayout(data,lang)}/>:<g data-studio-content="true" data-width={BAKERY_FACE.width} data-height={BAKERY_FACE.height}>
    <rect width="1200" height="300" fill={BAKERY_FACE.cream}/>
    <rect x="5" y="5" width="1190" height="290" fill="none" stroke={BAKERY_FACE.copper} strokeWidth="5"/><path d="M7 293H1193V7" fill="none" stroke="#84512C" strokeWidth="1.5"/><path d="M7 292V7H1192" fill="none" stroke="#FFFAEA" strokeWidth="2"/>
    <path d="M32 17H1168Q1168 34 1183 34V266Q1168 266 1168 283H32Q32 266 17 266V34Q32 34 32 17Z" fill="none" stroke={BAKERY_FACE.brown} strokeWidth="2.3"/><path d="M39 25H1161Q1161 41 1175 41V259Q1161 259 1161 275H39Q39 259 25 259V41Q39 41 39 25Z" fill="none" stroke={BAKERY_FACE.copper} strokeWidth="1.2"/>
    {l.mark&&<g data-bakery-symbol="true">
      {data.logo?<image data-studio-logo="true" href={data.logo} x="46" y="36" width="294" height="228" preserveAspectRatio="xMidYMid meet"/>:<g transform="translate(62 29) scale(1.04)"><BreadMark/></g>}
      <path d="M365 42V258" stroke={BAKERY_FACE.brown} strokeWidth="1.8"/>
    </g>}
    {l.names.map(n=><text key={n.lang} data-studio-name={l.kind} x={n.x} y={n.y} fontFamily={n.lang==='fr'?"'Noto Serif', Georgia, serif":"'Noto Naskh Arabic', Arial, serif"} fontWeight={n.lang==='fr'?'600':'700'} fontStyle={n.lang==='fr'?'italic':'normal'} fontSize={n.size} direction={n.lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" textAnchor="middle" fill={BAKERY_FACE.brown}>{n.text}</text>)}
    {l.title&&<text data-studio-secondary="title" x={l.cx} y={l.titleY} fontFamily={lang==='ar'?"'Noto Naskh Arabic', Arial, serif":"'Noto Serif', Georgia, serif"} fontSize={l.titleSize} fontWeight={lang==='fr'?'500':'600'} fontStyle={lang==='fr'?'italic':'normal'} letterSpacing={lang==='fr'?.15:0} textAnchor="middle" direction={lang==='ar'?'rtl':'ltr'} unicodeBidi="plaintext" fill={BAKERY_FACE.brown}>{l.title}</text>}
    {l.adapt&&<rect x="9" y="9" width="1182" height="282" stroke="#b84b00" strokeWidth="2" strokeDasharray="10 6" fill="none"/>}
  </g>;
  // Scene coordinates are measured on the neutral illustration, not a real product specification.
  return <svg className="studio-sign studio-bakery-sign" data-bakery-model={model} data-bakery-view={view} viewBox={flat?"0 0 1240 340":"100 45 1574 971"} role="img" aria-label={label}>
    {flat?<g><rect width="1240" height="340" fill="#f8f5ef"/><rect x="22" y="25" width="1200" height="300" fill="#302013" opacity=".26" style={{filter:"blur(5px)"}}/><g transform="translate(20 20)">{face}</g></g>:catalogue?<g><CatalogueSketch/><g data-bakery-projection="three-quarter" transform="matrix(1 .085 0 1 275 96)"><g transform="translate(33 51) scale(1.0775)">{face}</g></g></g>:<g>
      <image data-bakery-scene="common" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:night?(isSignature?'brightness(.36)':'brightness(.32) saturate(.75)'):(isSignature?'none':'saturate(1.15) contrast(1.07)')}}/>
      {night&&<g><rect x="0" y="0" width="1774" height="1016" fill="#172038" opacity=".12"/><image data-bakery-scene-detail="true" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:isSignature?'brightness(.88)':"brightness(1.08) saturate(1.35)",clipPath:"inset(58.27% 14.83% 8.07% 14.83%)"}}/>{[170,1622].map(x=><g key={x} aria-hidden="true"><ellipse cx={x} cy="595" rx="55" ry="92" fill="#FFB15A" opacity=".40" style={{filter:"blur(25px)"}}/><ellipse cx={x} cy="603" rx="15" ry="30" fill="#FFE3AC" opacity=".7" style={{filter:"blur(8px)"}}/><rect x={x-10} y="572" width="20" height="54" rx="3" fill="#FFF0C6" opacity=".93"/></g>)}<rect x="245" y="125" width="1299" height="331" fill="#ffcb78" opacity=".88" style={{filter:'blur(18px)'}}/><path d="M262 459H1533" stroke="#FFC36C" strokeWidth="26" opacity=".57" style={{filter:"blur(16px)"}}/></g>}
      <g transform="translate(247 129) scale(1.0775)">{face}</g>
      {night&&<rect x="248" y="130" width="1291" height="321" stroke="#FFCD7E" strokeWidth="7" fill="none" opacity=".95"/>}
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
