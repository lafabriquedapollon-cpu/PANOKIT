import type { ColorPreset, StudioLanguage, Template } from "./studio-renderer";

// Starting styles only. No material, dimensions, price or industrial approval is implied.
export const PREMIUM_PRESETS = [
  { id: "boutique", label: {fr:"Boutique · Noir & or",ar:"متجر · أسود وذهبي"}, activity:{fr:"Boutique",ar:"متجر"}, template:1, base:"anthracite", colors:{board:"#202124",lettering:"#F2D69B",accent:"#D8AC64"} },
  { id: "restaurant", label: {fr:"Restaurant · Bronze",ar:"مطعم · برونزي"}, activity:{fr:"Restaurant / Café",ar:"مطعم / مقهى"}, template:2, base:"bordeaux", colors:{board:"#63402E",lettering:"#FFF2D9",accent:"#EDBD83"} },
  { id: "clinic", label: {fr:"Cabinet · Ivoire",ar:"عيادة · عاجي"}, activity:{fr:"Cabinet dentaire",ar:"عيادة طب الأسنان"}, template:3, base:"ivoire", colors:{board:"#F1EDE5",lettering:"#303B43",accent:"#8C6039"} },
  { id: "pharmacy", label: {fr:"Pharmacie · Vert",ar:"صيدلية · أخضر"}, activity:{fr:"Pharmacie",ar:"صيدلية"}, template:4, base:"vert", colors:{board:"#10523F",lettering:"#FFFFFF",accent:"#A7E3BA"} },
] as const satisfies readonly {id:string;label:Record<StudioLanguage,string>;activity:Record<StudioLanguage,string>;template:Template;base:ColorPreset["id"];colors:{board:string;lettering:string;accent:string}}[];

export type PremiumPreset = (typeof PREMIUM_PRESETS)[number];
