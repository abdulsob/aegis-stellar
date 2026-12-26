// Layer 3 — Investigation entry. Routes a question, search, or pasted
// address to discovery + the right adapter, always on Stellar Testnet.
// Mainnet data is never substituted: historical specimens are labelled and
// fail closed in a Testnet investigation. Every result carries the shared
// investigation contract (lib/investigation.ts).
import { searchTargets, inspectContract, discoverAsset, isContractId, isAccountId } from './discovery';
import { ADAPTERS, ADAPTER_VERSIONS } from './adapters';
import { discoverAmmPools, investigateAmmPool } from './amm';
import { protocolPresence, soroswapPair, aquariusPool } from './protocols';
import { enrichHunt } from './bughunt';
import { readContractAdmin, TESTNET_RPC } from './contract';
import { Networks } from '@stellar/stellar-sdk';
import { investigateBlendTestnetPool, BLEND_TESTNET_REFERENCE } from './blend-testnet';
import { investigateIssuer } from './issuer';
import { buildInvestigation, TESTNET, MAINNET_HISTORICAL } from './investigation';

function unknownInvestigation(query: string, contract: any, contractAdmin: any) {
  return buildInvestigation({
    target: { query, id: contract.address, label: contract.classification, kind: 'unknown' },
    network: contract.historicalSpecimen ? MAINNET_HISTORICAL : TESTNET,
    discovery: { method: 'Direct contract address; Soroban Testnet RPC instance read',
      coverage: contract.exists ? 'Instance readable on Testnet' : 'Not deployed/readable on Testnet',
      complete: contract.exists },
    identification: { classification: contract.classification, basis: contract.capability },
    adapter: { id: 'unknown', version: ADAPTER_VERSIONS.unknown,
      reads: ['Contract existence', 'Wasm hash', 'Admin/TTL where readable'],
      limits: ['Financial semantics are not guessed; no safety verdict'] },
    observations: { contract, contractAdmin },
    findings: [{ id: 'unknown-semantics', severity: 'medium', status: 'unknown',
      title: 'Contract semantics unknown',
      evidence: contract.capability,
      invalidation: 'A verified adapter reading this contract\u2019s semantics clears this.',
      recommendation: 'Assess via the generic configuration check with user-supplied parameters, labelled as such.' }],
    economicModel: null,
    recommendations: ['Do not treat unknown as safe. Identify the protocol/adapter before relying on this contract.'],
    safeguardTests: [],
    sources: ['Soroban Testnet RPC getContractData (instance), keyless'],
    reproduction: { endpoint: 'POST /api/investigate', request: { query },
      steps: ['POST the contract address to /api/investigate.',
        'Compare existence/wasm hash with Soroban Testnet RPC.'] },
    supportReached: contract.exists ? 'classified' : 'identified' });
}

export async function investigate(query: string) {
  const q = (query || '').trim();
  if (!q) throw new Error('Describe what you want to investigate, search a protocol or pool, or paste a contract address.');
  // Issuer: G account, or CODE:G... asset identifier.
  const assetIssuer = q.match(/^([A-Za-z0-9]{1,12})[:\/](G[A-Z2-7]{55})$/);
  if (isAccountId(q) || assetIssuer) {
    const issuer = await investigateIssuer(assetIssuer ? assetIssuer[2] : q,
      assetIssuer ? assetIssuer[1].toUpperCase() : undefined);
    return { kind: 'issuer', query: q, ...issuer, adapters: ADAPTERS };
  }
  if (isContractId(q)) {
    const contract = await inspectContract(q);
    const base: any = { kind: 'contract', query: q, contract, adapters: ADAPTERS,
      network: 'Stellar Testnet' };
    if (contract.historicalSpecimen && !contract.exists) {
      base.investigation = unknownInvestigation(q, contract, null);
      base.next = 'Known Blend Mainnet historical specimen; not deployed/readable on Testnet. Search for a deployed Testnet pool or paste a Testnet contract address. No Mainnet assessment is substituted.';
      return base;
    }
    if (contract.exists) {
      // Blend Testnet first (pool layout), then Soroban AMM adapters.
      try { const blend = await investigateBlendTestnetPool(q);
        return { ...base, ...blend, contract: { ...contract,
          classification: 'Blend lending pool (Stellar Testnet)', adapter: 'blend',
          capability: 'Blend Testnet adapter: configuration, oracle, economic model, safeguard rerun, evidence.' } };
      } catch { /* not a Blend pool; try AMM adapters */ }
      try { base.pool = await soroswapPair(q); base.investigation = base.pool.investigation;
        base.contract = { ...contract, classification: 'Soroswap pair (Stellar Testnet)', adapter: 'soroswap',
          capability: 'Soroswap adapter: reserves, LP concentration, price-impact model, safeguard rerun.' };
        return base;
      } catch { try { base.pool = await aquariusPool(q); base.investigation = base.pool.investigation;
        base.contract = { ...contract, classification: 'Aquarius pool (Stellar Testnet)', adapter: 'aquarius',
          capability: 'Aquarius adapter: reserves, LP concentration, price-impact model, safeguard rerun.' };
        return base;
      } catch {} }
    }
    base.contractAdmin = contract.exists
      ? await readContractAdmin(q, { rpcUrl: TESTNET_RPC, passphrase: Networks.TESTNET }).catch(() => null) : null;
    base.investigation = unknownInvestigation(q, contract, base.contractAdmin);
    base.hunt = enrichHunt({ contract, contractAdmin: base.contractAdmin }).hunt;
    base.next = contract.exists
      ? 'Unknown contract: classified only, no safety verdict. Use the generic configuration check with user-supplied parameters, labelled as such.'
      : 'Not deployed/readable on Stellar Testnet. No Mainnet data is substituted.';
    return base;
  }
  if (/^[a-f0-9]{64}$/i.test(q)) return { query: q, ...(await investigateAmmPool(q)), adapters: ADAPTERS };
  const found = searchTargets(q);
  let ammPools: any[] = [];
  if (/amm|liquidity pool|soroswap|aquarius|phoenix/i.test(q)) { try { ammPools = await discoverAmmPools(); } catch {} }
  const assetMatch = q.match(/\b([A-Za-z0-9]{2,12})\b/);
  let assets: any[] = [];
  if (/asset|issuer|token/i.test(q) && assetMatch) {
    try { assets = await discoverAsset(assetMatch[1]); } catch {}
  }
  const wantsBlend = /blend|orbit|yieldblox|fixed|lending pool/i.test(q);
  let presence: any = null;
  if (/blend|soroswap|aquarius|phoenix|protocol|discover|find/i.test(q)) {
    try { presence = await protocolPresence(); } catch (e: any) { presence = { error: e.message }; }
  }
  // Blend search investigates the Testnet reference pool live; the Mainnet
  // Orbit/YieldBlox specimen is never injected into a Testnet investigation.
  let investigation: any = null; let blendError: string | null = null;
  if (wantsBlend) {
    try { investigation = (await investigateBlendTestnetPool(BLEND_TESTNET_REFERENCE, q)).investigation; }
    catch (e: any) { blendError = `Blend Testnet reference pool read failed: ${e.message}. No Mainnet data is substituted.`; }
  }
  // AMM landscape selection investigates a discovered pool directly —
  // discovery alone is not investigation.
  if (!investigation && /soroswap/i.test(q)) {
    const pair = presence?.soroswap?.sampledPairs?.find((x:any)=>x?.investigation);
    if (pair) investigation = pair.investigation;
  }
  if (!investigation && /aquarius/i.test(q)) {
    const poolId = presence?.aquarius?.samplePair?.pools?.[0];
    if (poolId) { try { investigation = (await aquariusPool(poolId)).investigation; }
      catch (e:any) { blendError = `Aquarius pool read failed: ${e.message}. No substitute data used.`; } }
  }
  if (!investigation && /classic amm|stellar amm/i.test(q) && ammPools[0]?.id) {
    try { investigation = (await investigateAmmPool(ammPools[0].id)).investigation; }
    catch (e:any) { blendError = `Classic AMM pool read failed: ${e.message}. No substitute data used.`; }
  }
  return { kind: 'search', query: q, ...found, assets, ammPools, presence, adapters: ADAPTERS,
    network: 'Stellar Testnet', investigation, blendError,
    historicalSpecimen: wantsBlend
      ? 'Orbit/YieldBlox are Mainnet historical regression specimens, labelled as such; they are not Testnet data and are not substituted here.' : null,
    next: wantsBlend
      ? 'Blend Testnet reference pool investigated above. Paste any deployed Testnet pool address to investigate it directly.'
      : 'Pick a target, paste a contract/issuer address, or run the generic configuration check for any protocol, pool or asset issuer.' };
}

export function followUp(question: string, ctx: any) {
  const q = (question || '').toLowerCase();
  const inv = ctx?.investigation || ctx?.assessment?.investigation;
  if (inv) {
    if (/support|level|cover|unknown|limit/.test(q))
      return `Support reached: ${inv.support.level}. Achieved: ${inv.support.achieved.join(', ')}. Not achieved: ${inv.support.notAchieved.join(', ') || 'none'}. Network: ${inv.network.label}. Adapter: ${inv.adapter.id} ${inv.adapter.version}. Limits: ${inv.adapter.limits.join('; ')}.`;
    if (/safeguard|fix|rerun|before|after/.test(q))
      return inv.safeguardTests.length ? inv.safeguardTests.map((t: any) =>
        `${t.name}: ${t.change}. Before: ${JSON.stringify(t.before)} (${t.verdictBefore}). After: ${JSON.stringify(t.after)} (${t.verdictAfter}). ${t.rerun}`).join('\n')
        : 'No safeguard test was run for this target; that support level is not claimed.';
    if (/finding|risk|flag|why/.test(q))
      return inv.findings.map((f: any) => `[${f.severity}/${f.status}] ${f.title}: ${f.evidence} Invalidated by: ${f.invalidation}`).join('\n');
    if (/evidence|hash|verify|reproduc|source/.test(q))
      return `Network ${inv.network.label}; adapter ${inv.adapter.id} ${inv.adapter.version}; fetched ${inv.evidence.fetchedAt}; sources: ${inv.evidence.sources.join('; ')}. ${inv.verification.integrityClaim} Reproduce: ${inv.verification.reproduction.steps.join(' ')}`;
    if (/economic|model|impact|extract|exposure|money/.test(q))
      return inv.economicModel ? `${inv.economicModel.scenario || inv.economicModel.reason || ''} Metrics: ${JSON.stringify(inv.economicModel.metrics)}. Assumptions: ${inv.economicModel.assumptions.join(' ')}`
        : 'No economic model was evaluated for this target; that support level is not claimed.';
  }
  const a = ctx?.assessment || ctx;
  const b = a?.before, h = a?.headline;
  const money = (n: any) => n == null ? 'not available' : '$' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 4 });
  if (/frozen|exploit|live|today|now/.test(q))
    return a?.currentExploitability || 'Current exploitability was not assessed for this target. A frozen pool is not an active exploit; conditional exposure is assessed if borrowing resumes.';
  if (/cost|manipulat|oracle/.test(q))
    return `Sustaining a manipulated oracle price is modelled at ${money(h?.costToMoveOracleUsd)} under the labelled assumptions. ${a?.oracleMechanism || 'Oracle mechanism: see assessment source label.'}`;
  if (/extract|profit|borrow|net/.test(q))
    return `Gross extractable ${money(h?.borrowableAtInflatedPriceUsd)}; potential net extraction ${money(h?.netExtractionUsd)} after surrendered collateral, before unverified exit costs. Simulated, conditional.`;
  if (/safeguard|fix|warn|pass|fail|verdict/.test(q))
    return `Verdict before safeguards: ${b?.verdict || 'not assessed'}; after safeguards: ${a?.after?.verdict || 'not assessed'}. Recommendations: ${(a?.recommendations || []).join(' ') || 'none recorded.'} PASS means tests passed under stated assumptions, never universal safety.`;
  if (/liquid|depth|book|ask|bid/.test(q))
    return `Observed liquidity: ${a?.observed?.bidLevels ?? '—'} bid levels, ${a?.observed?.askLevels ?? '—'} ask levels, best bid ${a?.observed?.bestBid?.price ?? 'none'}. Ask-clearing cost ${money(h?.askClearingCostUsd)}. Concentrated depth can be withdrawn.`;
  if (/evidence|hash|proof|verify/.test(q))
    return `Evidence hash for this investigation: ${a?.hash || a?.reportHash || 'see Reports view'}. Verify genuine and tampered reports in Verification; recorded Soroban evidence is in On-chain Evidence.`;
  if (/adapter|unknown|read|limit|cover/.test(q))
    return ADAPTERS.map(x => `${x.name}: reads ${x.reads.join('; ')}. Limits: ${x.limits.join('; ')}.`).join('\n');
  const hunt = a?.hunt || ctx?.hunt;
  if (hunt) {
    const checks = hunt.checks || [];
    const hit = checks.find((c:any)=> q.includes(c.id.replace(/-/g,' ')) || c.title.toLowerCase().split(' ').filter((w:string)=>w.length>4).some((w:string)=>q.includes(w)));
    if (/check|bug|overlook|little|doom|hunt/.test(q) || hit) {
      const list = hit ? [hit] : checks.filter((c:any)=>c.status==='triggered');
      return (hit ? '' : `${hunt.triggered} triggered, ${hunt.unknown} unknown of ${checks.length} bug-hunt checks. `) +
        list.map((c:any)=>`[${c.severity}/${c.status}/${c.basis}] ${c.title}: ${c.evidence} Invalidated by: ${c.invalidation} Remediation: ${c.remediation}`).join('\n');
    }
    if (/connect|part|depend|map|oracle contract|issuer|factory|router|backstop/.test(q))
      return hunt.connectedParts.nodes.map((n:any)=>`${n.kind}: ${n.label} — ${n.evidence}`).join('\n') +
        '\nUnknowns: ' + hunt.connectedParts.unknowns.join(' ');
    if (/scenario|damage|what if|cap doubl|withdraw|resume|unfreeze/.test(q))
      return (hunt.damageScenarios.scenarios||[]).map((x:any)=>`${x.name} (${x.change}): ${x.verdict}, attacker profit ${money(x.attackerProfitUsd)}, potential net ${money(x.netExtractionUsd)} before unverified exit costs, coverage ${x.coverage ?? '—'}x`).join('\n') || hunt.damageScenarios.limits;
    if (/liquidat|shock|drop|health/.test(q))
      return (hunt.liquidation.shocks||[]).map((x:any)=>`-${x.priceDropPct}%: collateral ${money(x.collateralValueUsd)}, health proxy ${x.healthProxy}, executable ${money(x.executableProceedsUsd)}, shortfall ${money(x.shortfallVsDebtUsd)}`).join('\n') + ' ' + hunt.liquidation.limits;
    if (/flag|watch|alert|change/.test(q))
      return 'Proactive flagging watches discovered/registered pools and flags material changes only (admin transition, verdict, cap/c-factor, oracle >=10%, coverage crossing 2x, concentration, new triggered checks) in the flags feed. Walletless in-app watchlist; no email/Telegram integration is claimed.';
  }
  return 'I answer follow-ups from the assessment data already computed: try asking about frozen/exploitability, oracle cost, extraction, safeguards/verdict, liquidity, evidence, or adapter limits. Nothing is fabricated beyond the assessment.';
}

// Optional Groq free reasoning, ONLY if a server-side GROQ_API_KEY already
// exists in the environment (no integration/key is created here). Grounded in
// the computed investigation JSON, labelled, deterministic answer is fallback.
export async function followUpSmart(question: string, ctx: any) {
  const deterministic = followUp(question, ctx);
  if (!process.env.GROQ_API_KEY) return { answer: deterministic, source: 'deterministic evidence answer (no Groq key configured; none created)' };
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST',
      headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', temperature: 0,
        messages: [{ role: 'system', content: 'Answer only from the supplied Vigil investigation JSON. Never invent data. Preserve: potential net extraction is after surrendered collateral, before unverified exit costs; frozen is not an active exploit; PASS is not universal safety; unknown is never safe.' },
          { role: 'user', content: `Question: ${question}\nInvestigation JSON (truncated): ${JSON.stringify(ctx).slice(0, 12000)}` }] }),
      signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`Groq ${r.status}`);
    const j = await r.json();
    const text = j.choices?.[0]?.message?.content;
    if (!text) throw new Error('empty Groq answer');
    return { answer: text, source: 'Groq reasoning over computed evidence (labelled); deterministic evidence answer: ' + deterministic };
  } catch (e: any) { return { answer: deterministic, source: `deterministic evidence answer (Groq unavailable: ${e.message})` }; }
}
