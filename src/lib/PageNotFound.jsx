import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function PageNotFound() {
  const location = useLocation();
  const pageName = location.pathname.replace(/^\/+/, '');

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6 rounded-2xl border border-line bg-background p-8 shadow-2xl">
        <div className="space-y-2">
          <p className="text-xs font-mono uppercase text-subtle">Error 404</p>
          <h1 className="text-2xl font-semibold text-foreground">Page not found</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {pageName ? (
              <>
                No route matches <code className="px-1.5 py-0.5 rounded bg-popover text-foreground font-mono text-xs">/{pageName}</code>.
              </>
            ) : (
              'The requested view could not be found.'
            )}
          </p>
        </div>

        <div className="pt-2">
          <Link
            to="/"
            className="bg-brand-fill text-on-brand transition-colors hover:bg-brand-fill-hover inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to library
          </Link>
        </div>
      </div>
    </main>
  );
}
