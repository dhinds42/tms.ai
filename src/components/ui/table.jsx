import { flushSync } from 'react-dom';
import { TableScrollContext, VirtualTableBody } from './tableVirtualization';
import * as React from "react"

import { cn } from "@/lib/utils"

const Table = React.forwardRef(({ className, ...props }, ref) => {
  const scrollRef = React.useRef(null);
  const [virtualized, setVirtualized] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const [printing, setPrinting] = React.useState(false);
  React.useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const value = React.useMemo(() => ({ scrollRef, forceAll: showAll || printing, setVirtualized }), [showAll, printing]);
  return <TableScrollContext.Provider value={value}>
    {(virtualized || showAll) && <div className="flex items-center justify-end p-2 print:hidden"><button type="button" className="rounded border px-3 py-2 text-sm hover:bg-gray-50 transition-colors focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => setShowAll(v => !v)}>{showAll ? 'Use virtual scrolling' : 'Show all rows for keyboard access'}</button></div>}
    <div ref={scrollRef} className="relative w-full overflow-auto print:overflow-visible" style={{ maxHeight: virtualized && !printing ? 480 : undefined }} tabIndex={virtualized ? 0 : undefined} role={virtualized ? 'region' : undefined} aria-label={virtualized ? 'Scrollable data table' : undefined}>
      <table ref={ref} className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  </TableScrollContext.Provider>;
});
Table.displayName = "Table"

const TableHeader = React.forwardRef(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
))
TableHeader.displayName = "TableHeader"

const TableBody = React.forwardRef(({ className, ...props }, ref) => (
  <VirtualTableBody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />
));
TableBody.displayName = "TableBody"

const TableFooter = React.forwardRef(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
    {...props} />
))
TableFooter.displayName = "TableFooter"

const TableRow = React.forwardRef(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b transition-colors hover:bg-gray-50 data-[state=selected]:bg-muted",
      className
    )}
    {...props} />
))
TableRow.displayName = "TableRow"

const TableHead = React.forwardRef(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-10 px-2 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className
    )}
    {...props} />
))
TableHead.displayName = "TableHead"

const TableCell = React.forwardRef(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "p-2 align-middle [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className
    )}
    {...props} />
))
TableCell.displayName = "TableCell"

const TableCaption = React.forwardRef(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", className)}
    {...props} />
))
TableCaption.displayName = "TableCaption"

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
