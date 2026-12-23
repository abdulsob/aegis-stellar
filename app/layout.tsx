import './globals.css';
import { Inter, IBM_Plex_Mono } from 'next/font/google';
// Fonts are self-hosted by Next.js at build time: no external font requests at runtime.
const inter = Inter({ subsets: ['latin'], weight: ['400','500','600','700','800'], variable: '--font-inter', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400','500'], variable: '--font-mono', display: 'swap' });
export const metadata = { title: 'Aegis — Preventive DeFi Security', description: 'Establish whether a proposed collateral configuration is safe enough to proceed, before funds are exposed.' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${inter.variable} ${mono.variable}`}><body>{children}</body></html>;
}
