import { Children, Fragment, cloneElement, createContext, forwardRef, isValidElement, useContext, useEffect, useMemo, useState, type HTMLAttributes, type ReactElement, type ReactNode, type Ref, type RefObject } from 'react';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
interface TableScrollValue { scrollRef: RefObject<HTMLDivElement>; forceAll: boolean; setVirtualized: (enabled: boolean) => void }
export const TableScrollContext = createContext<TableScrollValue | null>(null);
interface RowProps extends HTMLAttributes<HTMLTableRowElement> { children?: ReactNode; ref?: Ref<HTMLTableRowElement>; 'data-index'?: number }
export function flattenTableRows(children: ReactNode): ReactElement<RowProps>[] {
  const rows: ReactElement<RowProps>[] = [];
  function visit(nodes: ReactNode, prefix: string): void {
    Children.toArray(nodes).forEach((node, index) => {
      if (!isValidElement<RowProps>(node)) return;
      const key = `${prefix}/${node.key ?? index}`;
      if (node.type === Fragment) visit(node.props.children, key);
      else rows.push(cloneElement(node, { key }));
    });
  }
  visit(children, 'rows'); return rows;
}
export const VirtualTableBody = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(function VirtualTableBody({ children, ...props }, ref) {
  const context = useContext(TableScrollContext);
  const rows = useMemo(() => flattenTableRows(children), [children]);
  const safeRows = rows.every(row => row.type === 'tr' || (row.type as { displayName?: string }).displayName === 'TableRow');
  const enabled = context !== null && !context.forceAll && rows.length > 100 && safeRows;
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
    count: enabled ? rows.length : 0, getScrollElement: () => context?.scrollRef.current ?? null,
    estimateSize: () => 48, overscan: 8, enabled, initialRect: { width: 1000, height: 480 },
    getItemKey: index => rows[index]?.key ?? index,
    rangeExtractor: range => {
      const indexes = defaultRangeExtractor(range);
      return focusedIndex !== null && focusedIndex < rows.length ? [...new Set([...indexes, focusedIndex])].sort((a,b)=>a-b) : indexes;
    },
  });
  const setVirtualized = context?.setVirtualized;
  useEffect(() => { setVirtualized?.(enabled); return () => setVirtualized?.(false); }, [enabled, setVirtualized]);
  if (!enabled) return <tbody {...props} ref={ref}>{children}</tbody>;
  const visible = virtualizer.getVirtualItems();
  const cells = Children.toArray(rows[0]?.props.children);
  const columns = Math.max(1, cells.reduce<number>((count, child) => count + (isValidElement<{ colSpan?: number }>(child) ? child.props.colSpan ?? 1 : 1), 0));
  let previousEnd = 0;
  const rendered: ReactNode[] = [];
  for (const item of visible) {
    if (item.start > previousEnd) rendered.push(<tr key={`space-${item.index}`} aria-hidden="true"><td colSpan={columns} style={{ height: item.start - previousEnd, padding: 0, border: 0 }} /></tr>);
    rendered.push(cloneElement(rows[item.index], { ref: virtualizer.measureElement, 'data-index': item.index, 'aria-rowindex': item.index + 2 }));
    previousEnd = item.end;
  }
  const tail = Math.max(0, virtualizer.getTotalSize() - previousEnd);
  if (tail) rendered.push(<tr key="space-end" aria-hidden="true"><td colSpan={columns} style={{ height: tail, padding: 0, border: 0 }} /></tr>);
  return <tbody {...props} ref={ref} onFocusCapture={event => {
    props.onFocusCapture?.(event);
    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-index]');
    const index = Number(row?.dataset.index); if (Number.isInteger(index)) setFocusedIndex(index);
  }} onBlurCapture={event => { props.onBlurCapture?.(event); if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedIndex(null); }}>{rendered}</tbody>;
});
