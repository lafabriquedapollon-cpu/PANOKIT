import type { StudioLanguage } from './studio-renderer';
import { BAKERY_FACE, BAKERY_MODEL, bakeryLayout, type BakeryIdentity, type BakeryView } from './studio-bakery-models';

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

// BOU-01 only: original architectural drawing, no baked-in sign or customer data.
// Parallel three-quarter projection with stable verticals, not a factory dimension.
function CatalogueSketch(){return <g data-bakery-scene="catalogue-r6" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
  <rect x="100" y="45" width="1574" height="971" fill="#FCF8EF"/>
  <g fill="none" stroke="#9E7650" strokeWidth="1.15" opacity=".36">
    <path d="M109 235L298 80L1652 201M108 911L278 786L1661 921M267 60V875M1628 159V986M125 154V816M113 786L1665 923M163 947L1623 972"/>
    {Array.from({length:17},(_,i)=><path key={i} d={`M${132+i*87} ${910+(i%3)*8}l${-42+(i%4)*8} 34`}/>)}
  </g>
  <g fill="none" stroke="#CE8348" opacity=".5"><path d="M120 119L273 63M138 126L327 70M1481 85L1644 120M1499 72L1651 107M114 862L252 965M1413 987L1647 948" strokeWidth="3.2"/><path d="M118 134L285 77M1521 82L1636 112M135 887L250 979M1450 981L1635 947" strokeWidth="1.1"/></g>
  <path d="M120 785L273 843L1630 948L1660 967L270 918L115 819Z" fill="#BDA789" opacity=".16"/>
  {/* Left return wall, roof and projected cornice; front has an independent plane. */}
  <g stroke="#514438" strokeWidth="2.2">
    <path d="M132 233L275 96V813L132 735Z" fill="#E8DCC8"/>
    <path d="M116 229L270 77L1646 196L1493 237L275 109Z" fill="#F3E8D8"/>
    <path d="M116 229L270 77L270 94L116 245Z" fill="#B9A98F"/>
    <path d="M132 246L275 111M132 265L275 130M132 720L275 797M132 731L275 809" fill="none"/>
    <path d="M163 338L246 265V568L163 610Z" fill="#C4B8A4"/>
    <path d="M174 344L235 290V559L174 592Z" fill="#E8E3D3"/>
    <path d="M202 320V577M174 453L235 411" fill="none"/>
    <path d="M176 356L210 325M179 377L228 334M178 547L232 491" stroke="#F9F4E8" strokeWidth="3"/>
    {Array.from({length:10},(_,i)=><path key={i} d={`M134 ${269+i*43}L157 ${249+i*43}M248 ${166+i*56}L274 ${143+i*56}`} strokeWidth=".85" opacity=".67"/>)}
    {Array.from({length:19},(_,i)=><path key={i} d={`M${135+(i%6)*18} ${646+Math.floor(i/6)*20+(i%6)*7}l18 -15`} strokeWidth="1" opacity=".52"/>)}
  </g>
  <g transform="matrix(1 .085 0 1 275 96)" stroke="#55483C" strokeWidth="2.1">
    <rect width="1360" height="717" fill="#F0E3CF"/>
    <rect x="-7" y="-19" width="1374" height="19" fill="#F9EFDE"/>
    <path d="M-5 2H1366M-2 13H1360M0 32H1360M0 701H1360M0 714H1360" fill="none"/>
    <rect x="22" y="44" width="1316" height="337" fill="#E4D2B9" strokeWidth="1.4"/>
    <path d="M15 37H1345M15 387H1345M22 44V381M1338 44V381" fill="none" strokeWidth="1.3"/>
    {/* Blank mounting field: the live master is painted later, outside this group. */}
    <path d="M25 391H1335L1360 467H0Z" fill="#E8D0A9"/>
    {Array.from({length:24},(_,i)=><path key={i} d={`M${25+i*56.8} 393L${i*59.1} 467`} fill="none" strokeWidth={i%3===0?1.6:.9} opacity=".8"/>)}
    <rect x="0" y="467" width="1360" height="24" fill="#C8A97F"/>
    <path d="M0 481H1360" fill="none" strokeWidth="1.4"/>
    {Array.from({length:24},(_,i)=><path key={i} d={`M${i*56.7} 468v12q8 13 19 5`} fill="none" strokeWidth=".9"/>)}
    {/* Display windows and double door. */}
    {[40,935].map(x=><g key={x} transform={`translate(${x} 500)`}>
      <rect width="385" height="184" fill="#B7A28A"/>
      <rect x="10" y="9" width="365" height="135" fill="#B9A993"/>
      <rect x="18" y="17" width="349" height="118" fill="#EAD7B6" strokeWidth="1.4"/>
      <path d="M18 59H367M18 98H367M18 134H367" stroke="#7A6048" strokeWidth="2.3"/>
      {[0,1].map(row=><g key={row}>{Array.from({length:7},(_,i)=><g key={i} transform={`translate(${36+i*47} ${row*39+41})`}>
        <path d="M-15 9Q-16 -12 0 -12Q19 -12 19 9Z" fill={row?'#C08B50':'#D9AB6A'} strokeWidth="1.2"/>
        <path d="M-7 -3l5 -5M1 -3l6 -5M9 -2l4 -4" fill="none" stroke="#F7E1B7" strokeWidth="1.4"/>
      </g>)}</g>)}
      <path d="M128 17V135M256 17V135" stroke="#655141" strokeWidth="4"/>
      <path d="M27 26L82 18M27 42L106 18M149 28L190 18M275 123L352 82" fill="none" stroke="#F9F1DF" strokeWidth="3" opacity=".75"/>
      <rect x="10" y="151" width="365" height="24" fill="#DBCBAD" strokeWidth="1.2"/>
    </g>)}
    <g transform="translate(456 500)">
      <rect width="448" height="201" fill="#A38A70"/>
      {[9,228].map(x=><g key={x} transform={`translate(${x} 9)`}>
        <rect width="211" height="185" fill="#B9A183"/>
        <rect x="9" y="8" width="193" height="123" fill="#DFD0B1" strokeWidth="1.8"/>
        <path d="M105 8V131M9 61H202M20 38L70 12M120 36L183 12" fill="none" strokeWidth="1.5"/>
        <rect x="14" y="144" width="183" height="31" fill="#C3AD90" strokeWidth="1.2"/>
      </g>)}
      <path d="M211 96V121M237 96V121" fill="none" stroke="#4D4034" strokeWidth="4"/>
    </g>
    {[0,430,911,1328].map(x=><g key={x} transform={`translate(${x} 494)`}><rect width="28" height="207" fill="#F6EAD6" strokeWidth="1.5"/><path d="M5 0V207M23 0V207" fill="none" strokeWidth=".8"/></g>)}
    <path d="M-4 718H1364L1371 733H-11Z" fill="#C9B69C" strokeWidth="1.4"/>
    <g stroke="#8C7357" strokeWidth=".9" opacity=".54">{Array.from({length:18},(_,i)=><path key={i} d={`M${12+i*74} 706l-6 10M${12+i*74} 24l14 4`}/>)}</g>
  </g>
  {/* Ground strokes and lightly washed planting, kept outside the panel. */}
  <g stroke="#6C5945" strokeWidth="1.4" opacity=".62" fill="none"><path d="M118 817L269 896L1639 973M124 828L270 910L1651 989M177 861L335 979M390 895L442 1005M1410 971L1446 1003M1532 974L1563 1001"/>{Array.from({length:26},(_,i)=><path key={i} d={`M${123+i*58} ${844+i*4.9}l-26 21m7 -4 20 -16`}/>)}</g>
  {[{x:232,y:831},{x:1591,y:925}].map(({x,y},i)=><g key={i} transform={`translate(${x} ${y})`} stroke="#685640" strokeWidth="1.5">
    <ellipse cy="12" rx="37" ry="9" fill="#BDAA8B" opacity=".3" stroke="none"/><path d="M-27 -39L-20 5Q0 15 20 5L27 -39Z" fill="#C8A47E"/><ellipse cy="-39" rx="27" ry="7" fill="#A48765"/>
    <path d="M0 -41V-116M-2 -58L-22 -87M0 -63L21 -99" fill="none" stroke="#6C6745" strokeWidth="2"/>
    {Array.from({length:13},(_,j)=><ellipse key={j} cx={Math.sin(j*2.4)*22} cy={-65-j*4.8} rx="10" ry="4.5" transform={`rotate(${j%2?32:-36} ${Math.sin(j*2.4)*22} ${-65-j*4.8})`} fill={j%2?'#A4A178':'#C6BE93'} strokeWidth=".8"/>)}
  </g>)}
</g>}

export function BakerySign({data,view,lang,thumb=false}:{data:BakeryIdentity;view:BakeryView;lang:StudioLanguage;thumb?:boolean}){
  const l=bakeryLayout(data,lang), flat=view==='plat', night=view==='nuit', catalogue=view==='catalogue';
  const label=lang==='ar'?'لوحة مخبزة — معاينة توضيحية':'Le Fournil — aperçu indicatif';
  // Single live face. Identical geometry, text and palette in every view; illumination is exterior decoration.
  const face=<g data-studio-content="true" data-width={BAKERY_FACE.width} data-height={BAKERY_FACE.height}>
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
  return <svg className="studio-sign studio-bakery-sign" data-bakery-model={BAKERY_MODEL} data-bakery-view={view} viewBox={flat?"0 0 1240 340":"100 45 1574 971"} role="img" aria-label={label}>
    {flat?<g><rect width="1240" height="340" fill="#f8f5ef"/><rect x="22" y="25" width="1200" height="300" fill="#302013" opacity=".26" style={{filter:"blur(5px)"}}/><g transform="translate(20 20)">{face}</g></g>:catalogue?<g><CatalogueSketch/><g data-bakery-projection="three-quarter" transform="matrix(1 .085 0 1 275 96)"><g transform="translate(33 51) scale(1.0775)">{face}</g></g></g>:<g>
      <image data-bakery-scene="common" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:night?'brightness(.32) saturate(.75)':'saturate(1.15) contrast(1.07)'}}/>
      {night&&<g><rect x="0" y="0" width="1774" height="1016" fill="#172038" opacity=".12"/><image data-bakery-scene-detail="true" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:"brightness(1.08) saturate(1.35)",clipPath:"inset(58.27% 14.83% 8.07% 14.83%)"}}/>{[170,1622].map(x=><g key={x} aria-hidden="true"><ellipse cx={x} cy="595" rx="55" ry="92" fill="#FFB15A" opacity=".40" style={{filter:"blur(25px)"}}/><ellipse cx={x} cy="603" rx="15" ry="30" fill="#FFE3AC" opacity=".7" style={{filter:"blur(8px)"}}/><rect x={x-10} y="572" width="20" height="54" rx="3" fill="#FFF0C6" opacity=".93"/></g>)}<rect x="245" y="125" width="1299" height="331" fill="#ffcb78" opacity=".88" style={{filter:'blur(18px)'}}/><path d="M262 459H1533" stroke="#FFC36C" strokeWidth="26" opacity=".57" style={{filter:"blur(16px)"}}/></g>}
      <g transform="translate(247 129) scale(1.0775)">{face}</g>
      {night&&<rect x="248" y="130" width="1291" height="321" stroke="#FFCD7E" strokeWidth="7" fill="none" opacity=".95"/>}
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
