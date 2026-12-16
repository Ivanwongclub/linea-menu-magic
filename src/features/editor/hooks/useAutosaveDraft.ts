import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { DraftRecipe } from "../lib/recipe";

export type { DraftRecipe } from "../lib/recipe";
export type AutosaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

export interface AutosaveDraftController {
  status: AutosaveStatus;
  pending: boolean;
  /** Compare-and-swap the retained local payload over the latest observed draft. */
  overwriteServerDraft: () => Promise<boolean>;
}

const DEBOUNCE_MS = 2000;

function nextDraftTimestamp(previous: string | null): string {
  const previousMs = previous ? Date.parse(previous) : Number.NEGATIVE_INFINITY;
  return new Date(Math.max(Date.now(), Number.isFinite(previousMs) ? previousMs + 1 : Date.now())).toISOString();
}

/**
 * Signed-in designs write `draft_recipe` + `draft_updated_at`, debounced
 * 2s (R7). Hydration waits for the store to be initialised for this design
 * (collision 24): the first payload seen after `hydratedFor === designId` is
 * the row's own state and seeds `lastSaved` without a write. `lastSaved`
 * only advances when the write lands (collision 25) — an RLS-filtered
 * update returns no error and no row, so a missing row is a failure too —
 * and a failure shows as "not saved" until the next change retries it.
 *
 * 4i: while a drag is in progress (`paused`) nothing is scheduled; the
 * pointer-up bumps `flushSeq` and the drag's end state is written at once —
 * one write per drag, however long it lasted.
 */
export function useAutosaveDraft(
  designId: string | null,
  recipe: DraftRecipe,
  hydratedFor: string | null,
  { paused = false, flushSeq = 0, draftUpdatedAt = null }: { paused?: boolean; flushSeq?: number; draftUpdatedAt?: string | null } = {},
): AutosaveDraftController {
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const hydrated = useRef<string | null>(null);
  const lastSaved = useRef<string>("");
  const expectedUpdatedAt = useRef<string | null>(null);
  const conflicted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const flushedSeq = useRef(flushSeq);
  // A write in flight, and the newest payload: an edit made while a write is
  // out — even one back to the last saved state, like an undo — is checked
  // again when it lands, never dropped.
  const inFlight = useRef<string | null>(null);
  const latest = useRef("");
  const [recheck, setRecheck] = useState(0);

  const payload = JSON.stringify(recipe);
  latest.current = payload;

  useEffect(() => {
    if (!designId || hydratedFor !== designId) return;

    if (hydrated.current !== designId) {
      hydrated.current = designId;
      lastSaved.current = payload;
      expectedUpdatedAt.current = draftUpdatedAt;
      conflicted.current = false;
      setStatus("idle");
      return;
    }
    if (conflicted.current) return;
    if (paused) {
      if (timer.current) clearTimeout(timer.current);
      return;
    }
    const flush = flushSeq !== flushedSeq.current;
    flushedSeq.current = flushSeq;
    if (payload === lastSaved.current && inFlight.current === null) return;
    if (payload === inFlight.current) return;

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setStatus("saving");
      inFlight.current = payload;
      const nextUpdatedAt = nextDraftTimestamp(expectedUpdatedAt.current);
      let request = supabase
        .from("designs")
        .update({ draft_recipe: JSON.parse(payload), draft_updated_at: nextUpdatedAt })
        .eq("id", designId);
      request = expectedUpdatedAt.current === null
        ? request.is("draft_updated_at", null)
        : request.eq("draft_updated_at", expectedUpdatedAt.current);
      request.select("id, draft_updated_at").then(async ({ data, error }) => {
          inFlight.current = null;
          if (error) {
            setStatus("error");
            return;
          }
          if (!data || data.length === 0) {
            const { data: current, error: readError } = await supabase
              .from("designs")
              .select("draft_updated_at")
              .eq("id", designId)
              .maybeSingle();
            if (!readError && current && current.draft_updated_at !== expectedUpdatedAt.current) {
              conflicted.current = true;
              setStatus("conflict");
            } else {
              setStatus("error");
            }
            return;
          }
          expectedUpdatedAt.current = data[0].draft_updated_at;
          lastSaved.current = payload;
          setStatus("saved");
          if (latest.current !== payload) setRecheck((n) => n + 1);
        });
    }, flush ? 0 : DEBOUNCE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [designId, hydratedFor, draftUpdatedAt, payload, paused, flushSeq, recheck]);

  async function overwriteServerDraft(): Promise<boolean> {
    if (!designId || !conflicted.current) return false;
    setStatus("saving");
    const payload = latest.current;
    const { data: current, error: readError } = await supabase
      .from("designs")
      .select("draft_updated_at")
      .eq("id", designId)
      .maybeSingle();
    if (readError || !current) {
      setStatus("conflict");
      return false;
    }
    const nextUpdatedAt = nextDraftTimestamp(current.draft_updated_at);
    let request = supabase
      .from("designs")
      .update({ draft_recipe: JSON.parse(payload), draft_updated_at: nextUpdatedAt })
      .eq("id", designId);
    request = current.draft_updated_at === null
      ? request.is("draft_updated_at", null)
      : request.eq("draft_updated_at", current.draft_updated_at);
    const { data, error } = await request.select("id, draft_updated_at");
    if (error) {
      setStatus("conflict");
      return false;
    }
    if (!data || data.length === 0) {
      conflicted.current = true;
      setStatus("conflict");
      return false;
    }
    expectedUpdatedAt.current = data[0].draft_updated_at;
    lastSaved.current = payload;
    conflicted.current = false;
    setStatus("saved");
    if (latest.current !== payload) setRecheck((n) => n + 1);
    return true;
  }

  return { status, overwriteServerDraft, pending: hydrated.current===designId && (payload!==lastSaved.current || !!inFlight.current) };
}
