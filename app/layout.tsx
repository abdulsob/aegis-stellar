import './globals.css';
export const metadata = { title: 'Aegis — Preventive DeFi Security', description: 'Establish whether a proposed collateral configuration is safe enough to proceed, before funds are exposed.' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
