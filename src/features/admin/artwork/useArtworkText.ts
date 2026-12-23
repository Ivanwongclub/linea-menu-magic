import { useCallback } from "react";
import { usePreviewLanguage } from "@/features/i18n/I18nProvider";

export function useArtworkText(en = false) {
  const language = usePreviewLanguage() ?? (en ? "en" : "zh-Hant");
  return useCallback((traditional: string, english: string, simplified = traditional) =>
    language === "en" ? english : language === "zh-Hans" ? simplified : traditional, [language]);
}
