import { forwardRef, useEffect, useMemo, useRef, useState, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { debounce } from '../../lib/debounce';
export interface DebouncedSearchInputProps extends InputHTMLAttributes<HTMLInputElement> { debounceMs?: number }
const DebouncedSearchInput = forwardRef<HTMLInputElement, DebouncedSearchInputProps>(function DebouncedSearchInput({ value, defaultValue, onChange, onBlur, onCompositionStart, onCompositionEnd, debounceMs = 300, className = '', ...props }, ref) {
  const [draft, setDraft] = useState(value ?? defaultValue ?? '');
  const latest = useRef(onChange); latest.current = onChange;
  const composing = useRef(false);
  const deferred = useMemo(() => debounce<[ChangeEvent<HTMLInputElement>]>(event => latest.current?.(event), debounceMs), [debounceMs]);
  useEffect(() => () => deferred.cancel(), [deferred]);
  useEffect(() => { if (value !== undefined) { deferred.cancel(); setDraft(value); } }, [value, deferred]);
  function change(event: ChangeEvent<HTMLInputElement>): void {
    setDraft(event.target.value);
    // React clears currentTarget after delivery; retain a stable event snapshot.
    const snapshot: ChangeEvent<HTMLInputElement> = { ...event, currentTarget: event.currentTarget, target: event.target, preventDefault: event.preventDefault.bind(event), stopPropagation: event.stopPropagation.bind(event), persist: event.persist.bind(event) };
    if (!composing.current) deferred(snapshot);
  }
  return <input {...props} ref={ref} type={props.type ?? 'search'} value={draft} className={`flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 md:text-sm ${className}`} onChange={change} onBlur={event => { deferred.flush(); onBlur?.(event); }} onCompositionStart={event => { composing.current = true; deferred.cancel(); onCompositionStart?.(event); }} onCompositionEnd={event => { composing.current = false; change(event as unknown as ChangeEvent<HTMLInputElement>); onCompositionEnd?.(event); }} />;
});
export default DebouncedSearchInput;
