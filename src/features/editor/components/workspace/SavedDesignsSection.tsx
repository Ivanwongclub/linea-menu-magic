import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useVisibleDesigns } from "../../hooks/useVisibleDesigns";
import { filterVisibleDesigns } from "../../lib/designLibrary";

export function SavedDesignsSection() {
  const { t, language } = useI18n();
  const { session } = useAuth();
  const [search, setSearch] = useState("");
  const { data = [], isLoading, error } = useVisibleDesigns(session?.user?.id ?? null);
  const rows = filterVisibleDesigns(data, search);

  return (
    <div className="space-y-3" data-testid="saved-designs-section">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("editor.savedDesigns.search")}
        aria-label={t("editor.savedDesigns.search")}
        className="h-9 rounded-none text-xs"
        data-testid="saved-designs-search"
      />

      {isLoading ? (
        <p className="text-xs text-muted-foreground" role="status">{t("editor.savedDesigns.loading")}</p>
      ) : error ? (
        <p className="text-xs text-destructive" role="alert">{t("editor.savedDesigns.failed")}</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="saved-designs-empty">{t(data.length ? "editor.savedDesigns.noMatches" : "editor.savedDesigns.empty")}</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto" data-testid="saved-designs-list">
          {rows.map((design) => (
            <li key={design.id} className="flex items-center gap-2 border border-border px-2.5 py-2" data-testid="saved-design-row" data-design-id={design.id}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium" title={design.name}>{design.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {design.product?.name ?? t("designs.noProduct")}
                  {design.product?.item_code ? ` · ${design.product.item_code}` : ""}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {t("designs.versions", { n: design.versions })} · {new Date(design.draft_updated_at ?? design.updated_at).toLocaleDateString(language)}
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="h-8 shrink-0 rounded-none px-2 text-[11px]">
                <Link to={`/designer-studio/editor/${design.id}`} target="_blank" rel="noopener noreferrer" data-testid="saved-design-open">
                  {t("editor.savedDesigns.open")}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[10px] text-muted-foreground">{t("editor.savedDesigns.visibilityHint")}</p>
      <Button asChild variant="link" size="sm" className="h-auto px-0 text-xs">
        <Link to="/designer-studio/designs" data-testid="saved-designs-view-all">{t("editor.savedDesigns.viewAll")}</Link>
      </Button>
    </div>
  );
}
