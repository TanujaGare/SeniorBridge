import { useEffect } from 'react';

/** Gives every page a distinct document title (WCAG 2.4.2), e.g. "Sessions · SeniorBridge" */
export function usePageTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · SeniorBridge` : 'SeniorBridge';
  }, [title]);
}
