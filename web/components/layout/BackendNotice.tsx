'use client';

import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';

export function BackendNotice() {
  const { backendError } = useAuth();
  if (!backendError) return null;
  return (
    <div role="status" className="bg-amber-500/10 border-b border-amber-500/25 text-amber-700 dark:text-amber-200 text-xs">
      <div className="max-w-[1400px] mx-auto px-4 py-2 flex items-center gap-2">
        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden /> {backendError}
      </div>
    </div>
  );
}
