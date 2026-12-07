import {notFound} from "next/navigation";
import Link from "next/link";
import {config} from "./config";
import {NativeAuth} from "./native-auth";
import styles from "./page.module.css";
export const dynamic="force-dynamic";
export const metadata={title:"PANOKIT — Connexion LAB",robots:{index:false,follow:false}};
export default function Page(){
 const c=config(process.env);if(!c)notFound();
 return <main className={styles.shell}><header><Link href="/" className="brand"><span className="brand-word">PANOKIT<span className="brand-swoosh"/></span></Link><span className={styles.lab}>PREVIEW · LAB</span></header><section className={styles.panel}><p className={styles.kicker}>ESPACE DE QUALIFICATION</p><h1>Connexion sécurisée</h1><p>Comptes de test existants uniquement. Aucun accès aux commandes, aux prix ni à la fabrication.</p><NativeAuth {...c}/></section></main>;
}
