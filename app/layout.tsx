import './globals.css';
import { Inter, IBM_Plex_Mono, Zalando_Sans } from 'next/font/google';
// Fonts are self-hosted by Next.js at build time: no external font requests at runtime.
const inter = Inter({ subsets: ['latin'], weight: ['400','500','600','700','800'], variable: '--font-inter', display: 'swap' });
// Display face modelled on premium DeFi risk/security products: Sentora uses Zalando Sans Medium for headers; Chaos Labs uses AT Aero Medium (commercial) with Aeonik Fono + Inter. Zalando Sans is the freely licensable equivalent character: modern, symmetrical, forward.
const display = Zalando_Sans({ subsets: ['latin'], weight: ['500','600','700'], variable: '--font-display', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400','500'], variable: '--font-mono', display: 'swap' });
export const metadata = { icons: { icon: '/icon.svg' }, title: 'Vigil — Get flagged before Stellar DeFi risk becomes reality', description: 'Get flagged before Stellar DeFi risk becomes reality. Vigil watches Stellar protocols, pools and contracts walletless, bug-hunts damaging configurations, flags material changes, and proves every flag with verifiable evidence.' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${inter.variable} ${display.variable} ${mono.variable}`}><body>{children}</body></html>;
}
