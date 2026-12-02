'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-[24px] leading-tight tracking-tight font-bold">Something broke on this page</h1>
        <p className="text-sm text-text-muted mt-2">This has been logged. You can try again, or go back to the feed.</p>
        {error.digest && <p className="font-mono text-[12px] text-text-muted mt-2">ref {error.digest}</p>}
        <div className="flex justify-center gap-2 mt-5">
          <button onClick={reset} className="btn-primary-sm">Try again</button>
          <Link href="/" className="btn-outline-sm">Feed</Link>
        </div>
      </div>
    </div>
  );
}
