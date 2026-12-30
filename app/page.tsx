'use client';
import { useEffect, useRef, useState } from 'react';

// Magnitude-aware money: never $0 for a real sub-dollar cost, never $-0.
const $ = (n: any) => {
  if (n == null || !isFinite(n)) return '—';
  const abs = Math.abs(n);
  const body = abs < 1 ? abs.toFixed(4) : abs < 100 ? abs.toFixed(2) : Math.round(abs).toLocaleString('en-GB');
  if (parseFloat(body.replace(/,/g, '')) === 0) return '$0';
  return (n < 0 ? '-$' : '$') + body;
};
const price = (n: any) => (n == null || !isFinite(n) ? '—' : '$' + Number(n).toFixed(4));
const pct = (n: any, dp = 1) => (n == null || !isFinite(n) ? '—' : (n * 100).toFixed(dp) + '%');
const fmtDate = (iso: any) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const f = (tz: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);
  return `${f('Africa/Lagos')} WAT (${f('UTC')} UTC)`;
};
const ORACLE_LABEL: Record<string, string> = {
  'dex-vwap': 'Single Stellar DEX market price (VWAP)',
  'multi-source': 'Multiple independent sources',
};
const GUARD_LABEL: Record<string, string> = {
  'previous-window': 'Against previous price window only',
  reference: 'Against independent reference price',
  none: 'No deviation guard',
};
const BASIS_LABEL: Record<string,string> = { observed:'Seen live', identified:'Worked out from live data',
  simulated:'Simulated', modelled:'Modelled', assumed:'Assumption, labelled', unknown:'Not known yet' };
const basisLabel = (b:any) => BASIS_LABEL[String(b||'').toLowerCase()] || 'Checked live';
const supportLabel = (v:any) => ({ 'fully investigated':'Fully checked', supported:'Checked',
  classified:'Identified', identified:'Identified', discovered:'Found, not yet checked' } as any)[String(v||'').toLowerCase()] || 'Checked';
const shortAddr = (a:any) => { const v=String(a||''); return v.length>14 ? v.slice(0,6)+'…'+v.slice(-4) : v; };
function Detail({ title, children }: { title: string; children: any }) {
  return <details className="detail"><summary>{title}</summary><div className="detail-body">{children}</div></details>;
}
const plain = (s: string) => String(s).replace(/>=/g, '≥').replace(/(\d)x\b/g, '$1×')
  .replace(/dex-vwap/g, 'single-DEX VWAP').replace(/previous-window/g, 'previous-price-window')
  .replace(/multi-source not-cheap/g, 'multiple independent sources, not cheaply manipulable');

const CONTRACT_ID = 'CCNSA73PPIKJL4NTMLPZYAZIP2NRYQSXASOIWIFHMTHKSX7VEMNIELT2';
const RECORD_TX = '428b51836bc3a5e2c770c027681cf2863f144f9a525b5eedb777f4473aa6c1df';
const RECORDED_HASH = '826e13174c0629f024ac22a448b43cecd2ece6dfcdcf1a3cb6f073f108aa4f1a';
const EXPLORER = 'https://stellar.expert/explorer/testnet';

const GROUPS: { label: string; views: View[] }[] = [
  { label: 'Get flagged', views: ['flags', 'overview'] },
  { label: 'Investigate', views: ['investigations', 'assess', 'results', 'verify'] },
  { label: 'Prove', views: ['reports', 'evidence'] },
];
type View = 'overview' | 'assess' | 'results' | 'investigations' | 'flags' | 'verify' | 'reports' | 'evidence';
const LABELS: Record<View, string> = {
  overview: 'Start here', assess: 'Test a setup', results: 'Results',
  investigations: 'Check something', flags: 'Alerts', verify: 'Safeguard test', reports: 'Reports', evidence: 'Proof',
};
const STAGES = [
  'Reading the live Testnet pool…',
  'Finding Blend pools live…',
  'Checking the price source and market liquidity…',
  'Stress-testing the setup…',
  'Testing safeguards…',
];

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn ghost small-btn" aria-label={`Copy ${label}`}
      onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { setDone(false); } }}>
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}
function HashRow({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="hashrow">
      <p className="small hashlabel">{label}</p>
      <div className="hashline"><code className="hash">{value}</code><CopyButton value={value} label={label} />
        {href && <a className="btn ghost small-btn" href={href} target="_blank" rel="noreferrer">View on explorer</a>}</div>
    </div>
  );
}
function StatusChip({ label }: { label: string }) {
  const k = /frozen/i.test(label) ? 'frozen' : /ice/i.test(label) ? 'ice' : /active/i.test(label) ? 'active' : 'unknown';
  return <span className={`status-chip ${k}`}><span className="chip-dot" />{label}</span>;
}
function CompareBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  const w = max > 0 && isFinite(value) ? Math.max(0.6, Math.min(100, (Math.abs(value) / max) * 100)) : 0.6;
  return <div className="compare-row"><div className="compare-head"><span>{label}</span><b className={tone}>{$(value)}</b></div>
    <div className="compare-track" role="img" aria-label={`${label}: ${$(value)}`}><div className={`compare-fill ${tone}`} style={{ width: w + '%' }} /></div></div>;
}

function ShieldMark(){return <svg width="42" height="42" viewBox="0 0 100 100" fill="none" role="img" aria-label="Vigil Flag V logo"><path d="M22 14 V86" stroke="#0B1F4A" strokeWidth="9" strokeLinecap="round"/><path d="M22 18 L78 30 L22 46 Z" fill="#E5484D"/><path d="M38 58 L54 86 L70 58" fill="none" stroke="#0B1F4A" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/></svg>;}
// Log-scale exposure graphic: sustaining cost vs gross vs potential net, live values.
function ExposureScale({cost,gross,net}:{cost:number;gross:number;net:number}){
  const vals=[{l:'Sustain cost',v:cost,c:'#9a6206'},{l:'Gross extractable',v:gross,c:'#c62f3b'},{l:'Potential net',v:net,c:'#1d3fe0'}];
  const max=Math.max(...vals.map(x=>Math.abs(x.v)),1);const min=0.01;
  const x=(v:number)=>40+((Math.log10(Math.max(Math.abs(v),min))-Math.log10(min))/(Math.log10(max)-Math.log10(min)))*500;
  return <div className="viz"><div className="viz-title"><span className="pairlabel">Exposure scale · simulated</span><span className="small">log scale</span></div>
  <svg viewBox="0 0 580 190" role="img" aria-label={`Sustaining cost ${$(cost)}, gross extractable ${$(gross)}, potential net ${$(net)}`}>
  {[0.01,0.1,1,10,100,1000,10000,100000].filter(t=>t<=max*1.4).map(t=><g key={t}><line x1={x(t)} y1="18" x2={x(t)} y2="150" stroke="#dbe1ee"/><text x={x(t)} y="168" fill="#7c87a6" fontSize="10" textAnchor="middle" fontFamily="monospace">${t>=1000?(t/1000)+'k':t}</text></g>)}
  {vals.map((d,i)=><g key={d.l}><text x="40" y={38+i*42} fill="#4c5878" fontSize="12">{d.l}</text>
  <rect x="40" y={46+i*42} width={Math.max(4,x(d.v)-40)} height="13" rx="6.5" fill={d.c} opacity=".92"/>
  <circle cx={x(d.v)} cy={52.5+i*42} r="5" fill="#fff" stroke={d.c} strokeWidth="2.5"/>
  <text x={x(d.v)>430?x(d.v)-12:x(d.v)+12} y={57+i*42} fill="#0b1230" fontSize="13" fontWeight="700" textAnchor={x(d.v)>430?"end":"start"}>{$(d.v)}</text></g>)}
  </svg><p className="viz-note">The gap is the finding: sustaining a manipulated oracle price costs orders of magnitude less than the value it can unlock. Simulated, conditional, before unverified exit costs.</p></div>;
}
// Liquidity depth graphic from live observed metrics.
function DepthViz({depthUsd,top3,coverage,bidLevels,askLevels}:{depthUsd:number;top3:number;coverage:number;bidLevels:number;askLevels:number}){
  const cov=isFinite(coverage)?coverage:0;const covW=Math.min(100,(cov/2)*100);
  return <div className="viz"><div className="viz-title"><span className="pairlabel">Executable liquidity · observed live</span><span className="small">USTRY/USDC</span></div>
  <svg viewBox="0 0 580 170" role="img" aria-label={`Bid depth within 20 percent ${$(depthUsd)}, top 3 bids ${pct(top3,2)}, coverage ${cov.toFixed(2)} times`}>
  <text x="0" y="20" fill="#4c5878" fontSize="12">Bid depth within 20% of oracle</text><text x="580" y="20" fill="#0b1230" fontSize="15" fontWeight="700" textAnchor="end">{$(depthUsd)}</text>
  <rect x="0" y="30" width="580" height="14" rx="7" fill="#e8edfa"/><rect x="0" y="30" width={580*Math.min(1,top3||0)} height="14" rx="7" fill="#f5b84c"/>
  <text x="0" y="64" fill="#4c5878" fontSize="12">Top 3 bids share of depth</text><text x="580" y="64" fill="#f5b84c" fontSize="15" fontWeight="700" textAnchor="end">{pct(top3,2)}</text>
  <text x="0" y="100" fill="#4c5878" fontSize="12">Coverage vs honest capacity (preventive threshold 2.00×)</text><text x="580" y="100" fill="#0b1230" fontSize="15" fontWeight="700" textAnchor="end">{isFinite(coverage)?coverage.toFixed(2)+'×':'—'}</text>
  <rect x="0" y="110" width="580" height="14" rx="7" fill="#e8edfa"/><rect x="0" y="110" width={580*covW/100} height="14" rx="7" fill={cov>=2?'#3ddc97':'#c62f3b'}/>
  <line x1="580" y1="104" x2="580" y2="132" stroke="#0b1230" strokeWidth="2"/><text x="580" y="150" fill="#7c87a6" fontSize="10" textAnchor="end" fontFamily="monospace">2.00× THRESHOLD</text>
  </svg><p className="viz-note">{bidLevels} bid levels and {askLevels} ask levels seen in the live market at assessment time. Concentrated depth can be withdrawn; coverage at exactly the threshold leaves no margin.</p></div>;
}


function HuntPanel({ hunt, title }: { hunt: any; title: string }) {
  const [open, setOpen] = useState(false);
  if (!hunt) return null;
  const checks = hunt.checks || [];
  return <div className="hunt">
    <div className="cardhead"><h3>{title}</h3><span className="tag crit">{hunt.triggered} NEED ATTENTION</span><span className="tag med">{hunt.unknown} NOT KNOWN</span></div>
    <p className="sub">{hunt.reading}</p>
    <Detail title={`Connected parts (${hunt.connectedParts.nodes.length}) — how this can fail together`}>
    <div className="parts">{hunt.connectedParts.nodes.map((n: any) =>
      <div className="part" key={n.id}><b>{n.label}</b><span className="small">{n.evidence} · {basisLabel(n.basis)}</span></div>)}</div>
    {hunt.connectedParts.edges.length > 0 && <p className="small">{hunt.connectedParts.edges.map((e: any) => `${String(e.from).slice(0,18)} —${e.relation}→ ${String(e.to).slice(0,18)}`).join(' · ')}</p>}
    <p className="small"><b>Not known yet:</b> {hunt.connectedParts.unknowns.join(' ')}</p></Detail>
    <h4>Checks that need attention</h4>
    {(open ? checks : checks.filter((c: any) => c.status === 'triggered')).map((c: any) =>
      <div className="check" key={c.id}><p><span className={`tag ${c.severity === 'critical' ? 'crit' : c.severity === 'high' ? 'high' : 'med'}`}>{c.severity.toUpperCase()}</span>
      <span className={`tag ${c.status === 'triggered' ? 'crit' : c.status === 'clear' ? 'obs' : 'med'}`}>{c.status === 'triggered' ? 'NEEDS ATTENTION' : c.status === 'clear' ? 'CLEAR' : 'NOT KNOWN'}</span> <b>{c.title}</b></p>
      <p className="small">{plain(c.evidence)} <span className="faint">· {basisLabel(c.basis)}</span></p>
      <Detail title="What would clear this, and the fix">
      <p className="small"><b>Cleared by:</b> {c.invalidation}</p>
      <p className="small"><b>Fix:</b> {c.remediation}</p></Detail></div>)}
    <button className="btn ghost small-btn" onClick={() => setOpen(!open)}>{open ? 'Show only what needs attention' : `Show all ${checks.length} checks`}</button>
    {hunt.damageScenarios?.scenarios?.length > 0 && <Detail title="Damage scenarios — what happens if the configuration changes"><h4>Configuration damage scenarios</h4>
      <div className="scroll"><table><thead><tr><th>Scenario</th><th>Change</th><th>Verdict</th><th className="num">Attacker profit</th><th className="num">Potential net*</th><th className="num">Coverage</th></tr></thead>
      <tbody>{hunt.damageScenarios.scenarios.map((x: any) => <tr key={x.name}><td><b>{x.name}</b></td><td className="small">{x.change}</td>
        <td className={x.verdict}><b>{x.verdict}</b></td><td className="num">{$(x.attackerProfitUsd)}</td><td className="num">{$(x.netExtractionUsd)}</td><td className="num">{x.coverage ?? '—'}×</td></tr>)}</tbody></table></div>
      <p className="small">*Potential net after surrendered collateral, before unverified exit costs. {hunt.damageScenarios.limits}</p></Detail>}
    {hunt.liquidation?.shocks?.length > 0 && <Detail title="Liquidation stress — if the price falls"><h4>Liquidation stress (price shocks)</h4>
      <div className="scroll"><table><thead><tr><th>Price drop</th><th className="num">Collateral value</th><th className="num">Health proxy</th><th className="num">Executable proceeds</th><th className="num">Shortfall</th></tr></thead>
      <tbody>{hunt.liquidation.shocks.map((x: any) => <tr key={x.priceDropPct}><td>-{x.priceDropPct}%</td><td className="num">{$(x.collateralValueUsd)}</td>
        <td className="num">{x.healthProxy ?? '—'}</td><td className="num">{$(x.executableProceedsUsd)}</td><td className="num">{$(x.shortfallVsDebtUsd)}</td></tr>)}</tbody></table></div>
      <p className="small">{hunt.liquidation.limits}</p></Detail>}
  </div>;
}
function ComparePanel({ options }: { options: { label: string; data: any }[] }) {
  const avail = options.filter(o => o.data);
  const [ai, setAi] = useState(0); const [bi, setBi] = useState(1); const [out, setOut] = useState<any>(null); const [err, setErr] = useState('');
  if (avail.length < 2) return <div className="card"><h2>Compare workspace</h2><p className="sub">Run one more check, then compare them side by side.</p></div>;
  async function run() {
    setErr('');
    const r = await fetch('/api/compare', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: avail[Math.min(ai, avail.length - 1)].data, b: avail[Math.min(bi, avail.length - 1)].data }) });
    const j = await r.json(); if (!r.ok) setErr(j.error || 'Compare failed'); else setOut(j);
  }
  return <div className="card"><h2>Compare two checks</h2>
    <div className="inv-row">
      <label className="sr-only" htmlFor="cmp-a">First report</label>
      <select id="cmp-a" value={ai} onChange={e => setAi(+e.target.value)}>{avail.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}</select>
      <label className="sr-only" htmlFor="cmp-b">Second report</label>
      <select id="cmp-b" value={bi} onChange={e => setBi(+e.target.value)}>{avail.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}</select>
      <button className="btn" onClick={run}>Compare</button></div>
    {err && <p className="note" role="alert">{err}</p>}
    {out && <><div className="scroll"><table><thead><tr><th>Field</th><th>{out.a.label} ({out.a.verdict})</th><th>{out.b.label} ({out.b.verdict})</th><th className="num">Delta</th></tr></thead>
      <tbody>{out.rows.map((r: any) => <tr key={r.field}><td>{r.field}</td><td className="num">{$(r.a)}</td><td className="num">{$(r.b)}</td><td className="num">{r.delta == null ? '—' : $(r.delta)}</td></tr>)}</tbody></table></div>
      <p className="small">Findings only in A: {out.findingsOnlyA.join(', ') || 'none'} · only in B: {out.findingsOnlyB.join(', ') || 'none'}<br />
      Triggered checks only in A: {out.checksOnlyA.join(', ') || 'none'} · only in B: {out.checksOnlyB.join(', ') || 'none'}<br />{out.reading}</p></>}
  </div>;
}

function NextStep({ text, onClick }: { text: string; onClick: () => void }) {
  return <div className="nextstep"><button className="btn" onClick={onClick}>{text} →</button></div>;
}



// Protocol-neutral investigation workspace: sections adapt per target kind
// (lending / AMM / issuer / DEX / unknown). No Blend fields for AMM/issuer.
function InvestigationWorkspace({ inv }: { inv: any }) {
  if (!inv) return null;
  const m = inv.economicModel?.metrics || {};
  const scalars = Object.entries(m).filter(([, v]) => v == null || ['string','number','boolean'].includes(typeof v));
  const fmt = (v: any, k?: string) => v == null ? 'unknown'
    : typeof v === 'number' && k && /usd$/i.test(k) ? $(v)
    : typeof v === 'number' && k === 'supplyCap' && v > 1e15 ? 'effectively uncapped'
    : typeof v === 'number' ? v.toLocaleString('en-GB', { maximumFractionDigits: 6 }) : String(v);
  return <div className="card investigation-workspace">
    <div className="cardhead"><h2>{inv.target.label}</h2>
      <span className="tag obs">{inv.network.label}{inv.network.historical ? ' · HISTORICAL' : ''}</span></div>
    <p className="small">{inv.identification.classification} · Adapter {inv.adapter.id} {inv.adapter.version} ·
      Support reached: <b>{inv.support.level}</b> · {fmtDate(inv.evidence.fetchedAt)}</p>
    <p className="small" aria-label="Support levels">{inv.support.achieved.map((l: string) =>
      <span key={l} className="tag obs" style={{marginRight:4}}>{l}</span>)}
      {inv.support.notAchieved.map((l: string) =>
      <span key={l} className="tag med" style={{marginRight:4}}>{l} — not reached</span>)}</p>
    <p className="small">Workspace: {inv.workspace.sections.join(' → ')}</p>
    <p className="small">Discovery: {inv.discovery.method}. Coverage: {inv.discovery.coverage}.</p>
    <h3>Findings</h3>
    {inv.findings.map((f: any) => <p key={f.id}>
      <span className={`tag ${f.severity === 'critical' ? 'crit' : f.severity === 'high' ? 'high' : 'med'}`}>{f.severity.toUpperCase()}/{f.status.toUpperCase()}</span>{' '}
      <b>{f.title}.</b> {f.evidence}<br /><span className="small">Cleared by: {f.invalidation}</span></p>)}
    {inv.economicModel && <><h3>Economic model — {inv.economicModel.kind}</h3>
      <p className="sub">{inv.economicModel.scenario || inv.economicModel.reason || ''}</p>
      {scalars.length > 0 && <div className="scroll"><table><tbody>
        {scalars.map(([k, v]: any) => <tr key={k}><td>{k}</td><td className="num">{fmt(v, k)}</td></tr>)}
      </tbody></table></div>}
      {Array.isArray(m.trades) && <div className="scroll"><table><thead><tr>
        <th>Trade (% of reserve A)</th><th className="num">Input A</th><th className="num">Output B</th><th className="num">Price impact</th></tr></thead>
        <tbody>{m.trades.map((t: any) => <tr key={t.tradeFractionOfReserveA}>
          <td>{t.tradeFractionOfReserveA * 100}%</td><td className="num">{fmt(t.inputA)}</td>
          <td className="num">{fmt(t.outputB)}</td><td className="num">{t.priceImpactPct}%</td></tr>)}</tbody></table></div>}
      <Detail title="Model assumptions"><ul className="assumptions">
        {inv.economicModel.assumptions.map((x: string) => <li key={x}>{x}</li>)}</ul></Detail></>}
    {inv.safeguardTests?.length > 0 && <><h3>Safeguard rerun — same scenario, preserved assumptions</h3>
      {inv.safeguardTests.map((t: any) => <div key={t.name}><p className="small">Safeguard state: proposed {t.state?.proposed?'yes':'no'} · simulated {t.state?.simulated?'yes':'no'} · observed on-chain {t.state?.observedOnChain?'yes':'no — not claimed'} · same-scenario rerun {t.state?.sameScenarioRerun?'yes':'no'} · independently verified {t.state?.independentlyVerified?'yes':'no — report hash verifies integrity only'}</p>
        <p><b>{t.name}.</b> {t.change}</p>
        <div className="scroll"><table><tbody>
          <tr><th></th><th>Before</th><th>After safeguard</th></tr>
          {Object.keys(t.before).map(k => <tr key={k}><td>{k}</td>
            <td className="num">{fmt(t.before[k], k)}</td><td className="num">{fmt(t.after[k], k)}</td></tr>)}
          <tr><td>Verdict</td><td>{t.verdictBefore}</td><td>{t.verdictAfter}</td></tr>
        </tbody></table></div>
        <p className="small">{t.rerun}</p></div>)}</>}
    {inv.recommendations?.length > 0 && <><h3>Recommendations</h3>
      {inv.recommendations.map((r: string) => <p key={r}>• {r}</p>)}</>}
    <Detail title="Evidence, reproduction and integrity">
      <p className="small">Network {inv.network.label} · Adapter {inv.adapter.id} {inv.adapter.version} ·
        Methodology {inv.evidence.methodology} · Fetched {fmtDate(inv.evidence.fetchedAt)}</p>
      <p className="small">Sources: {inv.evidence.sources.join('; ')}</p>
      <p className="small">Adapter limits: {inv.adapter.limits.join('; ')}</p>
      <p className="small">Reproduce: {inv.verification.reproduction.steps.join(' ')}</p>
      <p className="small">{inv.verification.integrityClaim} {inv.verification.findingsClaim}</p>
    </Detail>
  </div>;
}

function ClearancePanel({ data, anchor }: { data: any; anchor: string }) {
  const [decision, setDecision] = useState('');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  if (!data?.clearance) return null;
  const c = data.clearance, packet = data.signOffPacket;
  const toggle = (id: string) => setChecked(x => ({ ...x, [id]: !x[id] }));
  function exportText() {
    let text = packet.text;
    for (const d of packet.decisions)
      if (decision === d.id) text = text.replace(`- [ ] ${d.label.split(' — ')[0]}`, `- [x] ${d.label.split(' — ')[0]}`);
    return text;
  }
  return <div className="card distinctive" id={anchor}>
    <p className="eyebrow">Before you change it · {c.network.label}</p>
    <h2>{c.decision}. Decide before you change it.</h2>
    <p className="small"><b>{c.target.label}</b> · support {c.supportLevel} · snapshot {fmtDate(c.fetchedAt)} ·
      {' '}<a href="/api/distinctive" target="_blank" rel="noreferrer">API JSON</a></p>
    <p className="small">{c.boundary}</p>
    <InvestigationWorkspace inv={data.investigation} />
    <div data-tour="clearance"><h3 className="dist-h">Operator sign-off — act, accept, or escalate</h3>
    <div className="signoff-decisions" role="radiogroup" aria-label="Operator decision">
      {packet.decisions.map((d: any) => <label key={d.id} className="signoff-item">
        <input type="radio" name={`decision-${anchor}`} checked={decision === d.id}
          onChange={() => setDecision(d.id)} /> <span>{d.label}</span></label>)}
    </div>
    <h4>Act checklist</h4>
    {packet.actItems.map((i: any) => <label key={i.id} className="signoff-item">
      <input type="checkbox" checked={!!checked[i.id]} onChange={() => toggle(i.id)} /> <span>{i.text}</span></label>)}
    <h4>Accept checklist — only if accepting the risk</h4>
    {packet.acceptItems.map((i: any) => <label key={i.id} className="signoff-item">
      <input type="checkbox" checked={!!checked[i.id]} onChange={() => toggle(i.id)} /> <span>{i.text}</span></label>)}
    <div className="actions">
      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(exportText()); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); } }}>
        {copied ? 'Packet copied' : 'Copy sign-off packet'}</button>
    </div></div>
  </div>;
}

function DistinctivePanel({ data, anchor }: { data: any; anchor: string }) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [decision, setDecision] = useState('');
  const [copied, setCopied] = useState(false);
  if (!data) return null;
  const dist = data.distanceToDanger, blast = data.blastRadius,
    changed = data.whatChanged, packet = data.signOffPacket, snap = data.snapshot;
  const toggle = (id: string) => setChecked(c => ({ ...c, [id]: !c[id] }));
  const doneCount = [...packet.actItems, ...packet.acceptItems].filter((i: any) => checked[i.id]).length;
  const totalCount = packet.actItems.length + packet.acceptItems.length;
  function exportText() {
    let text = packet.text;
    for (const d of packet.decisions)
      if (decision === d.id) text = text.replace(`- [ ] ${d.label}`, `- [x] ${d.label}`);
    for (const i of [...packet.actItems, ...packet.acceptItems])
      if (checked[i.id]) text = text.replace(`- [ ] ${i.text}`, `- [x] ${i.text}`);
    return text;
  }
  function downloadPacket() {
    const url = URL.createObjectURL(new Blob([exportText()], { type: 'text/markdown' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'vigil-operator-sign-off-packet.md'; link.click();
    URL.revokeObjectURL(url);
  }
  const stateClass = (st: string) => st === 'past-danger-line' ? 'crit'
    : st === 'clear-margin' ? 'obs' : 'high';
  return <div className="card distinctive" id={anchor}>
    <p className="eyebrow">Before you change it · live</p>
    <h2>{dist.pastDangerLine>0 ? 'Not clear yet. Fix this before you change it.' : 'Clear on current evidence.'}</h2>
    <p className="sub">{data.position}</p>
    <p className="small"><b>{snap.pool}</b> · {snap.statusLabel} · verdict {snap.verdict}
      {snap.conditional ? ' (conditional — borrowing currently unavailable, not an active exploit)' : ''}
      {' '}· snapshot {fmtDate(snap.fetchedAt)} · <a href="/api/distinctive" target="_blank" rel="noreferrer">API JSON</a></p>
    <p className="small">{data.boundary}</p>

    <Detail title={`Why: distance to danger — ${dist.standingCount} standing checks, ${dist.pastDangerLine} past the line`}><h3 className="dist-h">Distance to danger — {dist.standingCount} standing checks, {dist.pastDangerLine} past the line</h3>
    <p className="small">Current value, danger line and signed margin for every standing check. No opaque score.</p>
    <div className="scroll"><table className="dist-table">
      <thead><tr><th>Standing check</th><th>Now</th><th>Danger line</th><th>Margin</th><th>Reading</th></tr></thead>
      <tbody>{dist.rows.map((r: any) => <tr key={r.checkId}>
        <td><span className={`tag ${r.severity === 'critical' ? 'crit' : r.severity === 'high' ? 'high' : 'med'}`}>{r.severity.toUpperCase()}</span> <b>{r.title}</b>
          <span className="small block">{r.reading}</span></td>
        <td>{r.currentLabel}</td><td>{r.thresholdLabel}</td>
        <td><span className={`tag ${stateClass(r.state)}`}>{r.plainLabel}</span><span className="small block">{r.marginLabel}</span></td>
        <td className="small"><b>Cleared by:</b> {r.invalidation}</td>
      </tr>)}</tbody></table></div>
    <p className="small">{dist.method} {snap.source}</p></Detail>

    <Detail title={`Blast radius — ${blast.affected.length} connected parts`}><h3 className="dist-h">Blast radius — {blast.affected.length} connected parts</h3>
    <div className="blast-map" aria-label="Blast radius map">
      {blast.affected.map((x: any, i: number) => <span className="blast-step" key={x.part + i}>
        <span className="blast-node"><b>{x.part}</b><small>{x.kind}{x.moneyExposedUsd != null ? ` · ${$(x.moneyExposedUsd)}` : ''}</small></span>
        {i < blast.affected.length - 1 && <span className="blast-arrow" aria-hidden="true">→</span>}
      </span>)}
    </div>
    <div className="stat-grid">
      <div className="stat-tile"><b>{$(blast.money.potentialNetUsd)}</b><span>Potential net, conditional simulated</span></div>
      <div className="stat-tile"><b className="red">{$(blast.money.grossExtractableUsd)}</b><span>Gross extractable, simulated</span></div>
      <div className="stat-tile"><b>{$(blast.money.suppliedValueInFocusReservesUsd)}</b><span>Supplied in focus reserves (context)</span></div>
    </div>
    <div className="scroll"><table>
      <thead><tr><th>Connected part</th><th>How it is reached</th><th className="num">Money exposed</th></tr></thead>
      <tbody>{blast.affected.map((x: any, i: number) => <tr key={x.part + i}>
        <td><b>{x.part}</b><span className="small block">{x.kind}</span></td>
        <td className="small">{x.howAffected}<span className="small block">{x.moneyBasis}</span></td>
        <td className="num">{x.moneyExposedUsd == null ? 'not read' : $(x.moneyExposedUsd)}</td>
      </tr>)}</tbody></table></div>
    <p className="small">{blast.money.reading}</p>
    {blast.map.unknowns.length > 0 && <Detail title="Connected parts Vigil cannot read yet">
      {blast.map.unknowns.map((u: string, i: number) => <p className="small" key={i}>{u}</p>)}</Detail>}</Detail>

    <Detail title="What changed"><h3 className="dist-h">What changed</h3>
    <ol className="timeline dist-timeline">
      {changed.timeline.map((e: any, i: number) => <li key={e.at + e.title + i}>
        <b>{e.title}</b><span>{fmtDate(e.at)} · {e.kind}{e.simulated ? ' · simulated specimen, not a live event' : ''}</span>
        <span>{e.detail}</span></li>)}
    </ol>
    <p className="small">{changed.baselineNote} {changed.method}</p></Detail>

    <div data-tour="clearance"><h3 className="dist-h">Operator sign-off — act, accept, or escalate</h3>
    <p className="small">{packet.title}. Tick a decision and the checklist, then copy or download the packet for governance. {doneCount}/{totalCount} checklist items ticked.</p>
    <div className="signoff-decisions" role="radiogroup" aria-label="Operator decision">
      {packet.decisions.map((d: any) => <label key={d.id} className="signoff-item">
        <input type="radio" name={`decision-${anchor}`} checked={decision === d.id}
          onChange={() => setDecision(d.id)} /> <span>{d.label}</span></label>)}
    </div>
    <h4>Act checklist</h4>
    {packet.actItems.map((i: any) => <label key={i.id} className="signoff-item">
      <input type="checkbox" checked={!!checked[i.id]} onChange={() => toggle(i.id)} /> <span>{i.text}</span></label>)}
    <h4>Accept checklist — only if accepting the risk</h4>
    {packet.acceptItems.map((i: any) => <label key={i.id} className="signoff-item">
      <input type="checkbox" checked={!!checked[i.id]} onChange={() => toggle(i.id)} /> <span>{i.text}</span></label>)}
    <p className="small">{packet.wording}</p>
    <div className="actions">
      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(exportText()); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); } }}>
        {copied ? 'Packet copied' : 'Copy sign-off packet'}</button>
      <button className="btn ghost" onClick={downloadPacket}>Download packet (.md)</button>
      <a className="btn ghost" href="/api/distinctive" target="_blank" rel="noreferrer">Distinctive API JSON</a>
    </div></div>
  </div>;
}

function downloadFlagCard(f:any){
  const c=document.createElement('canvas');c.width=1200;c.height=630;const x=c.getContext('2d');if(!x)return;
  x.fillStyle='#0b1230';x.fillRect(0,0,1200,630);x.fillStyle='#e5484d';x.beginPath();x.moveTo(70,70);x.lineTo(230,105);x.lineTo(70,150);x.fill();
  x.fillStyle='#fff';x.font='700 54px sans-serif';x.fillText('VIGIL FLAG',70,230);
  x.font='700 40px sans-serif';const lines=[String(f.severity||'').toUpperCase()+' · '+String(f.target||''),String(f.title||'')];
  lines.forEach((l,i)=>x.fillText(l.slice(0,52),70,300+i*58));
  x.font='28px sans-serif';x.fillStyle='#c7d2f5';
  x.fillText(String(f.packet?.moneyConsequence||'').slice(0,72),70,440);
  x.fillText(String(f.packet?.recommendedChange||'').slice(0,72),70,490);
  x.fillText('Get flagged before Stellar DeFi risk becomes reality · advisory only',70,570);
  const a=document.createElement('a');a.download='vigil-flag-'+f.id+'.png';a.href=c.toDataURL('image/png');a.click();
}
export default function Page() {
  const [view, setView] = useState<View>('overview');
  const [entered, setEntered] = useState(false);
  const [entryMode, setEntryMode] = useState('');
  const [live, setLive] = useState<any>(null);
  const [replay, setReplay] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [stage, setStage] = useState(0);
  const [cap, setCap] = useState(250000);
  const [cf, setCf] = useState(0.9);
  const [oracle, setOracle] = useState('dex-vwap');
  const [guard, setGuard] = useState('previous-window');
  const [formErr, setFormErr] = useState('');
  const [genuine, setGenuine] = useState<any>(null);
  const [tamper, setTamper] = useState<any>(null);
  const [reports, setReports] = useState<any>(null);
  const [generic, setGeneric] = useState<any>(null);
  const [gForm, setGForm] = useState({protocol:'Blend',pool:'Example pool',assetCode:'XLM',assetIssuer:'',cap:100000,cFactor:0.8,lFactor:0.95,oracleType:'dex-vwap',guardType:'previous-window',oraclePrice:'',poolBorrowableUsd:''});
  const [gErr, setGErr] = useState('');
  const [invQuery,setInvQuery]=useState('Blend'); const [inv,setInv]=useState<any>(null); const [invErr,setInvErr]=useState(''); const [followQ,setFollowQ]=useState(''); const [followA,setFollowA]=useState('');
  const prefilled = useRef(false);
  const [tour, setTour] = useState(-1);
  const [tourRect, setTourRect] = useState<any>(null);
  const TOUR = [
    { view: 'overview' as View, target: '[data-tour="watch"]', title: 'Start here', body: 'Type a name, or press Watch. Vigil starts checking straight away.' },
    { view: 'overview' as View, target: '[data-tour="flags"]', title: 'Alerts', body: 'Important changes appear here with money at risk and exact fix.' },
    { view: 'flags' as View, target: '[data-tour="clearance"]', title: 'Clear or not clear', body: 'Before you change a pool, Vigil tells you plainly. You decide.' },
    { view: 'flags' as View, target: '[data-tour="delivery"]', title: 'Alerts where you are', body: 'Pick Telegram, Discord, Slack or email. Vigil sends a test straight away.' },
    { view: 'overview' as View, target: '[data-tour="account"]', title: 'Account only to save', body: 'Everything works without one.' },
  ];
  const closeTour = (nextView: View = 'overview') => { localStorage.setItem('vigil-tour-seen', '1'); setTour(-1); setTourRect(null); setView(nextView); };
  const goTour = (i: number) => { setTourRect(null); setView(TOUR[i].view); setTour(i); };
  const [account, setAccount] = useState<any>(null); const [showAccount, setShowAccount] = useState(false);
  const [authEmail, setAuthEmail] = useState(''); const [authMsg, setAuthMsg] = useState('');
  const [walletInput, setWalletInput] = useState(''); const tokenRef = useRef('');
  const authHeaders = (): Record<string,string> => tokenRef.current ? { authorization: 'Bearer ' + tokenRef.current } : {};
  async function loadAccount(token: string) {
    if (!token) { setAccount(null); return; }
    try { const r = await fetch('/api/account', { headers: { authorization: 'Bearer ' + token } });
      const j = await r.json();
      if (r.ok && j.signedIn) setAccount(j);
      else { tokenRef.current = ''; localStorage.removeItem('vigil-session'); setAccount(null); }
    } catch { /* keep walletless use working */ }
  }
  async function sendMagicLink() {
    setAuthMsg('');
    const r = await fetch('/api/auth/magic-link', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: authEmail }) });
    const j = await r.json(); setAuthMsg(j.error || j.message);
  }
  async function signOut() {
    await fetch('/api/auth/sign-out', { method: 'POST', headers: authHeaders() }).catch(() => {});
    tokenRef.current = ''; localStorage.removeItem('vigil-session'); setAccount(null);
    setAuthMsg('Signed out. Vigil still works without an account.'); localStorage.removeItem('vigil-entered'); setEntered(false); setShowAccount(false);
  }
  async function linkWallet(address: string) {
    const r = await fetch('/api/account/wallet', { method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify({ address }) });
    const j = await r.json(); setAuthMsg(j.error || j.message);
    if (!j.error) loadAccount(tokenRef.current);
  }
  async function connectFreighter() {
    const w: any = window as any;
    try {
      const api = w.freighterApi || w.freighter;
      if (!api) { setAuthMsg('Freighter was not found in this browser. Paste your Stellar address instead, or continue as guest. A wallet is never required.'); return false; }
      const res = api.requestAccess ? await api.requestAccess() : api.getPublicKey ? await api.getPublicKey() : null;
      const address = typeof res === 'string' ? res : res?.address || res?.publicKey;
      if (!address) { setAuthMsg('Freighter did not share an address. Paste it instead — a wallet is never required.'); return false; }
      if (account) linkWallet(address);
      else { setWalletInput(address); localStorage.setItem('vigil-wallet-label', address); setAuthMsg('Wallet connected: ' + shortAddr(address) + '. It only labels you — Vigil never asks for keys, signs, or moves funds.'); }
      return true;
    } catch { setAuthMsg('Freighter connection was cancelled. A wallet is never required to use Vigil.'); return false; }
  }
  const [flags, setFlags] = useState<any>(null); const [watchTarget, setWatchTarget] = useState(''); const [flagMsg, setFlagMsg] = useState(''); const [followSrc, setFollowSrc] = useState(''); const [dForm,setDForm]=useState({channel:'telegram',target:'',pool:'*',minSeverity:'high',botToken:''}); const [dSub,setDSub]=useState<any>(null);
  async function loadFlags(){ try{ const r=await fetch('/api/flags'); setFlags(await r.json()); }catch{} }
  const [distinctiveFallback, setDistinctiveFallback] = useState<any>(null);
  const [landscape, setLandscape] = useState<any>(null);
  async function loadDistinctive(){ setBusy('distinctive');
    try{ const r=await fetch('/api/distinctive'); const j=await r.json();
      if(!r.ok) throw new Error(j.detail||j.error||'Distinctive load failed'); setDistinctiveFallback(j);
    }catch(e:any){ setFlagMsg(e.message); } setBusy(''); }
  async function runRecheck(specimen=false){ setBusy('recheck'); setFlagMsg('');
    try{ const r=await fetch('/api/flags/recheck'+(specimen?'?specimen=1':''),{method:'POST'}); const j=await r.json();
      if(!r.ok) throw new Error(j.detail||j.error||'Recheck failed');
      setFlagMsg(`Rechecked ${j.target}: ${j.newFlags.length} new material flag(s)${j.baseline?' (baseline established)':''}.`); await loadFlags();
    }catch(e:any){ setFlagMsg(e.message); } setBusy(''); }
  async function subscribeDelivery(){ const r=await fetch('/api/flags/subscribe',{method:'POST',headers:{'content-type':'application/json',...authHeaders()},body:JSON.stringify(dForm)});
    const j=await r.json(); if(j.error){setFlagMsg(j.error);return;} setDSub(j);
    const t=await fetch('/api/flags/test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:j.subscribed.id,token:j.unsubscribeToken})});
    const tj=await t.json();
    setFlagMsg(tj.error||`Subscribed via ${j.subscribed.channel}. Test alert ${tj.test.ok?'delivered — you are set.':'not delivered — '+(tj.test.note||tj.test.status)}`);
    await loadFlags(); if(tokenRef.current) loadAccount(tokenRef.current); }
  async function testDelivery(){ if(!dSub)return; const r=await fetch('/api/flags/test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:dSub.subscribed.id,token:dSub.unsubscribeToken})});
    const j=await r.json(); setFlagMsg(j.error||`Test flag via ${j.channel}: ${j.test.ok?'delivered':'not delivered — '+(j.test.note||j.test.status)}`); await loadFlags(); }
  async function unsubscribeDelivery(){ if(!dSub)return; const r=await fetch('/api/flags/subscribe',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:dSub.subscribed.id,token:dSub.unsubscribeToken})});
    const j=await r.json(); setFlagMsg(j.error||`Unsubscribed ${j.channel}.`); if(!j.error)setDSub(null); await loadFlags(); }
  async function subscribe(){ const target=watchTarget.trim()||'Orbit'; if(!watchTarget.trim())setWatchTarget(target);
    const r=await fetch('/api/flags/watch',{method:'POST',headers:{'content-type':'application/json',...authHeaders()},body:JSON.stringify({target})});
    const j=await r.json(); setFlagMsg(j.error||`Watching ${j.subscribed.target}. ${j.delivery}`); await loadFlags(); if(tokenRef.current) loadAccount(tokenRef.current); }

  function enterApp(mode: string) {
    localStorage.setItem('vigil-entered', mode);
    setEntryMode(mode); setEntered(true); setView('overview');
    // Help first: no walkthrough blocks the first useful action. ? replays it.
    window.scrollTo({ top: 0 });
  }
  async function enterWithWallet() {
    if (walletInput.trim()) {
      const a = walletInput.trim();
      if (!/^G[A-Z2-7]{55}$/.test(a)) { setAuthMsg('That does not look like a Stellar address (G…, 56 characters). Check it, or continue as guest.'); return; }
      localStorage.setItem('vigil-wallet-label', a);
      setAuthMsg('Wallet saved as your label: ' + shortAddr(a) + '.');
      enterApp('wallet'); return;
    }
    if (await connectFreighter()) enterApp('wallet');
  }
  async function enterWithEmail() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim())) { setAuthMsg('Enter your email first. We send a sign-in link — no password.'); return; }
    await sendMagicLink();
  }

  async function loadLive() {
    setBusy('live'); setErr(''); setStage(0);
    try {
      const r = await fetch('/api/live'); const j = await r.json();
      if (!r.ok) throw new Error(j.detail || j.error || 'Live assessment failed');
      setLive(j);
      fetch('/api/reports').then(x => x.json()).then(setReports).catch(() => {});
    } catch (e: any) { setErr(e.message || 'Live assessment failed'); }
    setBusy('');
  }
  useEffect(() => {
    if (busy !== 'live') return;
    const t = setInterval(() => setStage(s => Math.min(s + 1, STAGES.length - 1)), 3500);
    return () => clearInterval(t);
  }, [busy]);
  useEffect(() => {
    // Public landing first. App pages appear only after the visitor chooses
    // how to enter (email, wallet, or guest) — or returns already entered,
    // signs in from a magic link, or follows a deep link to a view.
    const v = new URLSearchParams(window.location.search).get('view');
    const deepLink = v && ['overview','assess','results','investigations','flags','verify','reports','evidence'].includes(v);
    const returning = localStorage.getItem('vigil-entered') || localStorage.getItem('vigil-session')
      || window.location.hash.includes('access_token') || deepLink;
    if (returning) {
      setEntered(true); setEntryMode(localStorage.getItem('vigil-entered') || 'returning');
      setView('overview');
    }
    if (deepLink) setView(v as View);
    // Landscape first: no /api/live Blend dependency on homepage load.
    fetch('/api/discover').then(r=>r.json()).then(setLandscape).catch(()=>{});
    fetch('/api/replay').then(r => r.json()).then(setReplay).catch(() => {});
    fetch('/api/reports').then(r => r.json()).then(setReports).catch(() => {});
    loadFlags();
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const hashToken = hash.get('access_token');
    if (hashToken) {
      localStorage.setItem('vigil-session', hashToken);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setAuthMsg('Signed in. Your watchlist, delivery and flags now save to your account.');
      setShowAccount(true);
    }
    const saved = hashToken || localStorage.getItem('vigil-session') || '';
    if (saved) { tokenRef.current = saved; loadAccount(saved); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Clearance loads itself when the operator opens Flags — no extra click.
  const distinctiveTried = useRef(false);
  useEffect(() => {
    if (view === 'flags' && !distinctiveTried.current) {
      distinctiveTried.current = true; loadDistinctive();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, live]);
  const liveTried = useRef(false);
  useEffect(() => { if (['results','verify','evidence'].includes(view) && !liveTried.current) { liveTried.current = true; loadLive(); } }, [view]);
  // Spotlight walkthrough: highlight the actual element, card beside it.
  useEffect(() => {
    if (tour < 0) return;
    let alive = true;
    const measure = (scroll = false) => {
      const el = document.querySelector(TOUR[tour].target) as HTMLElement | null;
      if (!el || !alive) return;
      if (scroll) {
        const tall = el.getBoundingClientRect().height > window.innerHeight - 650;
        if (tall) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 90, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        else el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
      const r = el.getBoundingClientRect();
      setTourRect({ top: r.top, left: r.left, width: r.width, height: r.height, vw: window.innerWidth, vh: window.innerHeight });
    };
    const t0 = setTimeout(() => measure(true), 60);
    const t1 = setTimeout(() => measure(false), 420);
    const t2 = setTimeout(() => measure(false), 900);
    const onMove = () => measure(false);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTour();
      if (e.key === 'ArrowRight' && tour < TOUR.length - 1) goTour(tour + 1);
      if (e.key === 'ArrowLeft' && tour > 0) goTour(tour - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => { alive = false; clearTimeout(t0); clearTimeout(t1); clearTimeout(t2);
      window.removeEventListener('resize', onMove); window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, view, distinctiveFallback, live]);
  // Keep the active view visible in the horizontal nav on tablet/mobile.
  useEffect(() => {
    document.querySelector('.side-nav button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [view]);
  // Prefill the form from the live focus condition once, never overwriting edits.
  useEffect(() => {
    if (live?.config && !prefilled.current) {
      prefilled.current = true;
      setCap(live.config.cap); setCf(live.config.cFactor);
      setOracle(live.config.oracleType); setGuard(live.config.guardType);
    }
  }, [live]);

  const d = live; const b = d?.before, a = d?.after;
  const poolFrozen = /frozen/i.test(d?.focus?.statusLabel || '');
  const displayVerdict = poolFrozen && b?.verdict !== 'PASS' ? 'CONDITIONAL' : b?.verdict;

  function validateForm(): string {
    if (!Number.isFinite(cap) || cap <= 0) return 'Supply cap must be a positive number of units.';
    if (cap > 10000000) return 'Supply cap looks too large — enter at most 10,000,000 units.';
    if (!Number.isFinite(cf) || cf < 0 || cf > 1) return 'Collateral factor must be between 0 and 1.';
    return '';
  }
  async function runReplay() {
    const v = validateForm(); setFormErr(v); if (v) return;
    setBusy('replay');
    try {
      const r = await fetch('/api/replay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config: { cap, cFactor: cf, lFactor: d?.config?.lFactor ?? 1, oracleType: oracle, guardType: guard } }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || j.error || 'Assessment failed');
      setReplay(j); setView('results');
    } catch (e: any) { setFormErr(e.message || 'Assessment failed'); }
    setBusy('');
  }
  async function runGeneric() {
    setGErr(''); setBusy('generic');
    try {
      const payload:any={...gForm,cap:+gForm.cap,cFactor:+gForm.cFactor,lFactor:+gForm.lFactor};
      if(gForm.oraclePrice)payload.oraclePrice=+gForm.oraclePrice;
      if(gForm.poolBorrowableUsd)payload.poolBorrowableUsd=+gForm.poolBorrowableUsd;
      const r=await fetch('/api/generic',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
      const j=await r.json(); if(!r.ok)throw new Error(j.detail||j.error||'Generic assessment failed');
      setGeneric(j); setView('results');
      fetch('/api/reports').then(x=>x.json()).then(setReports).catch(()=>{});
    } catch(e:any){ setGErr(e.message||'Generic assessment failed'); }
    setBusy('');
  }

  async function runInvestigate(q?:string){
    const query=(q??invQuery).trim(); if(!query){setInvErr('Type a name like Blend, or paste an address.');return;}
    setInvErr(''); setBusy('investigate'); setFollowA('');
    try{const r=await fetch('/api/investigate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query})});
      const j=await r.json(); if(!r.ok)throw new Error(j.detail||j.error||'Investigation failed'); setInv(j);
    }catch(e:any){setInvErr(e.message||'Investigation failed');} setBusy('');
  }
  async function runFollow(){
    if(!followQ.trim())return;
    const r=await fetch('/api/investigate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:followQ,context:inv||d||{}})});
    const j=await r.json(); setFollowA(j.answer||j.detail||'No answer available.'); setFollowSrc(j.source||'');
  }
  async function verify(kind: 'genuine' | 'tamper') {
    if (!d) return;
    const copy = JSON.parse(JSON.stringify(d)); delete copy.reportHashSha256; delete copy.envelope;
    if (kind === 'tamper') { if (copy.before) copy.before.verdict = copy.before.verdict === 'PASS' ? 'FAIL' : 'PASS'; else if (copy.investigation) copy.investigation.target.label += ' (tampered)'; }
    const r = await fetch('/api/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ report: copy, hash: d.reportHashSha256 }) });
    const j = await r.json();
    if (kind === 'genuine') setGenuine(j); else setTamper(j);
  }
  function downloadReport() {
    if (!d) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = `vigil-live-report-${d.reportId || 'report'}.json`; link.click();
    URL.revokeObjectURL(url);
  }

  const loading = !d && !err;
  const connectionLabel = d ? 'LIVE DATA' : busy === 'live' ? 'CONNECTING' : err ? 'UNAVAILABLE' : 'NOT CONNECTED';
  const connectionClass = d ? '' : 'status-idle';
  const liveGate = (
    <>
      {err && <div className="card"><p className="note">Live assessment failed: {err}</p>
        <button className="btn" onClick={loadLive} disabled={busy === 'live'}>{busy === 'live' ? 'Retrying…' : 'Retry live assessment'}</button></div>}
      {loading && <div className="card" aria-live="polite"><p className="sub">{STAGES[stage]}</p>
        <div className="skeleton" /><div className="skeleton short" />
        <p className="small">Live checks usually take 10–20 seconds. No wallet or account is needed.</p></div>}
    </>
  );

  const warnWhy = a ? (() => {
    const reasons = (a.findings || []).map((f: any) => plain(f.text).replace(/\.$/, ''));
    const base = a.verdict === 'PASS'
      ? 'With safeguards, every implemented test passes under the stated assumptions — that is not a claim of universal safety.'
      : `After safeguards, ${reasons.length ? reasons.join('; ') : 'residual findings remain'} — so the configuration is not yet acceptable without watching that residual risk.`;
    return base;
  })() : '';

  const conditionalWording = d && b && b.verdict !== 'PASS' ? `Vigil identified a conditional configuration exposure in Blend's ${d.focus.pool} pool. If borrowing resumes and the concentrated USTRY ask liquidity withdraws, the model estimates approximately ${$(d.headline.netExtractionUsd)} in potential net extraction before unverified ${d.borrowAsset?.asset || 'borrowed-asset'} exit costs. The pool is currently ${d.focus.statusLabel}, so this is not a claim of an active exploit. Vigil identifies the exposure at the configuration level and tests safeguards before borrowing can resume. If the configuration changes, the pool unfreezes, or liquidity improves, Vigil reassesses from fresh live data — this finding is not hardcoded.` : '';

  if (!entered) {
    const entryChooser = (
      <div className="entry-card" aria-label="Start using Vigil">
        <p className="eyebrow">Start now</p>
        <h2>Check a pool. No account. No wallet.</h2>
        <p className="entry-sub">Vigil shows the danger, the money exposed, and the exact change that clears it.</p>
        <button className="btn entry-guest" onClick={()=>enterApp('guest')}>Check now — free →</button>
        <p className="entry-note">Takes you straight to live checks and alerts.</p>
        <Detail title="Save my work with email, or add a wallet">
          <label htmlFor="landing-email">Email — sign in or create account</label>
          <div className="entry-row">
            <input id="landing-email" type="email" value={authEmail} autoComplete="email"
              onChange={e=>setAuthEmail(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter')enterWithEmail();}}
              placeholder="you@example.com" />
            <button className="btn" onClick={enterWithEmail}>Email me a sign-in link</button>
          </div>
          <p className="entry-note">No password. Only needed to save your watchlist and alerts.</p>
          <label htmlFor="landing-wallet">Stellar wallet — optional label only</label>
          <div className="entry-row">
            <input id="landing-wallet" value={walletInput} onChange={e=>setWalletInput(e.target.value)}
              placeholder="Paste G… address, or leave empty for Freighter" />
            <button className="btn ghost" onClick={enterWithWallet}>Connect wallet</button>
          </div>
          <p className="entry-note">A wallet only labels you. Vigil never signs and never moves funds.</p>
        </Detail>
        {authMsg && <p className="note" aria-live="polite">{authMsg}</p>}
      </div>
    );
    return <div className="landing">
      <header className="landing-nav">
        <div className="brand-lockup"><div className="brand-mark"><ShieldMark /></div>
          <div><div className="logo">VIGIL</div><div className="brand-caption">GET FLAGGED BEFORE IT BREAKS</div></div></div>
        <nav className="landing-links" aria-label="Landing">
          <a href="#how">How it works</a><a href="#proof">Proof</a><a href="#faq">Questions</a>
        </nav>
        <button className="btn small-btn" onClick={()=>enterApp('guest')}>Check now</button>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <p className="eyebrow">Before you resume, unfreeze or change it</p>
          <h1>Get clearance.<br /><span>Or get flagged.</span></h1>
          <p className="landing-lede">Vigil investigates whether a Stellar DeFi configuration can be drained <b>before</b> it becomes exploitable — then lets you test whether your safeguard actually removes the exposure. Same exposure. Same scenario. Safeguard changed. Investigation rerun.</p>
          <div className="landing-proofline">
            {flags?.flags?.length>0 && <span><b>{flags.flags.length}</b> flags standing now</span>}
            {flags?.scoreboard?.flagsRaised>0 && <span><b>{flags.scoreboard.flagsRaised}</b> flags raised and recorded</span>}
            <span><b>Live</b> Blend, Soroswap, Aquarius, classic pools</span>
            <span><b>Advisory only</b> — never enforcement</span>
          </div>
          <div className="verdict-banner" role="img" aria-label="Recorded live drill verdict: before safeguard flagged, exposure 2,178,188 dollars; after safeguard clear under this scenario, exposure 1,089,094 dollars, simulated not on-chain">
            <div className="verdict-side flagged"><span>BEFORE SAFEGUARD</span><b>⚑ FLAGGED</b><strong>$2,178,188</strong><small>exposure in recorded drill</small></div>
            <div className="verdict-arrow">→</div>
            <div className="verdict-side clear"><span>AFTER SAFEGUARD</span><b>✓ CLEAR</b><strong>$1,089,094</strong><small>under this scenario only · simulated, not on-chain</small></div>
          </div>
          <div className="proof-numbers">
            <span><b>229</b> Blend pools discovered live</span>
            <span><b>1,565</b> Soroswap pairs</span>
            <span><b>76</b> tests passing</span>
            <span><b>1</b> Soroban evidence contract on Testnet</span>
          </div>
          {flags?.flags?.[0] && <div className="landing-specimen">
            <p className="eyebrow">Example live alert · {flags.flags[0].target}</p>
            <b>{flags.flags[0].packet?.moneyConsequence || flags.flags[0].title}</b>
            <p>{flags.flags[0].evidence}</p>
            <p><span>Fix:</span> {flags.flags[0].packet?.recommendedChange}</p>
            <p className="small">This is a risk if borrowing resumes — not a claim an attack is happening now.</p>
          </div>}
        </div>
        <div id="enter">{entryChooser}</div>
      </section>

      <section className="landing-section dark" id="drill">
        <p className="eyebrow">Live drill — try it yourself, no wallet</p>
        <h2>One pool. One scenario. Flagged, then cleared.</h2>
        <div className="landing-grid three">
          <div className="landing-tile"><span className="landing-step">1</span><b>Investigate Blend live</b><p>Press Check now, then Check Blend now. Vigil reads the live Testnet pool — reserves, oracle, admin controls — on camera, not a screenshot.</p></div>
          <div className="landing-tile"><span className="landing-step">2</span><b>See the money exposed</b><p>Findings separate observed facts from assumptions. In the recorded drill the safeguard rerun moved exposure from $2,178,188 to $1,089,094.</p></div>
          <div className="landing-tile"><span className="landing-step">3</span><b>Test the safeguard</b><p>Before: ⚑ FLAGGED. After the proposed safeguard: ✓ CLEAR — under this scenario only, simulated, not on-chain. Then verify the evidence hash yourself.</p></div>
        </div>
        <p className="landing-body light"><span className="tag obs">✓ CHECKED BY VIGIL</span> A checked pool can show this badge with its report fingerprint and date. It means Vigil ran its checks and the evidence verifies — advisory only. It never means secured, enforced, or guaranteed safe.</p>
        <button className="btn landing-final-btn" onClick={()=>enterApp('guest')}>Run the live drill →</button>
      </section>

      <section className="landing-section" id="problem">
        <p className="eyebrow">The problem</p>
        <h2>Three things Vigil checks.</h2>
        <p className="landing-body">A guard can watch one price and miss the drain. Vigil asks whether the parts still work together at the moment you resume, unfreeze, raise a cap, move a factor, change an oracle, or ship an admin or issuer change — in a lending pool, an AMM pair, or a classic market.</p>
        
        <div className="landing-grid three">
          <div className="landing-tile"><b>Can someone move the price cheaply?</b><p>If moving the price costs less than the money it releases, Vigil alerts you.</p></div>
          <div className="landing-tile"><b>Is the liquidity really there?</b><p>Liquidity can be one person who can leave. Vigil shows how much can really be paid out.</p></div>
          <div className="landing-tile"><b>Who can change the rules?</b><p>Admins, issuers and price sources can change everything. Vigil names the control and the exact fix.</p></div>
        </div>
      </section>

      <section className="landing-section dark" id="how">
        <p className="eyebrow">How Vigil works</p>
        <h2>Check. Get alerted. Decide.</h2>
        <div className="landing-grid three">
          <div className="landing-tile"><span className="landing-step">1</span><b>Check</b><p>Pick a pool or paste an address. No wallet. Vigil checks it live.</p></div>
          <div className="landing-tile"><span className="landing-step">2</span><b>Get alerted</b><p>Only when something important changes. Telegram, Discord, Slack, email or webhook.</p></div>
          <div className="landing-tile"><span className="landing-step">3</span><b>Decide</b><p>Clear or not clear, money at risk, exact fix. You decide what happens next.</p></div>
        </div>
        <p className="landing-body light">Vigil is advisory. It does not operate your protocol, pool or market, block transactions, or promise safety. It makes sure the person who must sign off sees the danger before the market does.</p>
      </section>

      <section className="landing-section" id="proof">
        <p className="eyebrow">Proof, not promises</p>
        <h2>Vigil marks its own alerts in public.</h2>
        <p className="landing-body">Every flag is fingerprint-committed when raised, then graded confirmed or false only after the outcome is known. Ungraded flags never count as hits. History starts now and is never backfilled.</p>
        <div className="landing-grid three">
          <div className="landing-tile"><b>{flags?.scoreboard?.flagsRaised>0 ? flags.scoreboard.flagsRaised+' raised' : 'Recorded when raised'}</b><p>Flags recorded by the recorder so far, each with evidence and what would clear it.</p></div>
          <div className="landing-tile"><b>{flags?.scoreboard?.graded>0 ? flags.scoreboard.graded+' graded' : 'Graded after outcome'}</b><p>False-flag rate {flags?.scoreboard?.falseFlagRate==null ? 'not yet measurable — and Vigil says so instead of inventing one' : flags.scoreboard.falseFlagRate + '%'}.</p></div>
          <div className="landing-tile"><b>Evidence receipts</b><p>Reports carry a fingerprint you can verify yourself, with a Soroban testnet record. Verify the evidence, do not trust the claim.</p></div>
        </div>
        <p className="landing-body">Live today across Blend, Soroswap, Aquarius and Stellar classic markets, with coverage labelled honestly where a protocol is absent or history is partial. Unknown is never shown as safe.</p>
      </section>

      <section className="landing-section" id="limits">
        <p className="eyebrow">Limits, plainly</p>
        <h2>Honest limits.</h2>
        <div className="landing-grid three">
          <div className="landing-tile"><b>Not enforcement</b><p>Vigil does not operate your protocol, pool or market, block transactions or secure contracts it does not control.</p></div>
          <div className="landing-tile"><b>Not a safety score</b><p>Clear means the checks Vigil ran passed on current evidence. Unknown stays unknown, never safe.</p></div>
          <div className="landing-tile"><b>Not a customer claim</b><p>No operator customers are claimed today. Vigil earns trust by recording flags first and grading them in public.</p></div>
        </div>
        <p className="landing-body">Free to check as guest. If operators pay later, it will be per protocol, pool or market monitored and per sign-off packet — priced against one avoided freeze or reimbursement, not against a dashboard seat.</p>
      </section>

      <section className="landing-section" id="faq">
        <p className="eyebrow">Questions</p>
        <h2>Good to know</h2>
        <Detail title="Do I need a wallet or an account?"><p className="small">No. Press Check now and everything works. An email account only saves your watchlist, delivery and flags. A wallet only labels you — Vigil never asks for keys, signs, or moves funds.</p></Detail>
        <Detail title="Does Vigil block attacks or secure my pool?"><p className="small">No. Vigil is advisory and earlier than a guard: it flags a drainable configuration before you resume, unfreeze, raise a cap, change an oracle, or ship an admin or issuer change. Enforcement inside your contracts remains yours.</p></Detail>
        <Detail title="What does “not cleared” mean?"><p className="small">At least one standing check is past its danger line on current live evidence. Vigil shows the value, the line, the margin, the money exposed and the exact change that clears it. You decide: act, accept, or escalate.</p></Detail>
        <Detail title="Where do flags reach me?"><p className="small">In-app, Telegram, Discord, Slack, email, webhook, RSS and API — your choice, by pool and severity, with a test flag and delivery log. Some channels need the sender configured; Vigil labels that honestly instead of claiming delivery.</p></Detail>
        <Detail title="What if Vigil cannot read something?"><p className="small">It says not known, with the reason. Unknown is never presented as safe, and partial coverage is labelled partial.</p></Detail>
      </section>

      <section className="landing-final">
        <h2>Know before you change it.</h2>
        <p>Clear, or alerted with the exact fix.</p>
        <button className="btn landing-final-btn" onClick={()=>enterApp('guest')}>Check now — free →</button>
      </section>
      <footer className="landing-footer">
        <span><b>VIGIL</b> · Get flagged before Stellar DeFi risk becomes reality.</span>
        <span>Advisory only · Stellar testnet evidence · Mainnet read-only</span>
      </footer>
      <div className="landing-mobile-bar">
        <button className="btn" onClick={()=>enterApp('guest')}>Check now — free</button>
        <button className="btn ghost" onClick={()=>document.getElementById('enter')?.scrollIntoView({behavior:'smooth'})}>Sign in / account</button>
      </div>
    </div>;
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand-lockup"><div className="brand-mark"><ShieldMark /></div><div><div className="logo">VIGIL</div><div className="brand-caption">GET FLAGGED BEFORE IT BREAKS</div></div></div>
      <div className="sidebar-kicker">WORKSPACE</div>
      <nav aria-label="Vigil views" className="side-nav">
        {GROUPS.map(g => (
          <div className="navgroup" key={g.label}>
            <span className="navlabel">{g.label}</span>
            {g.views.map(v => (
              <button key={v} className={view === v ? 'on' : ''} aria-current={view === v ? 'page' : undefined}
                onClick={() => setView(v)}><span className="nav-indicator" />{LABELS[v]}</button>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-account">
        {account ? <><b>{account.email}</b><span className="small">{account.watchlist?.length||0} watching · {account.subscriptions?.length||0} delivery · {account.flags?.length||0} flags{account.walletAddress ? ' · wallet ' + shortAddr(account.walletAddress) : ''}</span>
          <button className="btn ghost small-btn" onClick={()=>setShowAccount(true)}>Your account</button></>
        : <><b>No account needed</b><span className="small">Sign in with email to save your watchlist, delivery and flags. Wallet optional.</span>
          <button className="btn ghost small-btn" onClick={()=>setShowAccount(true)}>Sign in / create account</button></>}
      </div>
      <div className="sidebar-bottom" aria-live="polite"><span className={`status-dot ${connectionClass}`} /> STELLAR TESTNET <span className={d ? "network-live" : "network-idle"}>{connectionLabel}</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-heading"><div className="topbar-kicker">VIGIL / GET FLAGGED BEFORE IT BREAKS</div><div className="topbar-title">{LABELS[view]}</div></div>
        <div className="topbar-actions">
          <button className="help-btn" onClick={()=>goTour(0)} title="Replay introduction" aria-label="Replay introduction">?</button>
          <button className="btn ghost small-btn" onClick={connectFreighter}>{account?.walletAddress ? 'Wallet ' + shortAddr(account.walletAddress) : 'Connect wallet'}</button>
          <button className="btn small-btn" data-tour="account" onClick={()=>setShowAccount(true)}>{account ? account.email : 'Sign in'}</button>
        </div>
        <div className="topbar-status"><span className="status-dot status-idle" /> Advisory only · No transaction enforcement</div>
      </header>
{tour>=0&&tourRect&&(() => {
        const pad = 8;
        const spot = { top: Math.max(8, tourRect.top - pad), left: Math.max(8, tourRect.left - pad),
          width: Math.min(tourRect.width + pad * 2, tourRect.vw - 16),
          height: Math.min(tourRect.height + pad * 2, tourRect.vw <= 640 ? tourRect.vh - 320 : tourRect.vh - 400) };
        const mobile = tourRect.vw <= 640;
        const cardW = Math.min(360, tourRect.vw - 32);
        const below = spot.top + spot.height + 16;
        const placeBelow = below + 340 < tourRect.vh;
        const cardStyle: any = mobile ? {} : {
          width: cardW,
          left: Math.min(Math.max(16, spot.left), tourRect.vw - cardW - 16),
          top: placeBelow ? below : Math.max(16, spot.top - 356),
        };
        return <div className="spot-tour" role="dialog" aria-modal="true" aria-label={`Vigil walkthrough, step ${tour+1} of ${TOUR.length}: ${TOUR[tour].title}`}>
          <div className="spot-ring" aria-hidden="true" style={spot} />
          <div className="spot-card" style={cardStyle}>
            <p className="eyebrow">Quick look · {tour+1} of {TOUR.length}</p>
            <div className="tour-dots" aria-hidden="true">{TOUR.map((_,i)=><span key={i} className={i===tour?'on':''} />)}</div>
            <h2>{TOUR[tour].title}</h2><p className="sub">{TOUR[tour].body}</p>
            <div className="actions">
              {tour>0&&<button className="btn ghost" onClick={()=>goTour(tour-1)}>Back</button>}
              {tour<TOUR.length-1
                ? <button className="btn" autoFocus onClick={()=>goTour(tour+1)}>Next</button>
                : <button className="btn" autoFocus onClick={()=>closeTour('flags')}>Start checking</button>}
              <button className="btn ghost" onClick={()=>closeTour()}>Skip</button>
            </div>
          </div>
        </div>;
      })()}
{showAccount&&<div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Your Vigil account">
        <div className="tour-card account-card">
          <p className="eyebrow">Optional</p>
          <h2>{account ? 'Saved to your account' : 'Save your work, or keep going'}</h2>
          {!account && <>
            <p className="sub">Vigil works fully without an account or wallet. Sign in with email only to save your watchlist, delivery subscriptions and flags across visits.</p>
            <label htmlFor="auth-email">Email</label>
            <div className="inv-row"><input id="auth-email" type="email" value={authEmail}
              onChange={e=>setAuthEmail(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')sendMagicLink();}}
              placeholder="you@example.com" autoComplete="email" />
            <button className="btn" onClick={sendMagicLink}>Email me a sign-in link</button></div>
            <p className="small">No password. The link signs you in and creates your account the first time.</p>
          </>}
          {account && <>
            <p className="sub">Signed in as <b>{account.email}</b>{account.walletAddress ? <> · wallet <b>{shortAddr(account.walletAddress)}</b></> : ''}</p>
            <div className="account-grid">
              <div><h3>Watching ({account.watchlist?.length||0})</h3>
                {account.watchlist?.length ? account.watchlist.map((w:any)=><p className="small" key={w.target}>{w.target}</p>)
                  : <p className="small">Nothing yet. Watch a pool and it saves here.</p>}</div>
              <div><h3>Delivery ({account.subscriptions?.length||0})</h3>
                {account.subscriptions?.length ? account.subscriptions.map((x:any)=><p className="small" key={x.id}>{x.channel} · {x.pool} · {x.minSeverity}+</p>)
                  : <p className="small">No delivery yet. Choose where flags should reach you.</p>}</div>
              <div><h3>Your flags ({account.flags?.length||0})</h3>
                {account.flags?.length ? account.flags.slice(0,5).map((f:any)=><p className="small" key={f.id}><b>{f.severity.toUpperCase()}</b> {f.title} · {f.target}</p>)
                  : <p className="small">No flags for your watched targets yet.</p>}</div>
            </div>
          </>}
          <Detail title="Connect a Stellar wallet (optional, never required)">
            <p className="small">A wallet only labels your account. Vigil never asks for keys, never signs, and never moves funds.</p>
            <div className="actions"><button className="btn ghost" onClick={connectFreighter}>Connect Freighter</button></div>
            <label htmlFor="wallet-input">Or paste your Stellar address</label>
            <div className="inv-row"><input id="wallet-input" value={walletInput}
              onChange={e=>setWalletInput(e.target.value)} placeholder="G…" />
            <button className="btn ghost" disabled={!account} onClick={()=>linkWallet(walletInput)}>Link wallet</button></div>
            {!account && <p className="small">Sign in with email first to save a linked wallet.</p>}
          </Detail>
          {authMsg&&<p className="note" aria-live="polite">{authMsg}</p>}
          <div className="actions">
            {account && <button className="btn ghost" onClick={signOut}>Sign out</button>}
            <button className="btn" onClick={()=>setShowAccount(false)}>Done</button>
          </div>
        </div></div>}
      <main>
      {view === 'overview' && <section className="home">
        <div className="flag-strip home-hero">
          <div>
            <p className="eyebrow">Start here</p>
            <h2>Can this pool be drained?</h2>
            <p className="small">Check before you resume, unfreeze or change it.</p>
            <p className="small">Type a name, or press Watch and Vigil starts with Orbit. It tells you what is wrong and what to change.</p>
          </div>
          <div className="flag-strip-actions">
            <div className="inv-row" data-tour="watch"><label className="sr-only" htmlFor="home-watch">Watch target</label>
            <input id="home-watch" value={watchTarget} onChange={e=>setWatchTarget(e.target.value)} placeholder="Pool or protocol name — empty starts with Orbit" />
            <button className="btn" onClick={subscribe}>Watch and alert me</button></div>
            {flagMsg&&<p className="note" aria-live="polite">{flagMsg}</p>}
            <div className="actions">
              <button className="btn ghost" onClick={()=>{setView('investigations');runInvestigate('Blend');}}>Check Blend now</button>
            </div>
          </div>
        </div>
        <div className="card"><p className="eyebrow">Or pick one</p>
          <h2>What do you want to check?</h2>
          <p className="small">Press one. Vigil checks it live and explains the result in plain words. If something cannot be read, Vigil says so — never safe by default.</p>
          <div className="actions">
            <button className="btn ghost" onClick={()=>{setView('investigations');runInvestigate('Blend lending pool');}}>Blend lending pool{landscape?.presence?.blend?.pools?` · ${landscape.presence.blend.pools.length} pools discovered`:''}</button>
            <button className="btn ghost" onClick={()=>{setView('investigations');runInvestigate('Soroswap AMM');}}>Soroswap pool{landscape?.presence?.soroswap?.totalPairs?` · ${landscape.presence.soroswap.totalPairs} pairs`:''}</button>
            <button className="btn ghost" onClick={()=>{setView('investigations');runInvestigate('Aquarius AMM');}}>Aquarius pool</button>
            <button className="btn ghost" onClick={()=>{setView('investigations');runInvestigate('classic AMM liquidity pool');}}>Classic Stellar pool</button>
            <button className="btn ghost" onClick={()=>setView('investigations')}>Asset or contract — paste address</button>
          </div>
          <p className="small">Phoenix is not available on Testnet yet, so Vigil does not claim to check it.</p></div>
        {d?.investigation && <div className="card">
          <p className="eyebrow">Live check · {d.investigation.network.label}</p>
          <h2>{d.investigation.target.label}</h2>
          <p className="small">Support: {d.investigation.support.level} · Adapter {d.investigation.adapter.id} {d.investigation.adapter.version} ·
            {d.investigation.findings.filter((f:any)=>f.status==='triggered').length} triggered finding(s),
            {d.investigation.findings.filter((f:any)=>f.status==='unknown').length} unknown.</p>
          <div className="actions"><button className="btn" onClick={()=>setView('investigations')}>Open check →</button></div>
        </div>}
        <div className="card home-flags" data-tour="flags">
          <p className="eyebrow">Alerts now</p>
          <h2>{flags?.flags?.length ? `${flags.flags.length} alert${flags.flags.length===1?'':'s'}` : 'No alerts'}</h2>
          <p className="small">Material changes only.</p>
          <p className="small">{flags?.proof?.lastRecheck ? `Last recheck ${fmtDate(flags.proof.lastRecheck)}.` : 'Rechecks run on schedule.'}</p>
          {flags?.scoreboard && <p className="small recorder-line">Recorder: {flags.scoreboard.flagsRaised} flag{flags.scoreboard.flagsRaised===1?'':'s'} raised · {flags.scoreboard.graded} graded after outcome · false-flag rate {flags.scoreboard.falseFlagRate==null?'not yet measurable — history starts now, ungraded flags never count as hits':flags.scoreboard.falseFlagRate+'%'}.</p>}
          <div className="actions">
            <button className="btn" onClick={()=>setView('flags')}>See alerts →</button>
            <button className="btn ghost" onClick={()=>runRecheck(false)} disabled={busy==='recheck'}>{busy==='recheck'?'Rechecking…':'Recheck now'}</button>
          </div>
        </div>
      </section>}

      {view === 'assess' && <section><h1>Test a setup</h1>
        <p className="sub">Try values safely first. This is a practice run, not a live pool. To check something real, use Check something.</p>
        <Detail title="What this form does"><p className="small">It replays your values against a known-failure reconstruction market so setups can be compared. It does not re-run any live market; live investigations and safeguard reruns are in Investigations.</p></Detail>
        <div className="card form-card"><h2>Try lending values</h2>
          <div className="chain">{['Collateral asset', 'Stellar DEX liquidity', 'Oracle price', 'Blend valuation', 'Borrowing capacity', 'Liquidation exit'].map((n, i) =>
            <span className="chainitem" key={n}><span className="node">{n}</span>{i < 5 && <span className="arrow">→</span>}</span>)}</div>
          <label htmlFor="cap">Supply cap — maximum units accepted as collateral</label>
          <input id="cap" type="number" min="1" max="10000000" value={cap} onChange={e => setCap(+e.target.value)} />
          <label htmlFor="cf">Collateral factor (0–1)</label>
          <input id="cf" type="number" step="0.05" min="0" max="1" value={cf} onChange={e => setCf(+e.target.value)} />
          <label htmlFor="oracle">Oracle</label>
          <select id="oracle" value={oracle} onChange={e => setOracle(e.target.value)}>
            <option value="dex-vwap">{ORACLE_LABEL['dex-vwap']}</option>
            <option value="multi-source">{ORACLE_LABEL['multi-source']}</option></select>
          <label htmlFor="guard">Deviation guard</label>
          <select id="guard" value={guard} onChange={e => setGuard(e.target.value)}>
            <option value="previous-window">{GUARD_LABEL['previous-window']}</option>
            <option value="reference">{GUARD_LABEL['reference']}</option></select>
          {formErr && <p className="note" role="alert">{formErr}</p>}
          <div className="actions">
            <button className="btn" onClick={runReplay} disabled={busy === 'replay'}>{busy === 'replay' ? 'Assessing…' : 'Test these values'}</button>
            <button className="btn ghost" onClick={() => { loadLive(); setView('overview'); }}>Check live instead</button>
          </div>
        </div>
        <div className="card form-card"><h2>Check your own setup</h2>
          <p className="sub">Values are already filled with a working example. Change what you need, press check.</p>
          <Detail title="What is yours, what is live"><p className="small">Configuration values are yours and labelled. Market liquidity and recent trades are seen live. Liquidity-pool depth is excluded and disclosed.</p></Detail>
          <label htmlFor="gprotocol">Protocol</label>
          <input id="gprotocol" value={gForm.protocol} onChange={e=>setGForm({...gForm,protocol:e.target.value})} placeholder="e.g. Phoenix, Soroswap, Aquarius, your protocol" />
          <label htmlFor="gpool">Pool or market</label>
          <input id="gpool" value={gForm.pool} onChange={e=>setGForm({...gForm,pool:e.target.value})} placeholder="Pool or market name" />
          <label htmlFor="gasset">Collateral asset code</label>
          <input id="gasset" value={gForm.assetCode} onChange={e=>setGForm({...gForm,assetCode:e.target.value.toUpperCase()})} placeholder="e.g. AQUA, XLM, your asset" />
          <label htmlFor="gissuer">Collateral asset issuer (leave empty only for XLM)</label>
          <input id="gissuer" value={gForm.assetIssuer} onChange={e=>setGForm({...gForm,assetIssuer:e.target.value.trim()})} placeholder="G..." />
          <label htmlFor="gcap">Supply cap (units)</label>
          <input id="gcap" type="number" min="1" value={gForm.cap} onChange={e=>setGForm({...gForm,cap:+e.target.value})} />
          <label htmlFor="gcf">Collateral factor (0-1)</label>
          <input id="gcf" type="number" step="0.05" min="0" max="1" value={gForm.cFactor} onChange={e=>setGForm({...gForm,cFactor:+e.target.value})} />
          <label htmlFor="glf">Liquidation / borrow factor (0-1)</label>
          <input id="glf" type="number" step="0.05" min="0" max="1" value={gForm.lFactor} onChange={e=>setGForm({...gForm,lFactor:+e.target.value})} />
          <label htmlFor="goracle">Oracle mechanism</label>
          <select id="goracle" value={gForm.oracleType} onChange={e=>setGForm({...gForm,oracleType:e.target.value})}>
            <option value="dex-vwap">{ORACLE_LABEL['dex-vwap']}</option><option value="multi-source">{ORACLE_LABEL['multi-source']}</option></select>
          <label htmlFor="gguard">Deviation guard</label>
          <select id="gguard" value={gForm.guardType} onChange={e=>setGForm({...gForm,guardType:e.target.value})}>
            <option value="previous-window">{GUARD_LABEL['previous-window']}</option><option value="reference">{GUARD_LABEL['reference']}</option><option value="none">{GUARD_LABEL['none']}</option></select>
          <label htmlFor="gprice">Oracle price in USDC (optional; default best live bid, labelled)</label>
          <input id="gprice" type="number" step="any" value={gForm.oraclePrice} onChange={e=>setGForm({...gForm,oraclePrice:e.target.value})} />
          <label htmlFor="gborrow">Borrowable liquidity in USD (optional cap on extraction)</label>
          <input id="gborrow" type="number" step="any" value={gForm.poolBorrowableUsd} onChange={e=>setGForm({...gForm,poolBorrowableUsd:e.target.value})} />
          {gErr && <p className="note" role="alert">{gErr}</p>}
          <div className="actions"><button className="btn" onClick={runGeneric} disabled={busy==='generic'}>{busy==='generic'?'Assessing against live liquidity…':'Check my setup'}</button></div>
        </div>
        <NextStep text="Next: see results" onClick={() => setView('results')} />
      </section>}

      {view === 'results' && <section><h1>Results</h1>
        {liveGate}
        {d?.investigation && <InvestigationWorkspace inv={d.investigation} />}
        {generic?.investigation && <InvestigationWorkspace inv={generic.investigation} />}
        {d && b && <>
          <div className="card">
            <div className="cardhead"><h2>{d.focus.pool} · USTRY</h2><span className={`verdict ${displayVerdict}`}>{displayVerdict}</span></div>
            {poolFrozen && b.verdict !== 'PASS' && <div className="condition-banner"><span className="condition-pill">POOL FROZEN</span><div><b>Conditional configuration exposure</b><p>Borrowing is currently unavailable. This is not an active-exploit finding.</p></div></div>}
            <p className="small">{b.verdictMeaning} Assessed {fmtDate(d.fetchedAt)}.</p>
            <p className="note">{conditionalWording || d.currentExploitability}</p>
            <h2>1 · What Vigil saw <span className="tag obs">OBSERVED</span></h2>
            <p className="sub">{d.focus.pool} lists USTRY with collateral factor {d.focus.cFactor}, supply cap {d.focus.supplyCap.toLocaleString('en-GB')} units, pool status {d.focus.statusLabel}. Oracle price {price(d.focus.oraclePrice)}; best executable bid {price(d.observed.bestBid?.price)} across {d.observed.bidLevels} bid levels; latest USTRY/USDC trade {fmtDate(d.observed.latestTradeTs)}.</p>
            <table><tbody>
              <tr><td>Oracle price</td><td className="num">{price(b.metrics.oraclePrice)}</td></tr>
              <tr><td>Best executable bid</td><td className="num">{price(d.observed.bestBid?.price)}</td></tr>
              <tr><td>Bid depth within 20% of oracle</td><td className="num">{$(b.metrics.depth.within20pctUsd)}</td></tr>
              <tr><td>Depth concentration (top 3 bids)</td><td className="num">{pct(b.metrics.depth.top3Share, 2)}</td></tr>
              <tr><td>Latest USTRY/USDC trade</td><td className="num">{fmtDate(d.observed.latestTradeTs)}</td></tr>
            </tbody></table>

            <Detail title="Executable liquidity chart"><DepthViz depthUsd={b.metrics.depth.within20pctUsd} top3={b.metrics.depth.top3Share} coverage={b.metrics.coverage} bidLevels={d.observed.bidLevels} askLevels={d.observed.askLevels} /></Detail>
            <h2 className="spaced">2 · What can go wrong <span className="tag high">IDENTIFIED</span></h2>
            {b.findings.length ? b.findings.map((f: any) =>
              <p key={f.id}><span className={`tag ${f.severity === 'critical' ? 'crit' : f.severity === 'high' ? 'high' : 'med'}`}>{f.severity.toUpperCase()}</span> {plain(f.text)}</p>)
              : <p className="sub">No findings under implemented tests.</p>}
            <p className="small">Severity: CRITICAL can break the pool under the simulation; HIGH materially weakens a safeguard; MEDIUM is a concentration or coverage weakness to fix before approval.</p>

            <h2 className="spaced">3 · What it could cost <span className="tag sim">SIMULATED · {b.scenario.targetMultiple}× oracle inflation</span></h2>
            <p className="sub">{plain(d.classification.simulatedConsequence)}</p>
            <table><tbody>
              <tr><td>Honest borrow capacity</td><td className="num">{$(b.metrics.honestBorrow)}</td></tr>
              <tr><td>Cost to move + sustain oracle price</td><td className="num">{$(b.metrics.sustainingCost)}</td></tr>
              <tr><td>Gross extraction at inflated price</td><td className="num">{$(b.metrics.effectiveBorrow)}</td></tr>
              <tr><td>Potential net extraction after surrendered collateral, before unverified {d.borrowAsset?.asset || 'borrowed-asset'} exit costs</td><td className="num">{$(b.metrics.netExtractionUsd)}</td></tr>
              <tr><td>Ask-book clearing capital below target price</td><td className="num">{$(b.metrics.askClearing?.costUsd)}</td></tr>
              <tr><td>Liquidity coverage (depth ÷ honest capacity; preventive threshold ≥2×)</td><td className="num">{isFinite(b.metrics.coverage) ? b.metrics.coverage.toFixed(2) + '×' : '—'}</td></tr>
              <tr><td>Liquidation shortfall</td><td className="num">{b.metrics.liquidationShortfall > 0 ? $(b.metrics.liquidationShortfall) : '$0 (none in this simulation)'}</td></tr>
            </tbody></table>

            <h2 className="spaced">4 · Proven attack?</h2>
            <p className="note">{d.classification.verifiedVulnerability}</p>

            <Detail title="Bug hunt — connected parts, damage scenarios, liquidation stress"><HuntPanel hunt={d.hunt} title="Bug hunt" /></Detail>
            <Detail title="Assumptions and confidence"><h2>Assumptions and confidence</h2>
            <p className="sub">{b.confidence.level}. Oracle inflated {b.scenario.targetMultiple}×; manipulation cost rate {b.scenario.costRate * 100}% of cycled notional.</p>
            <ul className="assumptions">{b.confidence.assumptions.map((x: string) => <li key={x}>{plain(x)}</li>)}</ul>
            <p className="small">{plain(d.oracleMechanism)}</p></Detail>
            <div className="actions">
              <button className="btn ghost" onClick={downloadReport}>Download this report (JSON)</button>
              <button className="btn ghost" onClick={() => setView('reports')}>Open in Reports</button>
            </div>
          </div>
          {generic && <div className="card"><div className="cardhead"><h2>{generic.protocol} · {generic.pool} · {generic.asset.code}</h2><span className={`verdict ${generic.before.verdict}`}>{generic.before.verdict}</span></div>
            <p className="note">{generic.sourceLabel}</p>
            <p className="sub">Observed live: best bid {price(generic.observed.bestBid?.price)}, {generic.observed.bidLevels} bid levels, {generic.observed.askLevels} ask levels, latest trade {fmtDate(generic.observed.latestTradeTs)}. Oracle price source: {generic.observed.oraclePriceSource}.</p>
            {generic.before.findings.length ? generic.before.findings.map((f:any)=><p key={f.id}><span className={`tag ${f.severity==='critical'?'crit':f.severity==='high'?'high':'med'}`}>{f.severity.toUpperCase()}</span> {plain(f.text)}</p>) : <p className="sub">No findings under implemented tests and stated assumptions. PASS is not universal safety.</p>}
            <table><tbody>
              <tr><td>Honest borrow capacity</td><td className="num">{$(generic.before.metrics.honestBorrow)}</td></tr>
              <tr><td>Cost to move + sustain oracle price</td><td className="num">{$(generic.before.metrics.sustainingCost)}</td></tr>
              <tr><td>Gross extraction at inflated price (simulated)</td><td className="num">{$(generic.before.metrics.effectiveBorrow)}</td></tr>
              <tr><td>Potential net extraction after surrendered collateral, before unverified exit costs</td><td className="num">{$(generic.before.metrics.netExtractionUsd)}</td></tr>
              <tr><td>With safeguards</td><td className="num">{generic.after.verdict} · potential net {$(generic.after.metrics.netExtractionUsd)}</td></tr>
            </tbody></table>
            <h2 className="spaced">Fixes Vigil recommends</h2>
            {generic.recommendations.map((r:string)=><p key={r}>• {plain(r)}</p>)}
            <Detail title="Bug hunt for this configuration"><HuntPanel hunt={generic.hunt} title="Bug hunt" /></Detail>
            <HashRow label="Report fingerprint (SHA-256)" value={generic.reportHashSha256} />
            <p className="small">{generic.before.verdictMeaning}</p>
          </div>}
          {replay && <div className="card"><h2>YieldBlox example — a setup that failed</h2><p className="small">{replay.label}</p>
            <p>Verdict <b className={replay.before.verdict}>{replay.before.verdict}</b> · cost to move + sustain oracle {$(replay.headline.costToMoveOracleUsd)} · gross extraction at inflated price {$(replay.headline.borrowableAtInflatedPriceUsd)}</p></div>}
          <NextStep text="Next: apply safeguards and reverify" onClick={() => setView('verify')} />
        </>}
      </section>}

      {view === 'investigations' && <section><h1>Check something</h1>
        <p className="sub">Type a name or paste an address. Vigil checks it live and explains what can go wrong, what it could cost, and what to change.</p>
        <div className="card"><h2>What should Vigil check?</h2>
          <div className="inv-row">
            <label className="sr-only" htmlFor="inv-query">Investigation target</label>
            <input id="inv-query" value={invQuery} onChange={e=>setInvQuery(e.target.value)}
              placeholder="Blend, Soroswap, or paste an address" />
            <button className="btn" onClick={()=>runInvestigate()} disabled={busy==='investigate'}>
              {busy==='investigate'?'Checking live…':'Check now'}</button>
          </div>
          <div className="actions">
            {['Blend','Soroswap','Aquarius','Phoenix'].map(q =>
              <button key={q} className="btn ghost small-btn" onClick={()=>{setInvQuery(q);runInvestigate(q);}}>{q}</button>)}
          </div>
          {invErr && <p className="note" role="alert">{invErr}</p>}
          {inv?.next && <p className="small">{inv.next}</p>}
          {inv?.historicalSpecimen && <p className="small">{inv.historicalSpecimen}</p>}
          {inv?.blendError && <p className="note">{inv.blendError}</p>}
          {inv?.presence && <p className="small">Discovery coverage — Blend Testnet pools: {inv.presence.blend?.pools?.length ?? 'unread'} ·
            Soroswap pairs: {inv.presence.soroswap?.totalPairs ?? 'unread'} ({inv.presence.soroswap?.enumeration || ''}) ·
            Aquarius router: {inv.presence.aquarius?.contractName || 'unread'} ·
            Phoenix: absent/unverified on Testnet, no adapter claimed.</p>}
          {inv?.assets?.length > 0 && inv.assets.map((a:any) =>
            <p className="small" key={a.code+a.issuer}>{a.code} · issuer {a.issuer} · accounts {a.accounts}
              {' '}<button className="btn ghost small-btn" onClick={()=>runInvestigate(a.issuer)}>Check issuer</button></p>)}
          {inv?.ammPools?.length > 0 && inv.ammPools.slice(0,5).map((pool:any) =>
            <p className="small" key={pool.id}>Classic AMM {pool.id.slice(0,12)}… · {pool.reserves.map((r:any)=>`${r.amount} ${r.asset}`).join(' / ')}
              {' '}<button className="btn ghost small-btn" onClick={()=>runInvestigate(pool.id)}>Check pool</button></p>)}
        </div>
        {(inv?.investigation || inv?.pool?.investigation) &&
          <InvestigationWorkspace inv={inv.investigation || inv.pool.investigation} />}
        {inv && <div className="card"><h2>Ask about this check</h2>
          <div className="inv-row">
            <label className="sr-only" htmlFor="follow-q">Follow-up question</label>
            <input id="follow-q" value={followQ} onChange={e=>setFollowQ(e.target.value)}
              placeholder="Support level? Safeguard rerun? Findings? Evidence?" />
            <button className="btn ghost" onClick={runFollow}>Ask</button>
          </div>
          {followA && <p className="small" style={{whiteSpace:'pre-wrap'}}>{followA}{followSrc ? ` (${followSrc})` : ''}</p>}
        </div>}
        {d && b && <>
          <div className="card"><h2>Most important checks first</h2>
            {d.conditions.map((c: any, i: number) =>
              <p className="rank-row" key={c.poolId + c.asset}><span className="rank-num">#{i + 1}</span> <b>{c.pool}</b> · {c.asset} · c-factor {c.cFactor} · cap {c.supplyCap.toLocaleString('en-GB')} · oracle {price(c.oraclePrice)} · {c.statusLabel}<br />
                <span className="small">{c.note}</span></p>)}
            {(() => {
              const excluded = d.pools.filter((p: any) => p.verifiedLive && !p.reserves?.some((r: any) => r.asset === 'USTRY'));
              return excluded.length ? <p className="small">Not ranked: {excluded.map((p: any) => p.name).join(', ')} — no USTRY reserve, so this oracle-to-liquidity exposure does not arise there. All {d.pools.length} discovered pools are listed on Overview.</p> : null;
            })()}
          </div>
          <div className="card"><h2>What can go wrong — {d.focus.pool}</h2>
            {b.findings.length ? b.findings.map((f: any) =>
              <p key={f.id}><span className={`tag ${f.severity === 'critical' ? 'crit' : f.severity === 'high' ? 'high' : 'med'}`}>{f.severity.toUpperCase()}</span> {plain(f.text)}</p>)
              : <p className="sub">No findings under implemented tests.</p>}
            <p className="small">Severity: CRITICAL can break the pool under the simulation; HIGH materially weakens a safeguard; MEDIUM is a concentration or coverage weakness. The ≥2× coverage threshold means executable bid depth within 20% of the oracle must be at least twice honest borrow capacity.</p>
            <Detail title="Stellar standards"><h2>Stellar standards mapping</h2>
            <table><tbody>{d.sdfStandardsMap.map((s: any) => <tr key={s.standard}><td>{s.standard}</td><td>{plain(s.check)}</td></tr>)}</tbody></table></Detail>
          </div>
          <Detail title="Compare two configurations"><ComparePanel options={[{label:'Live focus assessment',data:d},{label:'Generic configuration check',data:generic},{label:'YieldBlox replay',data:replay}]} /></Detail>
          <NextStep text="Next: see what it could cost" onClick={() => setView('results')} />
        </>}
      </section>}

      {view === 'verify' && <section><h1>Does the fix work?</h1>
        <p className="sub">Vigil applies the fix to the live {d?.focus?.pool || 'focus'} setup and runs the same test again.</p>
        {liveGate}
        {d?.investigation && <InvestigationWorkspace inv={d.investigation} />}
        {d && b && <>
          <div className="card">
            {poolFrozen && b.verdict !== 'PASS' && <div className="condition-banner"><span className="condition-pill">POOL FROZEN</span><div><b>Conditional configuration exposure</b><p>FAIL describes the configuration if borrowing resumes. Borrowing is currently unavailable; this is not an active-exploit finding.</p></div></div>}
            <div className="transform" aria-label="Verdict transformation with safeguards">
              <div className="transform-side"><span className="small pairlabel">CURRENT / PROPOSED</span><div className={`transform-verdict ${b.verdict}`}>{b.verdict}</div><span className="small">potential net {$(b.metrics.netExtractionUsd)}</span></div>
              <div className="transform-arrow" aria-hidden="true">→</div>
              <div className="transform-side safeguarded"><span className="small pairlabel">WITH SAFEGUARDS</span><div className={`transform-verdict ${a.verdict}`}>{a.verdict}</div><span className="small">potential net {$(a.metrics.netExtractionUsd)}</span></div>
            </div>
            <div className="compare" aria-label="Simulated attacker profit before and after safeguards">
              <CompareBar label="Attacker profit before safeguards (simulated)" value={b.metrics.attackerProfit} max={Math.max(Math.abs(b.metrics.attackerProfit), Math.abs(a.metrics.attackerProfit))} tone="FAIL" />
              <CompareBar label="Attacker profit with safeguards (simulated; negative loses money)" value={a.metrics.attackerProfit} max={Math.max(Math.abs(b.metrics.attackerProfit), Math.abs(a.metrics.attackerProfit))} tone="PASS" />
            </div>
            <div className="scroll"><table><tbody>
              <tr><th></th><th>Current / proposed</th><th>With safeguards</th></tr>
              <tr><td>Supply cap</td><td className="num">{b.config.cap.toLocaleString('en-GB')}</td><td className="num">{a.config.cap.toLocaleString('en-GB')}</td></tr>
              <tr><td>Collateral factor</td><td className="num">{b.config.cFactor}</td><td className="num">{a.config.cFactor}</td></tr>
              <tr><td>Oracle</td><td>{ORACLE_LABEL[b.config.oracleType] || b.config.oracleType}</td><td>{ORACLE_LABEL[a.config.oracleType] || a.config.oracleType}</td></tr>
              <tr><td>Deviation guard</td><td>{GUARD_LABEL[b.config.guardType] || b.config.guardType}</td><td>{GUARD_LABEL[a.config.guardType] || a.config.guardType}</td></tr>
              <tr><td>Verdict</td><td className={b.verdict}><b>{b.verdict}</b></td><td className={a.verdict}><b>{a.verdict}</b></td></tr>
              <tr><td>Gross extraction (simulated)</td><td className="num">{$(b.metrics.effectiveBorrow)}</td><td className="num">{$(a.metrics.effectiveBorrow)}</td></tr>
              <tr><td>Potential net extraction after surrendered collateral, before unverified {d.borrowAsset?.asset || 'borrowed-asset'} exit costs</td><td className="num">{$(b.metrics.netExtractionUsd)}</td><td className="num">{$(a.metrics.netExtractionUsd)}</td></tr>
              <tr><td>Cost to move + sustain oracle</td><td className="num">{$(b.metrics.sustainingCost)}</td><td>{a.metrics.sustainingCost == null ? 'No cheap self-trade path modelled (multi-source oracle)' : $(a.metrics.sustainingCost)}</td></tr>
              <tr><td>Attacker profit (potential net extraction − sustaining cost)</td><td className="num">{$(b.metrics.attackerProfit)}</td><td className="num">{$(a.metrics.attackerProfit)}</td></tr>
              <tr><td>Liquidity coverage (threshold ≥2×)</td><td className="num">{isFinite(b.metrics.coverage) ? b.metrics.coverage.toFixed(2) + '×' : '—'}</td><td className="num">{isFinite(a.metrics.coverage) ? a.metrics.coverage.toFixed(2) + '×' : '—'}</td></tr>
              <tr><td>Depth concentration (top 3 bids)</td><td className="num">{pct(b.metrics.depth.top3Share, 2)}</td><td className="num">{pct(a.metrics.depth.top3Share, 2)}</td></tr>
            </tbody></table></div>
            <Detail title="How to read the profit row"><p className="small">Reading the profit row: before safeguards the attacker nets {$(b.metrics.attackerProfit)} in the simulation. With safeguards the reference-anchored guard caps the modelled price move at 1.1× and the reduced cap cuts extraction to {$(a.metrics.effectiveBorrow)} gross / {$(a.metrics.netExtractionUsd)} potential net (before unverified {d.borrowAsset?.asset || 'borrowed-asset'} exit costs), so simulated profit falls to {$(a.metrics.attackerProfit)}{a.metrics.attackerProfit < 0 ? ' — negative means the modelled attack loses money' : ''}. Safeguards do not help the attacker; every extraction figure falls.</p></Detail>
            <h2 className="spaced">Fixes Vigil recommends</h2>
            {d.recommendations.map((r: string) => <p key={r}>• {plain(r)}</p>)}
            <p className="note"><b>Why {a.verdict}, not PASS:</b> {warnWhy} PASS would mean implemented tests passed under stated assumptions, never universally safe.</p>
          </div>
          <NextStep text="Next: check the proof" onClick={() => setView('evidence')} />
        </>}
      </section>}


      {view === 'flags' && <section><h1>Alerts</h1>
        <p className="sub">See what blocks a safe change, then choose where Vigil should alert you.</p>
        <Detail title="What counts as material"><p className="small">Admin changes, verdict changes, cap or collateral-factor moves, price-source moves of 10% or more, coverage crossing 2×, concentration jumps, and new damaging configurations.</p></Detail>
        {(distinctiveFallback?.clearance)
          ? <ClearancePanel data={distinctiveFallback} anchor="distinctive-flags" />
          : (d?.distinctive || distinctiveFallback)
          ? <DistinctivePanel data={d?.distinctive || distinctiveFallback} anchor="distinctive-flags" />
          : <div className="card distinctive" id="distinctive-flags" data-tour="clearance">
              <p className="eyebrow">Before you change it</p>
              <h2>Not clear yet</h2>
              <p className="sub">Press load. Vigil checks live and tells you clear or not clear, with the exact fix.</p>
              <button className="btn" onClick={loadDistinctive} disabled={busy==='distinctive'}>{busy==='distinctive'?'Reading live snapshot…':'Check now'}</button>
            </div>}
        <div className="card"><h2>Watch something</h2>
          <div className="inv-row">
            <label className="sr-only" htmlFor="watch-target">Watch target</label>
            <input id="watch-target" value={watchTarget} onChange={e=>setWatchTarget(e.target.value)} placeholder="Pool or protocol name — empty starts with Orbit" />
            <button className="btn" onClick={subscribe}>Watch</button>
            <button className="btn ghost" onClick={()=>runRecheck(false)} disabled={busy==='recheck'}>{busy==='recheck'?'Rechecking live…':'Recheck now'}</button>
            <button className="btn ghost" onClick={()=>runRecheck(true)} disabled={busy==='recheck'}>Example: simulated change</button>
          </div>
          {flagMsg&&<p className="note" aria-live="polite">{flagMsg}</p>}
          <p className="small">{account ? 'Saved to your account.' : 'No account needed. Sign in with email to save this watchlist.'} Vigil rechecks on schedule and flags material changes only.</p>
          {flags?.watchlist?.length>0&&<p className="small">Watching: {flags.watchlist.map((w:any)=>w.target).join(' · ')}</p>}
          {flags?.lastSnapshot&&<p className="small">Last snapshot: {flags.lastSnapshot.target} · {flags.lastSnapshot.verdict} · {flags.lastSnapshot.statusLabel} · coverage {flags.lastSnapshot.coverage}× · {fmtDate(flags.lastSnapshot.at)}</p>}
        </div>
        <div className="card" data-tour="delivery"><h2>Where should alerts go?</h2>
          <p className="sub">Pick one place, add the address it asks for, press subscribe. Vigil sends a test alert straight away.</p>
          <div className="inv-row">
            <label className="sr-only" htmlFor="d-channel">Channel</label>
            <select id="d-channel" value={dForm.channel} onChange={e=>setDForm({...dForm,channel:e.target.value})}>
              <option value="in-app">In-app</option><option value="webhook">Webhook</option><option value="discord">Discord</option>
              <option value="slack">Slack</option><option value="telegram">Telegram</option><option value="email">Email</option><option value="rss">RSS</option>
            </select>
            <label className="sr-only" htmlFor="d-target">Delivery target</label>
            <input id="d-target" value={dForm.target} onChange={e=>setDForm({...dForm,target:e.target.value})} placeholder={dForm.channel==='telegram'?'Numeric Telegram chat id or public @channel':dForm.channel==='email'?'you@example.com':'https webhook URL'} />
            <button className="btn" onClick={subscribeDelivery}>Subscribe and send test</button>
          </div>
          {dForm.channel==='telegram'&&<p className="small">Open the Vigil bot, press Start, copy the number it replies with, paste it here.</p>}
          <Detail title="Only some pools or serious alerts"><div className="inv-row"><label htmlFor="d-pool">Pool</label><input id="d-pool" value={dForm.pool} onChange={e=>setDForm({...dForm,pool:e.target.value})} placeholder="Pool name, or * for all" /><label htmlFor="d-sev">Alert level</label><select id="d-sev" value={dForm.minSeverity} onChange={e=>setDForm({...dForm,minSeverity:e.target.value})}><option value="medium">Medium and above</option><option value="high">High and above</option><option value="critical">Critical only</option></select></div><p className="small">Defaults already work: all pools, high and above.</p></Detail>
          {dForm.channel==='telegram'&&<div className="inv-row"><label className="sr-only" htmlFor="d-token">Your bot token (optional)</label>
            <input id="d-token" type="password" value={dForm.botToken} onChange={e=>setDForm({...dForm,botToken:e.target.value})} placeholder="Your bot token (optional, encrypted server-side, never shown)" /></div>}
          <div className="actions">
            <button className="btn ghost" onClick={testDelivery} disabled={!dSub}>Send another test</button>
            <button className="btn ghost" onClick={unsubscribeDelivery} disabled={!dSub}>Unsubscribe</button>
            <a className="btn ghost" href="/api/flags/rss" target="_blank" rel="noreferrer">RSS feed</a>
            <a className="btn ghost" href="/api/flags" target="_blank" rel="noreferrer">API JSON</a>
          </div>
          <Detail title="Channel availability"><p className="small">In-app, webhook, Discord, Slack and RSS work with the target you supply. Telegram and email switch on when Vigil's sender is configured; until then Vigil says so plainly instead of pretending a flag was sent.</p></Detail>
          {flags?.deliveryLog?.length>0&&<p className="small">Delivery log: {flags.deliveryLog.slice(0,5).map((l:any)=>`${l.channel} ${l.ok?'ok':'failed'} ${fmtDate(l.at)}${l.note&&l.note!=='test'?' — '+l.note:''}`).join(' · ')}</p>}
        </div>
        {flags?.scoreboard&&<div className="card"><h2>Alert record — marked honestly</h2>
          <div className="stat-grid">
            <div className="stat-tile"><b>{flags.scoreboard.flagsRaised}</b><span>Flags raised (real)</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.standingCritical}</b><span>Standing critical</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.graded}</b><span>Graded after outcome</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.falseFlagRate==null?'—':flags.scoreboard.falseFlagRate+'%'}</b><span>False-flag rate</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.medianLeadTimeHours==null?'—':flags.scoreboard.medianLeadTimeHours+'h'}</b><span>Median lead time</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.checksStanding}</b><span>Checks standing</span></div>
          </div><p className="small">{flags.scoreboard.graded===0 ? 'No flag has reached a known outcome yet, so there is no false-flag rate to claim. History starts now.' : 'Only flags with a known outcome are graded.'}</p><Detail title="How grading works"><p className="small">{flags.scoreboard.grading}</p></Detail></div>}
        <div className="card"><h2>Alerts</h2>
          {flags?.flags?.length ? flags.flags.map((f:any)=><div className="check" key={f.id}>
            <p><span className={`tag ${f.severity==='critical'?'crit':f.severity==='high'?'high':'med'}`}>{f.severity.toUpperCase()}</span> <b>{f.title}</b> <span className="small">{f.target} · {fmtDate(f.at)}{f.simulated?' · simulated example, not a live event':''}</span></p>
            <p className="small"><b>Money:</b> {f.packet?.moneyConsequence}<br/><b>Action:</b> {f.packet?.recommendedChange}</p>
            <Detail title="Evidence and detail"><p className="small"><b>What changed:</b> {f.whatChanged}<br/><b>Evidence:</b> {f.evidence}<br/><b>Cleared by:</b> {f.invalidation}<br/><b>Compared with similar pools:</b> {f.baseline?.note}<br/><b>Recorded fingerprint:</b> <code className="hash">{f.hash?.slice(0,16)}…</code></p></Detail>
            <div className="actions"><button className="btn ghost small-btn" onClick={()=>navigator.clipboard?.writeText(f.shareCard||'')}>Copy flag card text</button><button className="btn ghost small-btn" onClick={()=>downloadFlagCard(f)}>Download flag card image</button></div></div>)
          : <p className="sub">No alerts yet. Press Recheck now and Vigil starts watching.</p>}
        </div>
        <NextStep text="Next: check the proof" onClick={() => setView('evidence')} />
      </section>}

      {view === 'reports' && <section><h1>Reports</h1>
        {liveGate}
        <div className="card">
<p className="sub">Every check produces a report with a fingerprint, so anyone can tell if it was altered.</p>
          {d && <>
            <table><tbody>
              <tr><td>Live report</td><td>{d.investigation ? `${d.investigation.target.label} · ${d.investigation.network.label} · support ${d.investigation.support.level}` : `${d.focus?.pool} · ${b?.verdict}`} · {fmtDate(d.fetchedAt)}</td></tr>
              <tr><td>Method</td><td>{d.envelope?.methodology || `version ${b?.methodVersion}`}</td></tr>
              {d.envelope && <tr><td>Integrity claim</td><td>{d.envelope.integrityClaim}</td></tr>}
            </tbody></table>
            <HashRow label="Live report fingerprint" value={d.reportHashSha256} />
            <div className="actions">
              <button className="btn" onClick={downloadReport}>Open / download live report (JSON)</button>
              <a className="btn ghost" href={`/api/reports?hash=${d.reportHashSha256}`} target="_blank" rel="noreferrer">Open stored copy</a>
            </div>
          </>}
          {d?.history && <>
            <h2 className="spaced">What changed since the previous assessment?</h2>
            <p className="sub">{d.history.available
              ? <>Previous assessment {fmtDate(d.history.previousFetchedAt)}: {d.history.previousVerdict} → now {d.history.currentVerdict}. Change in simulated attacker profit: {$(d.history.exposureChange.attackerProfitUsd)}. {d.history.safeguardsImplemented}</>
              : 'No previous assessment for this pool in this session yet. Run the live assessment again later to compare change over time.'}</p>
          </>}
          {reports?.reports?.length > 0 && <>
            <h2 className="spaced">Reports from this session</h2>
            {reports.reports.map((r: any) => (
              <div className="hashrow" key={r.hash}>
                <p className="small hashlabel">{r.mode === 'live' ? 'Live check' : 'YieldBlox replay'} · {r.verdict}{r.focusPool ? ` · ${r.focusPool}` : ''}{r.fetchedAt ? ` · ${fmtDate(r.fetchedAt)}` : ''}</p>
                <div className="hashline"><code className="hash">{r.hash}</code><CopyButton value={r.hash} label="report hash" />
                  <a className="btn ghost small-btn" href={`/api/reports?hash=${r.hash}`} target="_blank" rel="noreferrer">Open report</a></div>
              </div>
            ))}
          </>}
          <h2 className="spaced">What these reports do not claim</h2>
          {(d?.limits || [
            'Advisory and verification only; Vigil does not block transactions on pools it does not operate.',
            'PASS means implemented tests passed under stated assumptions; never universally safe.',
          ]).map((l: string) => <p className="sub" key={l}>• {l}</p>)}
        </div>
        <NextStep text="Next: check the proof" onClick={() => setView('evidence')} />
      </section>}

      {view === 'evidence' && <section><h1>Proof</h1>
        <div className="card"><h2>Proof record (Stellar Testnet)</h2>
          <p className="sub">Each report has a fingerprint. If anyone changes the report, the fingerprint breaks. Anyone can check.</p>
          <ol className="timeline">
            <li><b>Assess live</b><span>Testnet data; historical examples labelled. Simulated consequence kept separate from what was seen live.</span></li>
            <li><b>Fingerprint the report</b><span>Any change to the report breaks its fingerprint.</span></li>
            <li><b>Record on Testnet</b><span>Fingerprint, verdict and method version recorded as evidence.</span></li>
            <li><b>Verify independently</b><span>Genuine report must match; tampered verdict must fail.</span></li>
          </ol>
          <h2 className="spaced">Already recorded on-chain</h2>
          <p className="sub">An earlier live report was recorded in this transaction. Its hash is the recorded one — it will not match a fresh live report, because live market data changes between runs.</p>
          <HashRow label="Recorded report fingerprint" value={RECORDED_HASH} />
          <HashRow label="Record transaction (Testnet)" value={RECORD_TX} href={`${EXPLORER}/tx/${RECORD_TX}`} />
          <HashRow label="Evidence registry (Testnet)" value={CONTRACT_ID} href={`${EXPLORER}/contract/${CONTRACT_ID}`} />
          <h2 className="spaced">This session's live report</h2>
          {liveGate}
          {d && <>
            <p className="sub">{d.reportHashSha256 === RECORDED_HASH
              ? 'This session\u2019s report hash matches the recorded hash.'
              : 'This session\u2019s live report is new and has not been recorded on-chain yet, so its hash differs from the recorded hash above. That difference is expected — verify it with the two checks below.'}</p>
            <HashRow label="Current live report fingerprint (not yet recorded)" value={d.reportHashSha256} />
            <h2 className="spaced">Check it yourself</h2>
            <p className="sub">1. Verify the genuine report — the hash must match. 2. Tamper with the verdict and verify again — it must fail. 3. Open the record transaction on the explorer to see the earlier recorded hash.</p>
            <div className="actions">
              <button className="btn" onClick={() => verify('genuine')}>Verify genuine report</button>
              <button className="btn ghost" onClick={() => verify('tamper')}>Negative control: tamper the verdict and verify</button>
            </div>
            {genuine && <p className="note">Genuine report — verification valid: <b>{String(genuine.valid)}</b>. {genuine.meaning}</p>}
            {tamper && <p className="note">Tampered report — verification valid: <b>{String(tamper.valid)}</b>. {tamper.meaning}</p>}
          </>}
        </div>
        <NextStep text="Back to the start: live discovery" onClick={() => setView('overview')} />
      </section>}
    </main>
    <footer>
      <p className="small">Vigil — get flagged before Stellar DeFi risk becomes reality. Advisory and verification only, never enforcement, never a claim of universal safety. Works on Stellar Testnet without a wallet or account; Orbit and YieldBlox are labelled historical examples.</p>
    </footer>
    </div>
  </div>;
}
