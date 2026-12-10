"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * With cacheComponents, Next keeps a route mounted (hidden by <Activity>) after navigating away
 * and shows it again on Back with its old data. Effects re-run when it becomes visible, so this
 * refreshes the server data on every return, skipping the first mount (already fresh).
 */
export function RefreshOnReturn() {
  const router = useRouter();
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) router.refresh();
    mounted.current = true;
  }, [router]);
  return null;
}
