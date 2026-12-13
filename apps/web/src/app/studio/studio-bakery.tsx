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

// Construction strokes belong to the facade, never to the live customer face.
function SketchGuides(){return <g aria-hidden="true" fill="none" strokeLinecap="round">
  {/* Architectural construction strokes traced against the common scene. */}
  <g stroke="#50483D" strokeWidth="3.0" opacity=".86">
    <path d="M228 111H1558V473H228ZM241 122H1545V459H241M269 478H1506L1561 548H226ZM226 548V589H1561V548M268 590V963H1505V590M328 592V961M722 591V960M1069 591V960M1449 591V960M894 592V962"/>
    <path d="M276 850H721M1070 850H1497M342 741H711M1076 781H1439M349 791H711M1076 834H1439M344 862H712M344 878H510V932H344ZM530 878H708V932H530ZM1088 876H1244V932H1088ZM1263 876H1433V932H1263Z" strokeWidth="1.4"/>
    <path d="M757 610H878V937H757ZM909 610H1030V937H909ZM881 753V807M905 753V807M746 955H1045M99 965H1680M229 590L213 963M1562 591L1576 963" strokeWidth="1.3"/>
  </g>
  <g stroke="#6C5C4C" strokeWidth="1.35" opacity=".58">
    <path d="M101 103L1677 105M99 475L1680 477M97 590H1682M91 961H1683M228 60V1003M1558 60V1003M267 577L264 998M1505 575L1509 998M81 110L255 68M1504 68L1692 113M91 963L267 1006M1683 962L1506 1006"/>
    {Array.from({length:19},(_,i)=><path key={i} d={`M${102+i*6} ${600+i*14}l-27 39M${1673-i*6} ${600+i*14}l27 39M${293+i*66} 965l-35 26`} />)}
    <path d="M230 101L1559 99M226 477L1562 475M226 552L1561 554M269 966L1505 967" strokeWidth=".8"/>
  </g>
  <g stroke="#B77E4C" opacity=".62" strokeWidth="3.2"><path d="M102 90L288 48M109 108L321 58M1502 52L1681 104M1491 60L1692 118M107 943L284 1004M1669 945L1492 1004"/></g>
  <g fill="#C39660" opacity=".16" stroke="none"><path d="M270 480H1504L1542 540H244ZM336 596H716V850H336ZM1075 596H1443V850H1075ZM756 612H879V937H756ZM907 612H1031V937H907Z"/></g>
  <g fill="none" stroke="#6A5440" strokeWidth="1.4" opacity=".67">
    {Array.from({length:30},(_,i)=><path key={'a'+i} d={`M${270+i*41} 481l${(i-15)*.6} 66M${270+i*41} 552v35`}/>)}
    {[340,1080].map(x=><g key={x}>{Array.from({length:9},(_,i)=><path key={i} d={`M${x+9+i*39} 865l-7 81M${x+i*39} 945l14 -7M${x+9+i*39} 600l-7 248`} strokeWidth=".85"/>)}</g>)}
  </g>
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
    {flat?<g><rect width="1240" height="340" fill="#f8f5ef"/><rect x="22" y="25" width="1200" height="300" fill="#302013" opacity=".26" style={{filter:"blur(5px)"}}/><g transform="translate(20 20)">{face}</g></g>:<g>
      <image data-bakery-scene="common" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:night?'brightness(.32) saturate(.75)':catalogue?'grayscale(.95) sepia(.30) brightness(1.24) contrast(1.24)':'saturate(1.15) contrast(1.07)'}}/>
      {catalogue&&<g><rect width="1774" height="1016" fill="#FCF6E8" opacity=".56"/><SketchGuides/></g>}
      {night&&<g><rect x="0" y="0" width="1774" height="1016" fill="#172038" opacity=".12"/><image data-bakery-scene-detail="true" href="/visuals/studio/bou-common-scene.webp" x="0" y="0" width="1774" height="1016" preserveAspectRatio="none" style={{filter:"brightness(1.08) saturate(1.35)",clipPath:"inset(58.27% 14.83% 8.07% 14.83%)"}}/>{[170,1622].map(x=><g key={x} aria-hidden="true"><ellipse cx={x} cy="595" rx="55" ry="92" fill="#FFB15A" opacity=".40" style={{filter:"blur(25px)"}}/><ellipse cx={x} cy="603" rx="15" ry="30" fill="#FFE3AC" opacity=".7" style={{filter:"blur(8px)"}}/><rect x={x-10} y="572" width="20" height="54" rx="3" fill="#FFF0C6" opacity=".93"/></g>)}<rect x="245" y="125" width="1299" height="331" fill="#ffcb78" opacity=".88" style={{filter:'blur(18px)'}}/><path d="M262 459H1533" stroke="#FFC36C" strokeWidth="26" opacity=".57" style={{filter:"blur(16px)"}}/></g>}
      <g transform="translate(247 129) scale(1.0775)">{face}</g>
      {night&&<rect x="248" y="130" width="1291" height="321" stroke="#FFCD7E" strokeWidth="7" fill="none" opacity=".95"/>}
    </g>}
    {thumb&&<title>{label}</title>}
  </svg>;
}
