import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
export default function LoadingSkeleton({ layout = 'table', message = 'Loading data' }) {
  return <div role="status" aria-label={message} aria-busy="true" className="w-full space-y-3 p-4">
    <span className="sr-only">{message}</span>
    {Array.from({ length: layout === 'card' ? 3 : 5 }, (_, i) => <Skeleton key={i} className={layout === 'card' ? 'h-32 w-full' : 'h-12 w-full'} />)}
  </div>;
}
