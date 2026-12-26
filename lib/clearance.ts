// Pre-change clearance from a shared-contract investigation (any kind).
// Cleared only when no triggered critical/high finding and no unknown that
// blocks the decision; unknown is never cleared as safe. Sign-off remains
// the operator's: act, accept, or escalate. Advisory only.
export function buildClearance(investigation: any, opts: { flags?: any[] } = {}) {
  const findings = investigation.findings || [];
  const blocking = findings.filter((f: any) => f.status === 'triggered'
    && (f.severity === 'critical' || f.severity === 'high'));
  const unknowns = findings.filter((f: any) => f.status === 'unknown');
  const cleared = blocking.length === 0 && unknowns.length === 0;
  const decision = cleared ? 'CLEARED on current evidence'
    : blocking.length ? 'NOT CLEARED — blocking findings stand'
    : 'NOT CLEARED — unknowns block clearance (unknown is never safe)';
  const packetText = [
    `# Vigil clearance packet — ${investigation.target.label}`,
    `Network: ${investigation.network.label}${investigation.network.historical ? ' (historical specimen)' : ''}`,
    `Adapter: ${investigation.adapter.id} ${investigation.adapter.version} · Support: ${investigation.support.level}`,
    `Decision: ${decision}`,
    `Snapshot: ${investigation.evidence.fetchedAt} · Sources: ${investigation.evidence.sources.join('; ')}`,
    '', '## Findings',
    ...findings.map((f: any) => `- [${f.severity}/${f.status}] ${f.title}: ${f.evidence}`),
    '', '## Safeguard reruns (same scenario, preserved assumptions)',
    ...(investigation.safeguardTests.length
      ? investigation.safeguardTests.map((t: any) =>
        `- ${t.name}: ${t.verdictBefore} → ${t.verdictAfter}. ${t.rerun}`)
      : ['- None run; safeguard-tested level not claimed.']),
    '', '## Operator sign-off (tick one)',
    '- [ ] Act — apply the recommended change and re-investigate before proceeding',
    '- [ ] Accept — proceed with the stated exposure, recorded',
    '- [ ] Escalate — governance/security review before proceeding',
    '', 'Advisory only. Vigil does not operate this target, block transactions, or promise safety.',
    investigation.verification.integrityClaim,
  ].join('\n');
  return { clearance: { decision, cleared, blocking: blocking.map((f: any) => f.id),
      unknowns: unknowns.map((f: any) => f.id),
      target: investigation.target, network: investigation.network,
      supportLevel: investigation.support.level,
      fetchedAt: investigation.evidence.fetchedAt,
      boundary: 'Advisory only; clearance describes implemented checks on current evidence, never universal safety.' },
    signOffPacket: { title: `Sign-off — ${investigation.target.label}`,
      decisions: [{ id: 'act', label: 'Act — apply the recommended change, then re-investigate' },
        { id: 'accept', label: 'Accept — proceed with the stated exposure, recorded' },
        { id: 'escalate', label: 'Escalate — governance/security review first' }],
      actItems: investigation.recommendations.map((r: string, i: number) => ({ id: `act-${i}`, text: r })),
      acceptItems: findings.filter((f: any) => f.status !== 'clear')
        .map((f: any) => ({ id: `accept-${f.id}`,
          text: `I accept: ${f.title} (${f.status}). Invalidated by: ${f.invalidation}` })),
      wording: 'Tick a decision and the checklist, then copy or download the packet for governance.',
      text: packetText },
    investigation, flags: opts.flags || [] };
}
