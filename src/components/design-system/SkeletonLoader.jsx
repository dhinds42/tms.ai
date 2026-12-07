import { Skeleton } from '@/components/ui/skeleton';
import LoadingSkeleton from './LoadingSkeleton';
import React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

/**
 * SkeletonLoader - Consistent loading states
 * 
 * Rules:
 * - No inline spinners for full pages
 * - Skeleton shimmer animation from globals.css
 */

export function SkeletonCard() {
  return <div role="status" aria-label="Loading card"><Skeleton className="h-32 w-full" /></div>;
}

export function SkeletonTable({ rows = 5, columns = 4 }) {
  return (
    <Card className="border border-slate-200">
      <CardContent className="p-6">
        <div className="space-y-3">
          {/* Header */}
          <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
            {Array.from({ length: columns }).map((_, idx) => (
              <div key={idx} className="skeleton h-5 rounded"></div>
            ))}
          </div>
          {/* Rows */}
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div key={rowIdx} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
              {Array.from({ length: columns }).map((_, colIdx) => (
                <div key={colIdx} className="skeleton h-12 rounded"></div>
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function SkeletonForm({ fields = 5 }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: fields }).map((_, idx) => (
        <div key={idx} className="space-y-2">
          <div className="skeleton h-4 w-24 rounded"></div>
          <div className="skeleton h-10 w-full rounded"></div>
        </div>
      ))}
    </div>
  );
}

export function PageLoader({ message = 'Loading...' }) {
  return <LoadingSkeleton message={message} />;
}
