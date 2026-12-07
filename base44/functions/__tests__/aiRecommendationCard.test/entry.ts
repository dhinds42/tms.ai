import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AIRecommendationCard, { createRecommendationDecision, recommendationIssue, rejectionReason, type AIRecommendationCardProps } from '../../../../src/components/dispatch/AIRecommendationCard';
const props = (): AIRecommendationCardProps => ({ loadId: 'load-a', suggestedTruckId: 'truck-a', marginPercent: 23.5, hosCompliant: true, onApprove: jest.fn(), onReject: jest.fn() });
describe('Module 3B — dispatcher decision gate', () => {
  test('renders the card, HOS text and both explicit actions without executing them', () => {
    const p = props(); const html = renderToStaticMarkup(createElement(AIRecommendationCard, p));
    expect(html).toContain('AI Dispatch Suggestion'); expect(html).toContain('truck-a'); expect(html).toContain('23.50%'); expect(html).toContain('Compliant'); expect(html).toContain('Approve &amp; Dispatch'); expect(html).toContain('Reject');
    expect(p.onApprove).not.toHaveBeenCalled(); expect(p.onReject).not.toHaveBeenCalled();
  });
  test.each([false, null, undefined])('HOS %p cannot approve, even through the decision handler', async value => {
    const p = { ...props(), hosCompliant: value as boolean }; const gate = createRecommendationDecision(p);
    await expect(gate.approve()).rejects.toThrow('HOS'); expect(p.onApprove).not.toHaveBeenCalled();
    expect(renderToStaticMarkup(createElement(AIRecommendationCard, p))).toContain('Not verified / noncompliant');
  });
  test.each([NaN, Infinity, null, undefined, 101, -101])('invalid margin %p cannot approve', async value => {
    const p = { ...props(), marginPercent: value as number };
    expect(recommendationIssue(p)).not.toBeNull(); await expect(createRecommendationDecision(p).approve()).rejects.toThrow(); expect(p.onApprove).not.toHaveBeenCalled();
  });
  test('explicit approval calls the callback only once', async () => {
    const p = props(); const decision = createRecommendationDecision(p); await decision.approve();
    await expect(decision.approve()).rejects.toThrow('completed'); expect(p.onApprove).toHaveBeenCalledTimes(1);
  });
  test('rejection passes a trimmed reason and prevents later dispatch', async () => {
    const p = props(); const decision = createRecommendationDecision(p); await decision.reject('  Truck needs maintenance  ');
    expect(p.onReject).toHaveBeenCalledWith('Truck needs maintenance'); await expect(decision.approve()).rejects.toThrow(); expect(p.onApprove).not.toHaveBeenCalled();
  });
  test('blank or excessive reasons cannot reach the callback', async () => {
    const p = props(); const decision = createRecommendationDecision(p);
    await expect(decision.reject('  ')).rejects.toThrow(); await expect(decision.reject('a'.repeat(1001))).rejects.toThrow(); expect(p.onReject).not.toHaveBeenCalled(); expect(rejectionReason(' ok ')).toBe('ok');
  });
  test('pending callbacks reject double decisions; failure remains retryable', async () => {
    let release: (() => void) | undefined;
    const p = { ...props(), onApprove: jest.fn(() => new Promise<void>(resolve => { release = resolve; })) };
    const decision = createRecommendationDecision(p); const pending = decision.approve();
    await expect(decision.reject('maintenance')).rejects.toThrow('processing'); if (release) release(); await pending;
    const failing = props(); failing.onReject = jest.fn().mockRejectedValueOnce(new Error('save failed')).mockResolvedValue(undefined);
    const retry = createRecommendationDecision(failing); await expect(retry.reject('maintenance')).rejects.toThrow('save failed'); await expect(retry.reject('maintenance')).resolves.toBeUndefined();
  });
});
