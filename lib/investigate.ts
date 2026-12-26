// Layer 3 — Investigation engine entry. Routes a question, search, or pasted
// contract to discovery + the right adapter. Follow-up answers are
// deterministic, drawn only from assessment data already computed.
import { searchTargets, inspectContract, discoverAsset, isContractId } from './discovery';
import { ADAPTERS } from './adapters';
import { discoverAmmPools, investigateAmmPool } from './amm';
import { protocolPresence, soroswapPair, aquariusPool, TESTNET } from './protocols';
import { enrichHunt } from './bughunt';
import { readContractAdmin, readOracleConfig, maxDevForAsset, TESTNET_RPC } from './contract';
import { Networks } from '@stellar/stellar-sdk';
import { PoolV2 } from '@blend-capital/blend-sdk';

async function inspectTestnetBlendPool(id: string) {
  try {
    const p: any = await PoolV2.load({ passphrase: Networks.TESTNET, rpc: TESTNET_RPC } as any, id);
    const oracle = p.metadata.oracle ? await p.loadOracle().catch(() => null) : null;
    const oracleConfig = p.metadata.oracle
      ? await readOracleConfig(p.metadata.oracle, { rpcUrl: TESTNET_RPC,
          bridgeAssetIds: [...p.reserves.keys()] }).catch(() => null)
      : null;
    const reserves = [...p.reserves.entries()].map(([assetId, r]: any) => {
      const px = oracle?.prices?.get ? oracle.prices.get(assetId) : oracle?.prices?.[assetId];
      const maxDev = maxDevForAsset(oracleConfig, assetId);
      return {
      assetId,
      decimals: r.config.decimals,
      supplyCap: Number(BigInt(r.config.supply_cap)) / 10 ** r.config.decimals,
      collateralFactor: Number(r.config.c_factor) / 1e7,
      liquidationFactor: Number(r.config.l_factor) / 1e7,
      oraclePrice: px == null ? null : Number(px.price ?? px) / 10 ** (oracle?.decimals ?? 7),
      oracleMaxDeviationPct: maxDev?.maxDevPct ?? null,
      oracleGuardDisabled: maxDev?.guardDisabled ?? null,
      supplied: Number(BigInt(r.data.bSupply) * BigInt(r.data.bRate) / 1000000000000n) / 10 ** r.config.decimals,
      borrowed: Number(BigInt(r.data.dSupply) * BigInt(r.data.dRate) / 1000000000000n) / 10 ** r.config.decimals,
      };
    });
    return {
      id, network: 'Stellar Testnet', protocol: 'Blend',
      name: p.metadata.name, status: p.metadata.status, oracle: p.metadata.oracle, oracleConfig,
      admin: p.metadata.admin, backstop: p.metadata.backstop, wasmHash: p.metadata.wasmHash,
      reserves, supportLevel: 'supported',
      assessmentStatus: 'configuration-read-only',
      limitation: 'Pool configuration is read live on Testnet. Cross-layer oracle-to-executable-liquidity economics and safeguard retesting are not available for this Testnet pool; no Mainnet data is substituted.',
      evidence: { source: 'Blend SDK PoolV2.load + loadOracle and oracle instance storage via Soroban Testnet RPC simulation', fetchedAt: new Date().toISOString() },
    };
  } catch { return null; }
}

export async function investigate(query: string) {
  const q = (query || '').trim();
  if (!q) throw new Error('Describe what you want to investigate, search a protocol or pool, or paste a contract address.');
  if (isContractId(q)) {
    const contract = await inspectContract(q);
    const base: any = { kind: 'contract', query: q, contract, adapters: ADAPTERS };
    if (contract.exists) {
      const blendPool = await inspectTestnetBlendPool(q);
      if (blendPool) {
        base.pool = blendPool;
        base.contract = { ...contract, classification: 'Blend lending pool (Testnet)', adapter: 'blend',
          capability: 'Blend pool configuration read live on Testnet. Full cross-layer economic assessment is not yet supported on Testnet.' };
        base.next = blendPool.limitation;
        return base;
      }
    }
    if (contract.adapter === 'blend-testnet-reference' && contract.exists) {
      base.contract = { ...contract, classification: 'Blend Testnet reference address (pool adapter read unavailable)',
        capability: 'Contract instance exists on Testnet, but the Blend SDK pool read did not complete. No financial assessment is fabricated.' };
      base.next = 'Retry the Testnet read later or use another discovered Blend Testnet pool address.';
      return base;
    }
    if ((contract.adapter === 'blend' || contract.adapter === 'blend-testnet-reference') && !contract.exists) {
      base.contract = { ...contract, classification: 'Known Blend registry address; not deployed/readable on Testnet',
        capability: 'This address is a known registry reference but is not readable on Testnet. Vigil does not substitute a Mainnet assessment for a Testnet investigation.' };
      base.next = 'Search for a deployed Testnet pool or paste a Testnet contract address. Mainnet historical specimens are separate from this Testnet investigation.';
      return base;
    }
    {
      // Try verified Soroban AMM adapters before unknown classification.
      try { base.pool = await soroswapPair(q); base.contract = {...contract, classification:'Soroswap pair (testnet)', adapter:'soroswap', capability:'Soroswap adapter: pair tokens, reserves and LP supply read live via keyless RPC simulation.'}; }
      catch { try { base.pool = await aquariusPool(q); base.contract = {...contract, classification:'Aquarius pool (testnet)', adapter:'aquarius', capability:'Aquarius adapter: pool tokens, reserves and total shares read live via keyless RPC simulation.'}; }
        catch {} }
    }
    if (!base.pool && contract.adapter !== 'blend') {
      base.contractAdmin = await readContractAdmin(q, { rpcUrl: TESTNET_RPC, passphrase: Networks.TESTNET }).catch(() => null);
      base.hunt = enrichHunt({ contract, contractAdmin: base.contractAdmin }).hunt;
    }
    if (!base.pool && contract.adapter !== 'blend') base.next = 'Use the generic configuration check (New Assessment) with this contract\u2019s parameters, labelled user-supplied, or ask a follow-up about what Vigil can and cannot read.';
    return base;
  }
  if (/^[a-f0-9]{64}$/i.test(q)) return { query:q, ...(await investigateAmmPool(q)), adapters:ADAPTERS };
  const found = searchTargets(q);
  let ammPools:any[]=[];
  if(/amm|liquidity pool|soroswap|aquarius|phoenix/i.test(q)){ try{ ammPools=await discoverAmmPools(); }catch{} }
  const assetMatch = q.match(/\b([A-Za-z0-9]{2,12})\b/);
  let assets: any[] = [];
  if (/asset|issuer|token/i.test(q) && assetMatch) {
    try { assets = await discoverAsset(assetMatch[1]); } catch {}
  }
  const wantsBlend = /blend|orbit|yieldblox|fixed|lending pool/i.test(q);
  let presence:any=null;
  if (/blend|soroswap|aquarius|phoenix|protocol|discover|find/i.test(q)) {
    try { presence = await protocolPresence(); } catch(e:any){ presence={error:e.message}; }
  }
  return { kind: 'search', query: q, ...found, assets, ammPools, presence, adapters: ADAPTERS,
    assessment: null,
    next: wantsBlend
      ? 'Blend Testnet discovery is shown above. Select a deployed Testnet pool to read its configuration; the Mainnet Orbit/YieldBlox specimen is not substituted into this Testnet investigation.'
      : 'Pick a target, paste a contract address, or run the generic configuration check for any protocol, pool or asset issuer.' };
}

export function followUp(question: string, ctx: any) {
  const q = (question || '').toLowerCase();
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
