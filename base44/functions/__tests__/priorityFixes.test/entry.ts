import { validateDocumentFile, MAX_DOCUMENT_BYTES } from '../../../../src/lib/documentUpload';
describe('document upload policy', () => {
  test.each(['application/pdf', 'image/jpeg', 'image/png'])('allows %s at exactly 10 MiB', type => expect(() => validateDocumentFile({ size: MAX_DOCUMENT_BYTES, type })).not.toThrow());
  test.each(['', 'application/msword', 'text/html', 'application/octet-stream'])('rejects %s before upload', type => expect(() => validateDocumentFile({ size: 100, type })).toThrow('Invalid file type'));
  test('rejects oversize, empty and nonfinite size', () => {
    expect(() => validateDocumentFile({ size: MAX_DOCUMENT_BYTES + 1, type: 'application/pdf' })).toThrow('File too large (max 10MB)');
    expect(() => validateDocumentFile({ size: 0, type: 'application/pdf' })).toThrow();
    expect(() => validateDocumentFile({ size: NaN, type: 'application/pdf' })).toThrow();
  });
});
import { canTransition } from '../../../../src/lib/constants/statusTransitions';
describe('load lifecycle', () => {
  test('allows each step through the detailed dispatch lifecycle', () => {
    const chain = ['quoted','booked','dispatched','en_route_pickup','at_pickup','loaded','en_route_delivery','at_delivery','delivered','invoiced','paid','closed','archived'];
    chain.slice(1).forEach((status, i) => expect(canTransition(chain[i], status)).toBe(true));
  });
  test.each([['quoted','delivered'], ['archived','booked'], ['cancelled','dispatched'], ['__proto__','booked'], ['booked','booked'], [null,'dispatched']])('rejects %p -> %p', (from, to) => expect(canTransition(from as string,to as string)).toBe(false));
});
import { hydrateLoadRelations } from '../../../../src/lib/loadRelations';
describe('batched load relations', () => {
  test('deduplicates 100 repeated references into one request per relation', async () => {
    const entity = (id: string) => ({ filter: jest.fn().mockResolvedValue([{ id, org_id: 'org-a' }]) });
    const c = { entities: { Carrier: entity('carrier-a'), Customer: entity('customer-a'), Driver: entity('driver-a') } };
    const loads = Array.from({ length: 100 }, (_, i) => ({ id: String(i), org_id: 'org-a', carrier_id: 'carrier-a', customer_id: 'customer-a', driver_id: 'driver-a' }));
    const result = await hydrateLoadRelations(c, 'org-a', loads);
    for (const e of Object.values(c.entities)) expect(e.filter).toHaveBeenCalledTimes(1);
    expect(result[99].carrier?.id).toBe('carrier-a');
  });
  test('rejects cross-tenant input or returned relations', async () => {
    const entity = { filter: jest.fn().mockResolvedValue([{ id: 'carrier', org_id: 'org-b' }]) };
    const c = { entities: { Carrier: entity, Customer: entity, Driver: entity } };
    await expect(hydrateLoadRelations(c,'org-a',[{ id: 'load', org_id: 'org-b' }])).rejects.toThrow();
    await expect(hydrateLoadRelations(c,'org-a',[{ id: 'load', org_id: 'org-a', carrier_id: 'carrier' }])).rejects.toThrow('ownership');
  });
});
import { debounce } from '../../../../src/lib/debounce';
describe('search debounce', () => {
  beforeEach(() => jest.useFakeTimers()); afterEach(() => jest.useRealTimers());
  test('only emits the latest search after 300ms', () => {
    const callback = jest.fn(); const search = debounce(callback, 300);
    search('A'); jest.advanceTimersByTime(200); search('AB'); jest.advanceTimersByTime(299); expect(callback).not.toHaveBeenCalled(); jest.advanceTimersByTime(1); expect(callback).toHaveBeenCalledWith('AB'); expect(callback).toHaveBeenCalledTimes(1);
  });
  test('supports blur flush, unmount cancellation and independent instances', () => {
    const a = jest.fn(), b = jest.fn(); const x = debounce(a), y = debounce(b);
    x('cancel'); y('save'); x.cancel(); y.flush(); jest.runAllTimers(); expect(a).not.toHaveBeenCalled(); expect(b).toHaveBeenCalledTimes(1);
  });
});
