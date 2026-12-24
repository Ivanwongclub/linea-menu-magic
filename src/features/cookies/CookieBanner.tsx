import { useI18n } from "@/features/i18n/I18nProvider";
import { useState, useEffect } from "react";
import { useCookieContext } from "./CookieProvider";
import type { CookieConsent } from "./useCookieConsent";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export default function CookieBanner() {
  const { language } = useI18n();
  const copy = (en:string,tw:string,cn:string) => language === 'en' ? en : language === 'zh-Hant' ? tw : cn;
  const categories: {
    key: keyof CookieConsent;
    label: string;
    description: string;
    locked?: boolean;
  }[] = [
    {
      key: "necessary",
      label: copy("Necessary",'必要','必要'),
      description: copy("Essential for the website to function. Cannot be disabled.",'網站運作所需，無法停用。','网站运行所需，无法停用。'),
      locked: true,
    },
    {
      key: "analytics",
      label: copy("Analytics",'分析','分析'),
      description: copy("Help us understand how visitors interact with our website.",'了解訪客如何使用網站。','了解访客如何使用网站。'),
    },
    {
      key: "marketing",
      label: copy("Marketing",'推廣','推广'),
      description: copy("Used to deliver relevant advertisements and track campaign performance.",'顯示相關廣告並評估成效。','显示相关广告并评估效果。'),
    },
    {
      key: "functional",
      label: copy("Functional",'功能','功能'),
      description: copy("Enable enhanced features and personalisation.",'提供進階功能及個人化設定。','提供高级功能及个性化设置。'),
    },
  ];
  const {
    showBanner,
    showCustomise,
    consent,
    acceptAll,
    rejectAll,
    saveCustom,
    openCustomise,
    closeCustomise,
  } = useCookieContext();

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [local, setLocal] = useState<CookieConsent>(consent);

  // Sync local toggles when consent or customise panel opens
  useEffect(() => {
    setLocal(consent);
  }, [consent, showCustomise]);

  // Mount / slide-up animation
  useEffect(() => {
    if (showBanner) {
      setMounted(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
    } else {
      setVisible(false);
      const t = setTimeout(() => setMounted(false), 400);
      return () => clearTimeout(t);
    }
  }, [showBanner]);

  if (!mounted) return null;

  const toggle = (key: keyof CookieConsent) => {
    if (key === "necessary") return;
    setLocal((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="fixed z-[200] inset-x-0 bottom-0 lg:bottom-6 lg:left-1/2 lg:-translate-x-1/2 lg:inset-x-auto lg:w-full lg:max-w-2xl transition-transform duration-[400ms]"
      style={{
        transform: visible
          ? "translateY(0)"
          : "translateY(100%)",
        transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      <div className="max-h-[85dvh] overflow-y-auto bg-card border-t border-border shadow-[0_-4px_24px_rgba(0,0,0,0.08)] px-6 py-5 md:px-10 md:py-6 lg:rounded-[calc(var(--radius)*2)] lg:border lg:border-border lg:shadow-[0_8px_32px_rgba(0,0,0,0.12)]">
        {/* Header */}
        <h2 className="font-semibold text-base text-foreground mb-2">
          {copy('We value your privacy','我們重視你的私隱','我们重视你的隐私')}
        </h2>
        <p className="text-sm text-muted-foreground leading-[1.6] mb-4">
          {copy("We use cookies to enhance your browsing experience, serve personalised content, and analyse our traffic. By clicking “Accept All”, you consent to our use of cookies.",
            "我們使用瀏覽器記錄改善瀏覽體驗、提供個人化內容及分析流量。按「全部接受」即表示你同意上述用途。",
            "我们使用浏览器记录改善浏览体验、提供个性化内容及分析流量。点击「全部接受」即表示你同意上述用途。")}{" "}
          <a
            href="/cookie-policy"
            className="text-foreground underline underline-offset-4 text-sm"
          >
            {copy('Cookie Policy','瀏覽器記錄政策','浏览器记录政策')}
          </a>
        </p>

        {/* Customise panel */}
        <div
          className="overflow-hidden transition-[max-height] duration-300 ease-in-out"
          style={{ maxHeight: showCustomise ? "600px" : "0px" }}
        >
          <div className="pb-4">
            <h3 className="text-sm font-medium mb-4">
              {copy('Manage cookie preferences','管理偏好設定','管理偏好设置')}
            </h3>
            {categories.map((cat, i) => (
              <div
                key={cat.key}
                className={`flex justify-between items-start py-3 ${
                  i < categories.length - 1 ? "border-b border-border" : ""
                }`}
              >
                <div className="pr-4">
                  <p className="text-sm font-medium text-foreground">
                    {cat.label}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {cat.description}
                  </p>
                </div>
                <div className="flex-shrink-0 pt-0.5">
                  {cat.locked ? (
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {copy('Always active','必須啟用','必须启用')}
                    </span>
                  ) : (
                    <Switch
                      checked={local[cat.key]}
                      onCheckedChange={() => toggle(cat.key)}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Button row */}
        <div className="flex flex-col sm:flex-row flex-wrap gap-3 mt-4">
          {showCustomise ? (
            <>
              <Button
                variant="default"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => saveCustom(local)}
              >
                {copy('Save preferences','儲存偏好','保存偏好')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={acceptAll}
              >
                {copy('Accept All','全部接受','全部接受')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={openCustomise}
              >
                {copy('Customise','自訂','自定义')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={rejectAll}
              >
                {copy('Reject All','全部拒絕','全部拒绝')}
              </Button>
              <Button
                variant="default"
                size="sm"
                className="w-full sm:w-auto"
                onClick={acceptAll}
              >
                {copy('Accept All','全部接受','全部接受')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
