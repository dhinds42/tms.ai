import { useId, useRef, useState, type ReactElement } from 'react';
export interface AIRecommendationCardProps {
  loadId: string;
  suggestedTruckId: string;
  marginPercent: number;
  hosCompliant: boolean;
  onApprove: () => void | Promise<void>;
  onReject: (reason: string) => void | Promise<void>;
}
export function recommendationIssue(props: Pick<AIRecommendationCardProps, 'loadId' | 'suggestedTruckId' | 'marginPercent' | 'hosCompliant'>): string | null {
  if (typeof props.loadId !== 'string' || !props.loadId.trim() || typeof props.suggestedTruckId !== 'string' || !props.suggestedTruckId.trim()) return 'Load and truck IDs must be verified.';
  if (typeof props.marginPercent !== 'number' || !Number.isFinite(props.marginPercent) || props.marginPercent < -100 || props.marginPercent > 100) return 'Margin data is unavailable or outside the supported range.';
  if (props.hosCompliant !== true) return 'HOS compliance must be verified before dispatch.';
  return null;
}
export function rejectionReason(value: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000) throw new TypeError('Enter a rejection reason of 1–1,000 characters.');
  return value.trim();
}
/** The same decision gate is used by the UI and tested without a live dispatch service. */
export function createRecommendationDecision(props: AIRecommendationCardProps): {
  approve(): Promise<void>; reject(reason: string): Promise<void>;
} {
  let busy = false;
  let complete = false;
  async function decide(action: () => void | Promise<void>): Promise<void> {
    if (busy || complete) throw new Error('This recommendation is already processing or completed.');
    busy = true;
    try { await action(); complete = true; }
    finally { busy = false; }
  }
  return {
    async approve(): Promise<void> {
      const issue = recommendationIssue(props);
      if (issue) throw new Error(issue);
      await decide(props.onApprove);
    },
    async reject(reason: string): Promise<void> {
      const clean = rejectionReason(reason);
      await decide(() => props.onReject(clean));
    },
  };
}
function RecommendationCard(props: AIRecommendationCardProps): ReactElement {
  const reasonId = useId();
  const errorId = useId();
  const headingId = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<'approved' | 'rejected' | null>(null);
  const busyRef = useRef(false);
  const outcomeRef = useRef(false);
  const issue = recommendationIssue(props);
  const dispatch = async (action: 'approve' | 'reject'): Promise<void> => {
    if (busyRef.current || outcomeRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const decision = createRecommendationDecision(props);
      if (action === 'approve') await decision.approve(); else await decision.reject(reason);
      outcomeRef.current = true; setOutcome(action === 'approve' ? 'approved' : 'rejected');
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Decision could not be saved. Verify its status before retrying.');
    } finally { busyRef.current = false; setBusy(false); }
  };
  const button = 'inline-flex min-h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <section aria-labelledby={headingId} aria-busy={busy} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 id={headingId} className="text-lg font-semibold leading-snug text-slate-950">🤖 AI Dispatch Suggestion</h3>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-slate-500">Load</dt><dd className="break-all font-medium">{props.loadId || 'Unavailable'}</dd></div>
        <div><dt className="text-slate-500">Truck ID</dt><dd className="break-all font-medium">{props.suggestedTruckId || 'Unavailable'}</dd></div>
        <div><dt className="text-slate-500">Margin</dt><dd className="font-medium">{Number.isFinite(props.marginPercent) ? `${props.marginPercent.toFixed(2)}%` : 'Unavailable'}</dd></div>
      </dl>
      <p className="mt-4"><span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${props.hosCompliant === true ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`}>HOS: {props.hosCompliant === true ? 'Compliant' : 'Not verified / noncompliant'}</span></p>
      {issue && <p className="mt-3 text-sm text-red-700">{issue}</p>}
      {outcome ? <p role="status" className="mt-4 text-sm font-medium">{outcome === 'approved' ? 'Approval submitted.' : 'Rejection submitted.'}</p> : <>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`} disabled={busy || rejecting || issue !== null} onClick={() => { void dispatch('approve'); }}>✅ Approve &amp; Dispatch</button>
          <button type="button" className={`${button} border border-red-300 text-red-800 hover:bg-red-50`} disabled={busy} aria-expanded={rejecting} aria-controls={reasonId} onClick={() => { setRejecting(true); setError(null); }}>❌ Reject</button>
        </div>
        {rejecting && <div className="mt-4 space-y-2">
          <label htmlFor={reasonId} className="block text-sm font-medium">Why was this rejected? (e.g., Truck needs maintenance)</label>
          <textarea id={reasonId} value={reason} maxLength={1000} disabled={busy} rows={3} aria-describedby={error ? errorId : undefined} className="w-full rounded-md border border-slate-300 p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" onChange={event => setReason(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${button} bg-red-700 text-white`} disabled={busy || !reason.trim()} onClick={() => { void dispatch('reject'); }}>Submit Rejection</button>
            <button type="button" className={`${button} border border-slate-300`} disabled={busy} onClick={() => { setRejecting(false); setError(null); }}>Cancel</button>
          </div>
        </div>}
      </>}
      {busy && <p role="status" className="mt-3 text-sm">Saving your decision…</p>}
      {error && <p id={errorId} role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <p className="mt-4 text-xs text-slate-500">A dispatcher must review this suggestion. The dispatch service must recheck tenant access, HOS, equipment and assignment conflicts. Rejection feedback stays in the callback; it is not automatically sent for model training.</p>
    </section>
  );
}
/** Reset decision state whenever the actual recommendation changes. */
export default function AIRecommendationCard(props: AIRecommendationCardProps): ReactElement {
  return <RecommendationCard key={JSON.stringify([props.loadId, props.suggestedTruckId, props.marginPercent, props.hosCompliant])} {...props} />;
}
