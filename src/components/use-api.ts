"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

export function useApiData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));

  const reload = useCallback(async (options?: { silent?: boolean; signal?: AbortSignal }) => {
    if (!path) return;
    if (!options?.silent) setLoading(true);
    try {
      setData(await api<T>(path, { signal: options?.signal }));
      if (options?.signal?.aborted) return;
      setError(null);
    } catch (err) {
      if (options?.signal?.aborted || (err instanceof Error && err.name === "AbortError")) return;
      setError(err instanceof Error ? err.message : "Could not load this page.");
    } finally {
      if (!options?.signal?.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void reload({ signal: controller.signal });
    }, 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, reload]);

  return { data, error, loading, reload, setData };
}
