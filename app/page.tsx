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
  overview: 'Overview', assess: 'New Assessment', results: 'Assessment Results',
  investigations: 'Investigations', flags: 'Flags', verify: 'Verification', reports: 'Reports', evidence: 'Evidence',
};
const STAGES = [
  'Loading the labelled historical example…',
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
  if (avail.length < 2) return <div className="card"><h2>Compare workspace</h2><p className="sub">Run a second assessment (generic check or replay) to compare configurations side by side.</p></div>;
  async function run() {
    setErr('');
    const r = await fetch('/api/compare', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: avail[Math.min(ai, avail.length - 1)].data, b: avail[Math.min(bi, avail.length - 1)].data }) });
    const j = await r.json(); if (!r.ok) setErr(j.error || 'Compare failed'); else setOut(j);
  }
  return <div className="card"><h2>Compare workspace — two configurations / reports</h2>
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
    <p className="eyebrow">Distinctive · configuration flight recorder · live snapshot</p>
    <h2>Distance to danger, blast radius, what changed — before guards must block</h2>
    <p className="sub">{data.position}</p>
    <p className="small"><b>{snap.pool}</b> · {snap.statusLabel} · verdict {snap.verdict}
      {snap.conditional ? ' (conditional — borrowing currently unavailable, not an active exploit)' : ''}
      {' '}· snapshot {fmtDate(snap.fetchedAt)} · <a href="/api/distinctive" target="_blank" rel="noreferrer">API JSON</a></p>
    <p className="small">{data.boundary}</p>

    <h3 className="dist-h">1 · Distance to danger — {dist.standingCount} standing checks, {dist.pastDangerLine} past the line</h3>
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
    <Detail title="How distance to danger is measured"><p className="small">{dist.method} {snap.source}</p></Detail>

    <h3 className="dist-h">2 · Blast radius — {blast.affected.length} connected parts</h3>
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
      {blast.map.unknowns.map((u: string, i: number) => <p className="small" key={i}>{u}</p>)}</Detail>}

    <h3 className="dist-h">3 · What changed — flight-recorder timeline</h3>
    <ol className="timeline dist-timeline">
      {changed.timeline.map((e: any, i: number) => <li key={e.at + e.title + i}>
        <b>{e.title}</b><span>{fmtDate(e.at)} · {e.kind}{e.simulated ? ' · simulated specimen, not a live event' : ''}</span>
        <span>{e.detail}</span></li>)}
    </ol>
    <p className="small">{changed.baselineNote} {changed.method}</p>

    <h3 className="dist-h">4 · Operator sign-off packet — accept or act</h3>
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
    </div>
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
  const [gForm, setGForm] = useState({protocol:'',pool:'',assetCode:'',assetIssuer:'',cap:100000,cFactor:0.8,lFactor:0.95,oracleType:'dex-vwap',guardType:'previous-window',oraclePrice:'',poolBorrowableUsd:''});
  const [gErr, setGErr] = useState('');
  const [invQuery,setInvQuery]=useState(''); const [inv,setInv]=useState<any>(null); const [invErr,setInvErr]=useState(''); const [followQ,setFollowQ]=useState(''); const [followA,setFollowA]=useState('');
  const prefilled = useRef(false);
  const [tour, setTour] = useState(-1); const closeTour = () => { localStorage.setItem('vigil-tour-seen', '1'); setTour(-1); }; const TOUR=[['Get flagged','Watch any Stellar pool, protocol or contract walletless. Vigil rechecks on schedule and flags material changes only — no spam.'],['Bug-hunt investigation','Every flag is earned: connected parts mapped, damaging configurations quantified, overlooked checks hunted. Unknown is never called safe.'],['Action packet','Each flag carries the exact parameter change to test, simulated before/after, governance-ready.'],['Evidence receipt','Reports are hash pre-committed and recorded on Soroban testnet. Anyone can verify nothing was altered.'],['Delivery and your account','Get flagged wherever you want: in-app, webhook, Discord, Slack, Telegram, email, RSS, API. No account or wallet needed — sign in with email only if you want your watchlist, delivery and flags saved.']];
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
    setAuthMsg('Signed out. Vigil still works without an account.');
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
      if (!api) { setShowAccount(true); setAuthMsg('Freighter was not found in this browser. Install Freighter, or paste your Stellar address below. A wallet is never required.'); return; }
      const res = api.requestAccess ? await api.requestAccess() : api.getPublicKey ? await api.getPublicKey() : null;
      const address = typeof res === 'string' ? res : res?.address || res?.publicKey;
      if (!address) { setShowAccount(true); setAuthMsg('Freighter did not share an address. Paste it below instead — a wallet is never required.'); return; }
      if (account) linkWallet(address);
      else { setWalletInput(address); setShowAccount(true); setAuthMsg('Wallet found: ' + shortAddr(address) + '. Sign in with email to save it to your account, or keep using Vigil without an account.'); }
    } catch { setAuthMsg('Freighter connection was cancelled. A wallet is never required to use Vigil.'); }
  }
  const [flags, setFlags] = useState<any>(null); const [watchTarget, setWatchTarget] = useState(''); const [flagMsg, setFlagMsg] = useState(''); const [followSrc, setFollowSrc] = useState(''); const [dForm,setDForm]=useState({channel:'discord',target:'',pool:'*',minSeverity:'high',botToken:''}); const [dSub,setDSub]=useState<any>(null);
  async function loadFlags(){ try{ const r=await fetch('/api/flags'); setFlags(await r.json()); }catch{} }
  const [distinctiveFallback, setDistinctiveFallback] = useState<any>(null);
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
    setFlagMsg(`Subscribed via ${j.subscribed.channel}. ${j.note||''} Unsubscribe token: ${j.unsubscribeToken}`); await loadFlags(); if(tokenRef.current) loadAccount(tokenRef.current); }
  async function testDelivery(){ if(!dSub)return; const r=await fetch('/api/flags/test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:dSub.subscribed.id,token:dSub.unsubscribeToken})});
    const j=await r.json(); setFlagMsg(j.error||`Test flag via ${j.channel}: ${j.test.ok?'delivered':'not delivered — '+(j.test.note||j.test.status)}`); await loadFlags(); }
  async function unsubscribeDelivery(){ if(!dSub)return; const r=await fetch('/api/flags/subscribe',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:dSub.subscribed.id,token:dSub.unsubscribeToken})});
    const j=await r.json(); setFlagMsg(j.error||`Unsubscribed ${j.channel}.`); if(!j.error)setDSub(null); await loadFlags(); }
  async function subscribe(){ if(!watchTarget.trim())return;
    const r=await fetch('/api/flags/watch',{method:'POST',headers:{'content-type':'application/json',...authHeaders()},body:JSON.stringify({target:watchTarget})});
    const j=await r.json(); setFlagMsg(j.error||`Watching ${j.subscribed.target}. ${j.delivery}`); await loadFlags(); if(tokenRef.current) loadAccount(tokenRef.current); }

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
    const v = new URLSearchParams(window.location.search).get('view');
    if (v && ['overview','assess','results','investigations','flags','verify','reports','evidence'].includes(v)) setView(v as View);
    loadLive();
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
    if (!localStorage.getItem('vigil-tour-seen')) setTour(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
    const query=(q??invQuery).trim(); if(!query){setInvErr('Describe an investigation, search a protocol or pool, or paste a contract address.');return;}
    setInvErr(''); setBusy('investigate'); setFollowA('');
    try{const r=await fetch('/api/investigate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query})});
      const j=await r.json(); if(!r.ok)throw new Error(j.detail||j.error||'Investigation failed'); setInv(j);
    }catch(e:any){setInvErr(e.message||'Investigation failed');} setBusy('');
  }
  async function runFollow(){
    if(!followQ.trim())return;
    const r=await fetch('/api/investigate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:followQ,context:inv?.assessment||d||{}})});
    const j=await r.json(); setFollowA(j.answer||j.detail||'No answer available.'); setFollowSrc(j.source||'');
  }
  async function verify(kind: 'genuine' | 'tamper') {
    if (!d) return;
    const copy = JSON.parse(JSON.stringify(d)); delete copy.reportHashSha256;
    if (kind === 'tamper') copy.before.verdict = copy.before.verdict === 'PASS' ? 'FAIL' : 'PASS';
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

  const conditionalWording = d && b.verdict !== 'PASS' ? `Vigil identified a conditional configuration exposure in Blend's ${d.focus.pool} pool. If borrowing resumes and the concentrated USTRY ask liquidity withdraws, the model estimates approximately ${$(d.headline.netExtractionUsd)} in potential net extraction before unverified ${d.borrowAsset?.asset || 'borrowed-asset'} exit costs. The pool is currently ${d.focus.statusLabel}, so this is not a claim of an active exploit. Vigil identifies the exposure at the configuration level and tests safeguards before borrowing can resume. If the configuration changes, the pool unfreezes, or liquidity improves, Vigil reassesses from fresh live data — this finding is not hardcoded.` : '';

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
      <div className="sidebar-bottom" aria-live="polite"><span className={`status-dot ${connectionClass}`} /> STELLAR TESTNET <span className="network-live">{connectionLabel}</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div><div className="topbar-kicker">VIGIL / GET FLAGGED BEFORE IT BREAKS</div></div>
        <div className="topbar-actions">
          <button className="btn ghost small-btn" onClick={()=>setTour(0)}>Walkthrough</button>
          <button className="btn ghost small-btn" onClick={connectFreighter}>{account?.walletAddress ? 'Wallet ' + shortAddr(account.walletAddress) : 'Connect wallet'}</button>
          <button className="btn small-btn" onClick={()=>setShowAccount(true)}>{account ? account.email : 'Sign in'}</button>
        </div>
        <div className="topbar-status"><span className="status-dot status-idle" /> Advisory only · No transaction enforcement</div>
      </header>
{tour>=0&&<div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Vigil walkthrough">
        <div className="tour-card"><p className="eyebrow">Welcome to Vigil · {tour+1} of {TOUR.length}</p>
        <div className="tour-dots" aria-hidden="true">{TOUR.map((_,i)=><span key={i} className={i===tour?'on':''} />)}</div>
        <h2>{TOUR[tour][0]}</h2><p className="sub">{TOUR[tour][1]}</p>
        <div className="actions">
          {tour>0&&<button className="btn ghost" onClick={()=>setTour(tour-1)}>Back</button>}
          {tour<TOUR.length-1?<button className="btn" onClick={()=>setTour(tour+1)}>Next</button>
          :<button className="btn" onClick={()=>{closeTour();setView('flags');}}>Start watching — get flagged</button>}
          <button className="btn ghost" onClick={closeTour}>Skip</button>
        </div></div></div>}
{showAccount&&<div className="tour-overlay" role="dialog" aria-modal="true" aria-label="Your Vigil account">
        <div className="tour-card account-card">
          <p className="eyebrow">Your account · optional</p>
          <h2>{account ? 'Saved to your account' : 'Sign in, or keep going without one'}</h2>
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
      {view === 'overview' && <section>
        <div className="flag-strip">
          <div><p className="eyebrow">Get flagged · walletless</p>
          <h2>Get flagged before Stellar DeFi risk becomes reality.</h2>
          <p className="small">For the pool operator, asset issuer or risk team who must act before borrowing resumes or a configuration turns dangerous. Material changes only. {flags?.flags?.length ? `${flags.flags.length} flag(s) in the feed.` : 'No flags yet — watch a target or run a recheck.'}</p></div>
          <div className="flag-strip-actions">
            <div className="inv-row"><label className="sr-only" htmlFor="home-watch">Watch target</label>
            <input id="home-watch" value={watchTarget} onChange={e=>setWatchTarget(e.target.value)} placeholder="Pool, protocol or contract (C…)" />
            <button className="btn" onClick={subscribe}>Watch — get flagged</button></div>
            <div className="actions"><button className="btn ghost" onClick={()=>setView('flags')}>Open flags feed →</button>
            <button className="btn ghost" onClick={()=>runRecheck(false)} disabled={busy==='recheck'}>{busy==='recheck'?'Rechecking…':'Recheck now'}</button><button className="btn ghost" onClick={()=>setTour(0)}>Walkthrough</button></div>
            {flagMsg&&<p className="note" aria-live="polite">{flagMsg}</p>}
          </div>
          <div className="live-journey" aria-label="Vigil live journey">
            <div className="journey-step"><span>1 · LIVE POOLS</span><b>{d ? `${d.pools.length} Blend pools verified live` : 'Discovering pools…'}</b><small>{d ? d.pools.map((x:any)=>x.name).join(' · ') : 'Stellar testnet, walletless'}</small></div>
            <div className="journey-arrow">→</div>
            <div className="journey-step"><span>2 · LIVE CHECK</span><b>{busy==='live' ? STAGES[stage] : d ? `${d.focus.pool} checked ${fmtDate(d.fetchedAt)}` : 'Check running…'}</b><small>Oracle vs executable liquidity · bug-hunt checks</small></div>
            <div className="journey-arrow">→</div>
            <div className="journey-step flag-step"><span>3 · FLAG</span><b>{d ? `${displayVerdict} — ${d.focus.pool} ${d.focus.statusLabel}` : 'Flag pending live check'}</b><small>{d ? `Potential net ${$(d.headline.netExtractionUsd)} before unverified exit costs · conditional, not active exploit` : ''}</small></div>
            <div className="journey-arrow">→</div>
            <div className="journey-step"><span>4 · ACTION PACKET</span><b>{flags?.flags?.[0]?.packet?.recommendedChange || 'Keep borrowing frozen until safeguards pass; test cap halved and coverage ≥2.00×'}</b><small>Exact parameter change, simulated before/after in Verification</small></div>
            <div className="journey-arrow">→</div>
            <div className="journey-step"><span>5 · EVIDENCE RECEIPT</span><b>{d?.reportId || 'Report hash on assessment'}</b><small>Testnet evidence registry · verify in Evidence</small></div>
          </div>
          <div className="proof-strip small-proof" aria-label="Live proof">
            {!!flags?.proof?.poolsWatched&&<span><b>{flags.proof.poolsWatched}</b> pools watched</span>}
            {!!flags?.proof?.targetsChecked&&<span><b>{flags.proof.targetsChecked}</b> targets checked</span>}
            {!!flags?.proof?.flagsStanding&&<span><b>{flags.proof.flagsStanding}</b> flags standing</span>}
            {!!flags?.proof?.receipts&&<span><b>{flags.proof.receipts}</b> hash receipts</span>}
            <span>Last recheck <b>{flags?.proof?.lastRecheck ? fmtDate(flags.proof.lastRecheck) : 'not yet'}</b></span>
          </div>
        </div>

        {d?.distinctive
          ? <DistinctivePanel data={d.distinctive} anchor="distinctive-home" />
          : !err && <div className="card distinctive" id="distinctive-home">
              <p className="eyebrow">Distinctive · configuration flight recorder</p>
              <h2>Distance to danger, blast radius, what changed — before guards must block</h2>
              <p className="sub">Reading the live Orbit snapshot: distance to danger per standing check, the blast radius across connected parts, the what-changed timeline, and the operator sign-off packet.</p>
            </div>}
        <div className="card judges-card">
          <p className="eyebrow">Judges start here · 60 seconds · no wallet, no account</p>
          <h2>See Vigil flag, act and prove it</h2>
          <ol className="judge-steps">
            <li><b>0:00 Walkthrough</b><span>What Vigil does, in five short steps.</span><button className="btn ghost small-btn" onClick={()=>setTour(0)}>Open</button></li>
            <li><b>0:15 Live flag</b><span>Standing flags, money at risk, exact action packet.</span><button className="btn ghost small-btn" onClick={()=>setView('flags')}>Open flags</button></li>
            <li><b>0:30 Recheck live</b><span>Recheck watched pools now; material changes flag.</span><button className="btn ghost small-btn" onClick={()=>runRecheck(false)} disabled={busy==='recheck'}>{busy==='recheck'?'Rechecking…':'Recheck'}</button></li>
            <li><b>0:45 Get flagged your way</b><span>Webhook, Discord, Slack, Telegram, email, RSS, API or MCP for agents.</span><button className="btn ghost small-btn" onClick={()=>setView('flags')}>Choose channel</button></li>
            <li><b>0:60 Evidence</b><span>Verify the recorded fingerprint yourself.</span><button className="btn ghost small-btn" onClick={()=>setView('evidence')}>Verify</button></li>
          </ol>
          <p className="small"><b>Named user:</b> the Blend pool operator, asset issuer or risk team deciding whether to accept, resume or unfreeze a configuration. <b>Money outcome:</b> get flagged before a damaging configuration can be used, with the exact change to test.</p>
        </div>
        <div className="card">
          <h2>Real, simulated, not yet — plainly</h2>
          <div className="scroll"><table><thead><tr><th>Real and live</th><th>Simulated, labelled</th><th>Not yet / not claimed</th></tr></thead>
          <tbody><tr><td>Pools, prices, liquidity, admin state and flags read live; standing flags and scoreboard; delivery subscriptions; evidence fingerprint recorded on Stellar Testnet.</td>
          <td>Attacker profit, potential net extraction and safeguard before/after. Potential net is before unverified exit costs; a frozen pool is conditional, not an active exploit.</td>
          <td>Vigil does not block transactions. Telegram and email sending switch on when Vigil's sender is configured. Complete mainnet history and mainnet LP concentration are not claimed. Scoreboard grading starts from flags raised now.</td></tr></tbody></table></div>
          <p className="small"><b>Enforcement boundary:</b> some tools guard one price input or block one transaction inside a pool. Vigil is different: it watches the whole connected configuration across protocols and flags earlier, with an action packet for the operator. Advisory and verification only — never prevention, never universal safety.</p>
          <Detail title="How Vigil maps to Stellar Hacks: Full Orbit"><p className="small">Blend pools and collateral configurations · Reflector and other price sources checked against executable liquidity · Soroban Testnet evidence registry · agent-ready MCP flag feed at <code>/api/mcp</code> plus API and RSS · walletless first, optional email account and Freighter label. Built during the submission period; Orbit and YieldBlox are labelled historical specimens, not the product.</p></Detail>
        </div>
        <div className="card investigate-card">
          <p className="eyebrow">How Vigil earns the flag</p>
          <h2>Investigate anything on Stellar DeFi</h2>
          <p className="small">Search or paste a contract (C…). Unknown is never called safe.</p>
          <div className="inv-row">
            <label className="sr-only" htmlFor="inv-query">Investigation search</label>
            <input id="inv-query" value={invQuery} onChange={e=>setInvQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')runInvestigate();}} placeholder="Blend Orbit pool · Soroswap · paste contract address · is this oracle supported by liquidity?" />
            <button className="btn" onClick={()=>runInvestigate()} disabled={busy==='investigate'}>{busy==='investigate'?'Investigating…':'Investigate'}</button>
          </div>
          <div className="inv-chips">
            {['Find Blend lending pools','Orbit pool','Soroswap','Aquarius','Phoenix'].map(c=><button key={c} className="btn ghost small-btn" onClick={()=>{setInvQuery(c);runInvestigate(c);}}>{c}</button>)}
            <button className="btn ghost small-btn" onClick={()=>setView('assess')}>Check any protocol / issuer →</button>
          </div>
          {invErr&&<p className="note" role="alert">{invErr}</p>}
          {inv&&<div className="inv-result" aria-live="polite">
            {inv.contract&&<><h3>{inv.contract.classification}</h3>
              <p className="small"><code className="hash">{inv.contract.address}</code></p>
              <p>Exists on Stellar Testnet: <b>{inv.contract.exists?'yes, verified live':'not found / unreadable'}</b>{inv.contract.wasmHash&&<> · Wasm hash <code className="hash">{inv.contract.wasmHash.slice(0,16)}…</code></>}</p>
              <p className="small">{inv.contract.capability}</p></>}
            {inv.pools?.length>0&&<><h3>Pools found</h3>{inv.pools.map((x:any)=><p key={x.id}><b>{x.name}</b> <span className="small">{x.label} · <code className="hash">{x.id.slice(0,10)}…</code></span> <button className="btn ghost small-btn" onClick={()=>runInvestigate(x.id)}>Investigate</button></p>)}</>}
            {inv.protocols?.length>0&&<><h3>Protocols</h3>{inv.protocols.map((x:any)=><p key={x.name}><b>{x.name}</b> <span className="small">{x.type} · {x.label}</span></p>)}</>}
            {inv.assets?.length>0&&<><h3>Assets found</h3>{inv.assets.map((x:any,i:number)=><p key={i}><b>{x.code}</b> <span className="small">issuer <code className="hash">{x.issuer?.slice(0,10)}…</code></span></p>)}</>}
            {inv.assessment&&<p><b>Assessment:</b> {inv.assessment.focus?.pool} · verdict {inv.assessment.before?.verdict} · potential net {$(inv.assessment.headline?.netExtractionUsd)} before unverified exit costs · {inv.assessment.currentExploitability||''}</p>}
            {inv.ammPools?.length>0&&<><h3>Stellar liquidity pools found live</h3>{inv.ammPools.slice(0,5).map((x:any)=><p key={x.id}><b>{x.reserves.map((r:any)=>r.asset).join(' / ')}</b> <span className="small">fee {x.feeBp}bp · {x.totalTrustlines} holders</span> <button className="btn ghost small-btn" onClick={()=>runInvestigate(x.id)}>Investigate pool</button></p>)}</>}
            {inv.presence&&<><h3>Testnet protocol presence, verified live</h3>
              <p><b>Blend:</b> <span className="small">{inv.presence.blend?.poolDetails?inv.presence.blend.poolDetails.map((x:any)=>`${x.name||x.id.slice(0,8)} (${x.verifiedLive?'checked live':'could not be read'})`).join(' · '):'Could not be read live right now.'}</span></p>
              <p><b>Soroswap:</b> <span className="small">{inv.presence.soroswap?.totalPairs!=null?`${inv.presence.soroswap.totalPairs} pairs found live` : 'Could not be read live right now.'} {inv.presence.soroswap?.sampledPairs?.map((x:any)=><button key={x.id} className="btn ghost small-btn" onClick={()=>runInvestigate(x.id)}>{x.name||x.id.slice(0,8)}</button>)}</span></p>
              <p><b>Aquarius:</b> <span className="small">{inv.presence.aquarius?.contractName ? 'found live' : 'Could not be read live right now.'} · sample pools: {inv.presence.aquarius?.samplePair?.pools?.length??0} {inv.presence.aquarius?.samplePair?.pools?.slice(0,3).map((id:string)=><button key={id} className="btn ghost small-btn" onClick={()=>runInvestigate(id)}>{id.slice(0,8)}…</button>)}</span></p>
              <p><b>Phoenix:</b> <span className="small">Not present on Stellar Testnet yet, so Vigil does not claim to check it.</span></p></>}
            {inv.pool&&<><h3>{inv.pool.name||inv.contract?.classification}</h3><p className="small">{supportLabel(inv.pool.supportLevel)} · reserves {(inv.pool.reserves||[]).join(' / ')}</p>{inv.pool.findings?.map((f:string,i:number)=><p key={i}>{f}</p>)}</>}
            {inv.kind==='amm-pool'&&<><h3>{inv.classification}</h3><p className="small">{supportLabel(inv.supportLevel)}</p>{inv.findings.map((f:string,i:number)=><p key={i}>{f}</p>)}</>}
            {(inv.hunt||inv.assessment?.hunt||inv.pool?.hunt)&&<HuntPanel hunt={inv.hunt||inv.assessment?.hunt||inv.pool?.hunt} title="Bug hunt: connected parts and overlooked configurations" />}
            {inv.next&&<p className="small">{inv.next}</p>}
            <div className="inv-row">
              <label className="sr-only" htmlFor="follow-q">Follow-up question</label>
              <input id="follow-q" value={followQ} onChange={e=>setFollowQ(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')runFollow();}} placeholder="Follow up: is it exploitable today? what safeguards? evidence?" />
              <button className="btn ghost" onClick={runFollow}>Ask</button>
            </div>
            {followA&&<><p className="note" style={{whiteSpace:'pre-wrap'}}>{followA}</p></>}
            <Detail title="What Vigil can check today"><p className="small">Blend in full · Soroswap and Aquarius on Testnet · Stellar liquidity pools · any configuration you enter · unknown contracts (existence and code only). Phoenix is not on Testnet yet. What Vigil cannot check yet is labelled, never guessed.</p></Detail>
          </div>}
        </div>
        {liveGate}
        {d && <>
          <div className="proof-hero">
            <div>
              <p className="eyebrow">Stellar Testnet · walletless · material changes only</p>
              <h1>Get flagged<span className="accent-line">before Stellar DeFi risk becomes reality.</span></h1>
              <p className="hero-lede">Vigil watches for you, flags what could break, proves it. Advisory only.</p>
              <p className="hero-proof-line">Live assessment · {fmtDate(d.fetchedAt)} · no wallet, no account.</p>
              <div className="actions">
                <button className="btn" onClick={() => setView('flags')}>Get flagged — watch a pool →</button>
                <button className="btn ghost" onClick={() => setView('investigations')}>See why: the finding</button>
                <button className="btn ghost" onClick={loadLive} disabled={busy === 'live'}>{busy === 'live' ? STAGES[stage] : 'Run live assessment again'}</button>
              </div>
            </div>
            <div className="proof-card">
              <div className="proof-inner">
                <div className="proof-head"><h2>Live assessment · {d.protocol}</h2><span className={`verdict ${displayVerdict}`}>{displayVerdict}</span></div>
                {poolFrozen && b.verdict !== 'PASS' && <div className="condition-banner"><span className="condition-pill">POOL FROZEN</span><div><b>Conditional configuration exposure</b><p>Borrowing is currently unavailable. This is not an active-exploit finding.</p></div></div>}
                <p className="small pairlabel">POTENTIAL NET EXTRACTION · SIMULATED · CONDITIONAL ON BORROWING RESUMING{poolFrozen ? ' · POOL CURRENTLY FROZEN' : ''}</p>
                <div className="hero-number">{$(d.headline.netExtractionUsd)}</div>
                <p className="hero-sub">After surrendered collateral, before unverified {d.borrowAsset?.asset || 'borrowed-asset'} exit costs. {poolFrozen ? 'Not an active exploit: borrowing is currently unavailable.' : 'Simulated consequence, not realised loss.'}</p>
                <div className="stat-grid">
                  <div className="stat-tile"><b>{$(d.headline.costToMoveOracleUsd)}</b><span>Sustain cost, simulated</span></div>
                  <div className="stat-tile"><b className="red">{$(d.headline.borrowableAtInflatedPriceUsd)}</b><span>Gross extractable, simulated</span></div>
                  <div className="stat-tile"><b>{$(d.headline.availableBorrowingLiquidityUsd)}</b><span>Borrowing liquidity (caps gross)</span></div>
                  <div className="stat-tile"><b>{price(d.focus.oraclePrice)}</b><span>USTRY oracle</span></div>
                  <div className="stat-tile"><b>{d.focus.cFactor}</b><span>Collateral factor</span></div>
                  <div className="stat-tile"><b>{d.focus.supplyCap.toLocaleString('en-GB')}</b><span>Supply cap</span></div>
                </div>
                <ExposureScale cost={d.headline.costToMoveOracleUsd} gross={d.headline.borrowableAtInflatedPriceUsd} net={d.headline.netExtractionUsd} />
              </div>
              <div className="proof-foot">
                <button onClick={() => setView('results')}>See the full assessment ↗</button>
                <button onClick={() => setView('evidence')}>Verify the evidence ↗</button>
              </div>
            </div>
          </div>
          <div className="card">
            <p className="sub">Focus Vigil found itself: <b>{d.focus.pool}</b> · <b>{d.focus.statusLabel}</b>.</p>
            <Detail title="How the sustaining cost is estimated"><p className="small">A floor estimate from repeated self-trades in each price window at a labelled 0.5% cost rate. It excludes the capital needed to clear the ask book ({$(d.headline.askClearingCostUsd)} of asks sit below the target price) and to acquire collateral. This pair alone does not decide the verdict.</p></Detail>
            <p className="note">{conditionalWording || d.currentExploitability}</p>
            <p><b>Should this configuration be accepted?</b> {b.policyVerdict}</p>
            <p className="small">{b.verdictMeaning}</p>
          </div>
          <div className="card"><div className="cardhead"><h2>Discovered Blend pools</h2><span className="tag obs">OBSERVED LIVE</span></div>
            <p className="small">Last check {fmtDate(d.fetchedAt)} · {d.pools.length} pools discovered and verified live.</p>
            <div className="scroll"><table><thead><tr><th>Pool</th><th>Status</th><th className="num">Reserves</th><th className="num">USTRY c-factor</th><th>Verification</th></tr></thead>
            <tbody>{d.pools.map((p: any) => { const u = p.reserves?.find((r: any) => r.asset === 'USTRY');
              return <tr key={p.id} className={p.name===d.focus.pool?'pool-row-focus':''}>
                <td><b>{p.name}</b>{p.name===d.focus.pool && <span className="small block">focus condition</span>}</td>
                <td>{p.statusLabel ? <StatusChip label={p.statusLabel} /> : <span className="small">status unavailable</span>}</td>
                <td className="num">{p.reserves?.length ?? '—'}</td>
                <td className="num">{u ? u.cFactor : '—'}</td>
                <td className="small">{p.verifiedLive ? 'Checked live' : 'Could not be read live'}</td>
              </tr>; })}</tbody></table></div>
            <Detail title="How these pools were found"><p className="small">Pools are discovered and checked live on Stellar. Anything Vigil cannot read is labelled, not guessed.</p></Detail></div>
          <div className="card"><div className="cardhead"><h2>Check any Stellar protocol, pool or asset</h2><span className="tag obs">LIVE MARKET</span></div>
            <p className="sub">Any Stellar protocol, pool operator or asset issuer can check a setup now against the live market. Values you enter are labelled as yours; market data is seen live.</p>
            <div className="actions"><button className="btn" onClick={() => setView('assess')}>Check your protocol or asset →</button></div></div>
          <NextStep text="Next: the finding Vigil ranked first" onClick={() => setView('investigations')} />
        </>}
      </section>}

      {view === 'assess' && <section><h1>New Assessment</h1>
        <p className="sub">Test a proposed setup before approval. Values start from the live {d?.focus?.pool || 'focus'} condition — change them to test safeguards.</p>
        <Detail title="What this form does"><p className="small">It replays your values against a known-failure reconstruction market so setups can be compared. It does not re-run the live {d?.focus?.pool || 'focus'} market; the live before-and-after is on Verification.</p></Detail>
        <div className="card"><h2>How the components connect</h2>
          <div className="chain">{['Collateral asset · USTRY', 'Stellar DEX liquidity', 'Oracle price', 'Blend valuation', 'Borrowing capacity', 'Liquidation exit'].map((n, i) =>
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
            <button className="btn" onClick={runReplay} disabled={busy === 'replay'}>{busy === 'replay' ? 'Assessing…' : 'Assess this configuration'}</button>
            <button className="btn ghost" onClick={() => { loadLive(); setView('overview'); }}>Run live assessment</button>
          </div>
        </div>
        <div className="card"><h2>Check any Stellar protocol, pool or asset issuer</h2>
          <p className="sub">Enter the setup as proposed. Vigil checks it against the live market, tests safeguards, and produces a report you can verify.</p>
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
          <div className="actions"><button className="btn" onClick={runGeneric} disabled={busy==='generic'}>{busy==='generic'?'Assessing against live liquidity…':'Assess my protocol / asset'}</button></div>
        </div>
        <NextStep text="Next: inspect the live assessment" onClick={() => setView('results')} />
      </section>}

      {view === 'results' && <section><h1>Assessment Results</h1>
        {liveGate}
        {d && <>
          <div className="card">
            <div className="cardhead"><h2>Live focus: {d.focus.pool} · USTRY</h2><span className={`verdict ${displayVerdict}`}>{displayVerdict}</span></div>
            {poolFrozen && b.verdict !== 'PASS' && <div className="condition-banner"><span className="condition-pill">POOL FROZEN</span><div><b>Conditional configuration exposure</b><p>Borrowing is currently unavailable. This is not an active-exploit finding.</p></div></div>}
            <p className="small">{b.verdictMeaning} Assessed {fmtDate(d.fetchedAt)}.</p>
            <p className="note">{conditionalWording || d.currentExploitability}</p>

            <div className="stage-rail" aria-label="Assessment stages">
              <div className="stage"><span className="stage-num">01 · OBSERVE</span><b>Live condition</b><span>Labelled historical example, read live.</span></div>
              <div className="stage"><span className="stage-num">02 · IDENTIFY</span><b>Exposure</b><span>Cross-layer weakness ranked by severity.</span></div>
              <div className="stage"><span className="stage-num">03 · SIMULATE</span><b>Consequence</b><span>Defined scenario, assumptions disclosed.</span></div>
              <div className="stage"><span className="stage-num">04 · VERIFY</span><b>Evidence</b><span>Hash recorded and independently checkable.</span></div>
            </div>
            <h2>1 · Observed condition <span className="tag obs">OBSERVED</span></h2>
            <p className="sub">{d.focus.pool} lists USTRY with collateral factor {d.focus.cFactor}, supply cap {d.focus.supplyCap.toLocaleString('en-GB')} units, pool status {d.focus.statusLabel}. Oracle price {price(d.focus.oraclePrice)}; best executable bid {price(d.observed.bestBid?.price)} across {d.observed.bidLevels} bid levels; latest USTRY/USDC trade {fmtDate(d.observed.latestTradeTs)}.</p>
            <table><tbody>
              <tr><td>Oracle price</td><td className="num">{price(b.metrics.oraclePrice)}</td></tr>
              <tr><td>Best executable bid</td><td className="num">{price(d.observed.bestBid?.price)}</td></tr>
              <tr><td>Bid depth within 20% of oracle</td><td className="num">{$(b.metrics.depth.within20pctUsd)}</td></tr>
              <tr><td>Depth concentration (top 3 bids)</td><td className="num">{pct(b.metrics.depth.top3Share, 2)}</td></tr>
              <tr><td>Latest USTRY/USDC trade</td><td className="num">{fmtDate(d.observed.latestTradeTs)}</td></tr>
            </tbody></table>

            <DepthViz depthUsd={b.metrics.depth.within20pctUsd} top3={b.metrics.depth.top3Share} coverage={b.metrics.coverage} bidLevels={d.observed.bidLevels} askLevels={d.observed.askLevels} />
            <h2 className="spaced">2 · Identified exposure <span className="tag high">IDENTIFIED</span></h2>
            {b.findings.length ? b.findings.map((f: any) =>
              <p key={f.id}><span className={`tag ${f.severity === 'critical' ? 'crit' : f.severity === 'high' ? 'high' : 'med'}`}>{f.severity.toUpperCase()}</span> {plain(f.text)}</p>)
              : <p className="sub">No findings under implemented tests.</p>}
            <p className="small">Severity: CRITICAL can break the pool under the simulation; HIGH materially weakens a safeguard; MEDIUM is a concentration or coverage weakness to fix before approval.</p>

            <h2 className="spaced">3 · Simulated consequence <span className="tag sim">SIMULATED · {b.scenario.targetMultiple}× oracle inflation</span></h2>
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

            <h2 className="spaced">4 · Verified vulnerability</h2>
            <p className="note">{d.classification.verifiedVulnerability}</p>

            <HuntPanel hunt={d.hunt} title="Bug hunt: connected parts, damage scenarios, liquidation stress" />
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
            <h2 className="spaced">Recommended safeguards</h2>
            {generic.recommendations.map((r:string)=><p key={r}>• {plain(r)}</p>)}
            <HuntPanel hunt={generic.hunt} title="Bug hunt for this configuration" />
            <HashRow label="Report fingerprint (SHA-256)" value={generic.reportHashSha256} />
            <p className="small">{generic.before.verdictMeaning}</p>
          </div>}
          {replay && <div className="card"><h2>YieldBlox replay — known-failure test case</h2><p className="small">{replay.label}</p>
            <p>Verdict <b className={replay.before.verdict}>{replay.before.verdict}</b> · cost to move + sustain oracle {$(replay.headline.costToMoveOracleUsd)} · gross extraction at inflated price {$(replay.headline.borrowableAtInflatedPriceUsd)}</p></div>}
          <NextStep text="Next: apply safeguards and reverify" onClick={() => setView('verify')} />
        </>}
      </section>}

      {view === 'investigations' && <section><h1>Investigations</h1>
        {liveGate}
        {d && <>
          <div className="card"><h2>Conditions worth examining, ranked by Vigil</h2>
            {d.conditions.map((c: any, i: number) =>
              <p className="rank-row" key={c.poolId + c.asset}><span className="rank-num">#{i + 1}</span> <b>{c.pool}</b> · {c.asset} · c-factor {c.cFactor} · cap {c.supplyCap.toLocaleString('en-GB')} · oracle {price(c.oraclePrice)} · {c.statusLabel}<br />
                <span className="small">{c.note}</span></p>)}
            {(() => {
              const excluded = d.pools.filter((p: any) => p.verifiedLive && !p.reserves?.some((r: any) => r.asset === 'USTRY'));
              return excluded.length ? <p className="small">Not ranked: {excluded.map((p: any) => p.name).join(', ')} — no USTRY reserve, so this oracle-to-liquidity exposure does not arise there. All {d.pools.length} discovered pools are listed on Overview.</p> : null;
            })()}
          </div>
          <div className="card"><h2>Identified exposure — {d.focus.pool}</h2>
            {b.findings.length ? b.findings.map((f: any) =>
              <p key={f.id}><span className={`tag ${f.severity === 'critical' ? 'crit' : f.severity === 'high' ? 'high' : 'med'}`}>{f.severity.toUpperCase()}</span> {plain(f.text)}</p>)
              : <p className="sub">No findings under implemented tests.</p>}
            <p className="small">Severity: CRITICAL can break the pool under the simulation; HIGH materially weakens a safeguard; MEDIUM is a concentration or coverage weakness. The ≥2× coverage threshold means executable bid depth within 20% of the oracle must be at least twice honest borrow capacity.</p>
            <Detail title="How this maps to Stellar standards"><h2>Stellar standards mapping</h2>
            <table><tbody>{d.sdfStandardsMap.map((s: any) => <tr key={s.standard}><td>{s.standard}</td><td>{plain(s.check)}</td></tr>)}</tbody></table></Detail>
          </div>
          <ComparePanel options={[{label:'Live focus assessment',data:d},{label:'Generic configuration check',data:generic},{label:'YieldBlox replay',data:replay}]} />
          <NextStep text="Next: why this configuration fails" onClick={() => setView('results')} />
        </>}
      </section>}

      {view === 'verify' && <section><h1>Verification</h1>
        <p className="sub">Prevention demonstrated: safeguards applied to the live {d?.focus?.pool || 'focus'} configuration, same scenario retested, before and after.</p>
        {liveGate}
        {d && <>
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
            <p className="small">Reading the profit row: before safeguards the attacker nets {$(b.metrics.attackerProfit)} in the simulation. With safeguards the reference-anchored guard caps the modelled price move at 1.1× and the reduced cap cuts extraction to {$(a.metrics.effectiveBorrow)} gross / {$(a.metrics.netExtractionUsd)} potential net (before unverified {d.borrowAsset?.asset || 'borrowed-asset'} exit costs), so simulated profit falls to {$(a.metrics.attackerProfit)}{a.metrics.attackerProfit < 0 ? ' — negative means the modelled attack loses money' : ''}. Safeguards do not help the attacker; every extraction figure falls.</p>
            <h2 className="spaced">Recommended safeguards</h2>
            {d.recommendations.map((r: string) => <p key={r}>• {plain(r)}</p>)}
            <p className="note"><b>Why {a.verdict}, not PASS:</b> {warnWhy} PASS would mean implemented tests passed under stated assumptions, never universally safe.</p>
          </div>
          <NextStep text="Next: verify the evidence" onClick={() => setView('evidence')} />
        </>}
      </section>}


      {view === 'flags' && <section><h1>Get flagged before it breaks</h1>
        <p className="sub">You will not always come and investigate — so Vigil watches for you and flags <b>material changes only</b>. No spam.</p>
        <Detail title="What counts as material"><p className="small">Admin changes, verdict changes, cap or collateral-factor moves, price-source moves of 10% or more, coverage crossing 2×, concentration jumps, and new damaging configurations.</p></Detail>
        <div className="card"><h2>Watch a pool, protocol or contract — walletless</h2>
          <div className="inv-row">
            <label className="sr-only" htmlFor="watch-target">Watch target</label>
            <input id="watch-target" value={watchTarget} onChange={e=>setWatchTarget(e.target.value)} placeholder="Pool name, protocol, or contract address (C…)" />
            <button className="btn" onClick={subscribe}>Watch</button>
            <button className="btn ghost" onClick={()=>runRecheck(false)} disabled={busy==='recheck'}>{busy==='recheck'?'Rechecking live…':'Recheck now'}</button>
            <button className="btn ghost" onClick={()=>runRecheck(true)} disabled={busy==='recheck'}>Example: simulated change</button>
          </div>
          {flagMsg&&<p className="note" aria-live="polite">{flagMsg}</p>}
          <p className="small">{account ? 'Saved to your account.' : 'No account needed. Sign in with email to save this watchlist.'} Vigil rechecks on schedule and flags material changes only.</p>
          {flags?.watchlist?.length>0&&<p className="small">Watching: {flags.watchlist.map((w:any)=>w.target).join(' · ')}</p>}
          {flags?.lastSnapshot&&<p className="small">Last snapshot: {flags.lastSnapshot.target} · {flags.lastSnapshot.verdict} · {flags.lastSnapshot.statusLabel} · coverage {flags.lastSnapshot.coverage}× · {fmtDate(flags.lastSnapshot.at)}</p>}
        </div>
        <div className="card"><h2>Get flagged wherever you want</h2>
          <p className="sub">In-app, webhook, Discord, Slack, Telegram, email, RSS or API. Walletless, severity and pool filters, test flag before you rely on it.</p>
          <div className="inv-row">
            <label className="sr-only" htmlFor="d-channel">Channel</label>
            <select id="d-channel" value={dForm.channel} onChange={e=>setDForm({...dForm,channel:e.target.value})}>
              <option value="in-app">In-app</option><option value="webhook">Webhook</option><option value="discord">Discord</option>
              <option value="slack">Slack</option><option value="telegram">Telegram</option><option value="email">Email</option><option value="rss">RSS</option>
            </select>
            <label className="sr-only" htmlFor="d-target">Delivery target</label>
            <input id="d-target" value={dForm.target} onChange={e=>setDForm({...dForm,target:e.target.value})} placeholder={dForm.channel==='telegram'?'Telegram chat id or @channel':dForm.channel==='email'?'you@example.com':'https webhook URL'} />
            <label className="sr-only" htmlFor="d-pool">Pool filter</label>
            <input id="d-pool" value={dForm.pool} onChange={e=>setDForm({...dForm,pool:e.target.value})} placeholder="Pool or * for all" />
            <label className="sr-only" htmlFor="d-sev">Minimum severity</label>
            <select id="d-sev" value={dForm.minSeverity} onChange={e=>setDForm({...dForm,minSeverity:e.target.value})}>
              <option value="medium">Medium+</option><option value="high">High+</option><option value="critical">Critical only</option>
            </select>
            <button className="btn" onClick={subscribeDelivery}>Subscribe</button>
          </div>
          {dForm.channel==='telegram'&&<div className="inv-row"><label className="sr-only" htmlFor="d-token">Your bot token (optional)</label>
            <input id="d-token" type="password" value={dForm.botToken} onChange={e=>setDForm({...dForm,botToken:e.target.value})} placeholder="Your bot token (optional, encrypted server-side, never shown)" /></div>}
          <div className="actions">
            <button className="btn ghost" onClick={testDelivery} disabled={!dSub}>Send test flag</button>
            <button className="btn ghost" onClick={unsubscribeDelivery} disabled={!dSub}>Unsubscribe</button>
            <a className="btn ghost" href="/api/flags/rss" target="_blank" rel="noreferrer">RSS feed</a>
            <a className="btn ghost" href="/api/flags" target="_blank" rel="noreferrer">API JSON</a>
          </div>
          <Detail title="Channel availability"><p className="small">In-app, webhook, Discord, Slack and RSS work with the target you supply. Telegram and email switch on when Vigil's sender is configured; until then Vigil says so plainly instead of pretending a flag was sent.</p></Detail>
          {flags?.deliveryLog?.length>0&&<p className="small">Delivery log: {flags.deliveryLog.slice(0,5).map((l:any)=>`${l.channel} ${l.ok?'ok':'failed'} ${fmtDate(l.at)}`).join(' · ')}</p>}
        </div>
        {flags?.scoreboard&&<div className="card"><h2>Public scoreboard — graded, never inflated</h2>
          <div className="stat-grid">
            <div className="stat-tile"><b>{flags.scoreboard.flagsRaised}</b><span>Flags raised (real)</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.standingCritical}</b><span>Standing critical</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.graded}</b><span>Graded after outcome</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.falseFlagRate==null?'—':flags.scoreboard.falseFlagRate+'%'}</b><span>False-flag rate</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.medianLeadTimeHours==null?'—':flags.scoreboard.medianLeadTimeHours+'h'}</b><span>Median lead time</span></div>
            <div className="stat-tile"><b>{flags.scoreboard.checksStanding}</b><span>Checks standing</span></div>
          </div><Detail title="How grading works"><p className="small">{flags.scoreboard.grading}</p></Detail></div>}
        {(d?.distinctive || distinctiveFallback)
          ? <DistinctivePanel data={d?.distinctive || distinctiveFallback} anchor="distinctive-flags" />
          : <div className="card distinctive" id="distinctive-flags">
              <p className="eyebrow">Distinctive · configuration flight recorder</p>
              <h2>Distance to danger, blast radius, what changed</h2>
              <p className="sub">Load the live Orbit snapshot to see each standing check’s margin to its danger line, every connected part and the money exposed, the recorded timeline, and the operator sign-off packet.</p>
              <button className="btn" onClick={loadDistinctive} disabled={busy==='distinctive'}>{busy==='distinctive'?'Reading live snapshot…':'Load flight recorder'}</button>
            </div>}
        <div className="card"><h2>Flags feed</h2>
          {flags?.flags?.length ? flags.flags.map((f:any)=><div className="check" key={f.id}>
            <p><span className={`tag ${f.severity==='critical'?'crit':f.severity==='high'?'high':'med'}`}>{f.severity.toUpperCase()}</span> <b>{f.title}</b> <span className="small">{f.target} · {fmtDate(f.at)}{f.simulated?' · simulated example, not a live event':''}</span></p>
            <p className="small"><b>Money:</b> {f.packet?.moneyConsequence}<br/><b>Action:</b> {f.packet?.recommendedChange}</p>
            <Detail title="Evidence and detail"><p className="small"><b>What changed:</b> {f.whatChanged}<br/><b>Evidence:</b> {f.evidence}<br/><b>Cleared by:</b> {f.invalidation}<br/><b>Compared with similar pools:</b> {f.baseline?.note}<br/><b>Recorded fingerprint:</b> <code className="hash">{f.hash?.slice(0,16)}…</code></p></Detail>
            <div className="actions"><button className="btn ghost small-btn" onClick={()=>navigator.clipboard?.writeText(f.shareCard||'')}>Copy flag card text</button><button className="btn ghost small-btn" onClick={()=>downloadFlagCard(f)}>Download flag card image</button></div></div>)
          : <p className="sub">No flags yet. Run a recheck to establish the baseline; standing critical checks flag immediately, later material changes flag against the baseline.</p>}
        </div>
        <NextStep text="Next: investigate a flagged pool" onClick={() => setView('overview')} />
      </section>}

      {view === 'reports' && <section><h1>Reports</h1>
        {liveGate}
        <div className="card">
<p className="sub">Every check produces a report with a fingerprint, so anyone can tell if it was altered.</p>
          {d && <>
            <table><tbody>
              <tr><td>Live report</td><td>{d.focus.pool} · <b className={b.verdict}>{b.verdict}</b> · {fmtDate(d.fetchedAt)}</td></tr>
              <tr><td>Method</td><td>version {b.methodVersion}</td></tr>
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
        <NextStep text="Next: verify the evidence" onClick={() => setView('evidence')} />
      </section>}

      {view === 'evidence' && <section><h1>Evidence</h1>
        <div className="card"><h2>Evidence registry (Stellar Testnet)</h2>
          <p className="sub">A report fingerprint can be recorded on Stellar Testnet so anyone can verify it was not altered. It records evidence only — it does not secure a pool and it is not enforcement.</p>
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
