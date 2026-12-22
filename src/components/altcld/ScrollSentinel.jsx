import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

const ScrollSentinel = forwardRef(({ loading, hasMore, count }, ref) => {
  return (
    <div ref={ref} className="w-full flex items-center justify-center py-7">
      {loading ? (
        <div role="status" className="flex items-center gap-2 text-muted-foreground text-sm">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" aria-hidden="true" />
          Loading more assets…
        </div>
      ) : !hasMore ? (
        <div className="flex items-center gap-3 text-2xs text-subtle tabular-nums">
          <span className="h-px w-8 bg-fill-strong" aria-hidden="true" />
          <span>{typeof count === 'number' ? `All ${count} assets loaded` : 'End of results'}</span>
          <span className="h-px w-8 bg-fill-strong" aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
});

ScrollSentinel.displayName = 'ScrollSentinel';
export default ScrollSentinel;
