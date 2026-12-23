import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import LanguageSwitcher from "@/components/layout/LanguageSwitcher";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

// Nav links are added as their routes land phase by phase, rather than
// linking ahead to routes that don't exist yet.
/**
 * Deliberately does not render the customer-facing Header/Footer (Layout.tsx)
 * — this is the first route in the app to sit outside that shared shell.
 * Shares the app-wide I18nProvider and LanguageSwitcher, so a staff member's
 * language choice follows them between the site and the CMS.
 */
export default function AdminLayout() {
  const { signOut, session } = useAuth();
  const { data: sales } = useQuery({
    queryKey: ["sales-access", session?.user.id],
    enabled: !!session,
    queryFn: async () => (await supabase.rpc("sales_access")).data,
  });
  const { t, language } = useI18n();
  const l = (en: string, tw: string, cn = tw) => (language === "en" ? en : language === "zh-Hans" ? cn : tw);
  const location = useLocation();
  const links = [
    ["/admin/artwork", l("Artwork Centre", "素材中心")],
    ["/admin/artwork?tab=structure", l("Structure", "部件結構", "部件结构")],
    ["/admin/artwork?tab=regions", l("Processing regions", "加工區域", "加工区域")],
    ["/admin/finishes", t("admin.nav.finishes")],
    ["/admin/material-lab", l("Material Lab", "材質實驗室", "材质实验室")],
  ];
  const art = links.some(([path]) => location.pathname === path.split("?")[0]);
  const NAV_ITEMS = [
    ["/admin/products", t("admin.nav.products")],
    ["/admin/artwork", l("3D Artwork", "立體素材", "立体素材")],
    ["/admin/members", l("Customers & Brands", "會員與品牌", "会员与品牌")],
    ...(sales ? [["/admin/enquiries", l("Enquiries", "客戶查詢", "客户查询")]] : []),
    ["/admin/taxonomy", l("Settings", "設定", "设置")],
  ].map(([to, key]) => ({ to, key }));
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate("/admin/login");
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b border-border">
        <div className="max-w-7xl mx-auto px-6 min-h-14 flex flex-wrap items-center justify-between">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-sm font-medium tracking-wide text-foreground">{t("admin.brand")}</span>
            <nav className="flex flex-wrap items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const isActive = item.to === "/admin/artwork" ? art : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "px-3 py-1.5 text-sm border-b-2 transition-colors",
                      isActive
                        ? "border-foreground text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.key}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Button variant="ghost" size="sm" className="rounded-none" onClick={handleSignOut}>
              <LogOut className="w-3.5 h-3.5 mr-2" />
              {t("admin.common.signOut")}
            </Button>
          </div>
        </div>
        {art && (
          <nav className="bg-secondary/50 flex flex-wrap gap-2 px-6 justify-center">
            {links.map(([url, label]) => (
              <Link
                key={url}
                className={cn(
                  "px-4 py-3 text-sm",
                  url === location.pathname + location.search && "bg-background border-b-2 border-foreground",
                )}
                to={url}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="flex-1">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
