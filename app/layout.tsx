import type { Metadata } from 'next';
import './globals.css';
import { Inter, IBM_Plex_Mono } from 'next/font/google';
import SiteChrome from './site-chrome';
const inter = Inter({ subsets: ['latin'], weight: ['400','500','600','700','800'], variable: '--font-inter', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400','500'], variable: '--font-mono', display: 'swap' });
const url='https://vigil-stellar-abdulsobs-projects.vercel.app';
export const metadata:Metadata={metadataBase:new URL(url),title:{default:'Vigil — Get flagged before Stellar DeFi risk becomes reality',template:'%s · Vigil'},description:'Get flagged before Stellar DeFi risk becomes reality. Vigil watches Stellar protocols, pools and contracts walletless, bug-hunts damaging configurations, flags material changes, and proves every flag with verifiable evidence.',keywords:['Stellar','DeFi','Blend','configuration verification','clearance'],alternates:{canonical:'/'},openGraph:{title:'Vigil — Stellar DeFi clearance',description:'Get flagged before Stellar DeFi configuration risk becomes reality.',url,siteName:'Vigil',type:'website',locale:'en_NG',images:[{url:'/opengraph-image',width:1200,height:630,alt:'Vigil Stellar DeFi clearance'}]},twitter:{card:'summary_large_image',title:'Vigil — Stellar DeFi clearance',description:'Preventive configuration verification for Stellar DeFi.',images:['/twitter-image']},icons:{icon:'/icon.svg',apple:'/icon.svg'},manifest:'/manifest.webmanifest'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" className={`${inter.variable} ${mono.variable}`}><body>{children}<SiteChrome/></body></html>}
