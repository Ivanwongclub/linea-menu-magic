import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { validLayout, type StructureGroup } from "../lib/structureLayout";

export async function readStructure(key: string, count: number, signal: AbortSignal) {
  const { data, error } = await supabase.rpc("artwork_structure", { k: key }).abortSignal(signal);
  if (error) throw error;
  const row = data as { revision: number; count: number; groups: StructureGroup[] | null } | null;
  if (row?.groups && (row.count !== count || !validLayout(row.groups, count))) throw Error("Mismatched model");
  return { revision: row?.revision ?? 0, groups: row?.groups ?? null };
}

export function useStructure(key: string | undefined, count: number) {
  return useQuery({
    queryKey: ["display-structure", key, count],
    enabled: !!key && /^[a-f0-9]{16}$/.test(key) && count > 0,
    queryFn: ({ signal }) => readStructure(key!, count, signal),
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
    gcTime: 0,
  }).data?.groups;
}
