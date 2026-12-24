import {Presets} from "@/features/admin/artwork/Production";
import { useI18n } from "@/features/i18n/I18nProvider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FamiliesPanel from "@/components/admin/taxonomy/FamiliesPanel";
import CategoriesPanel from "@/components/admin/taxonomy/CategoriesPanel";
import MaterialsPanel from "@/components/admin/taxonomy/MaterialsPanel";
import AttachmentsPanel from "@/components/admin/taxonomy/AttachmentsPanel";
import ComplianceStandardsPanel from "@/components/admin/taxonomy/ComplianceStandardsPanel";
import FinishAxesPanel from "@/components/admin/taxonomy/FinishAxesPanel";

export const TABS = [
  { value: "families", key: "admin.tax.tab.families", Panel: FamiliesPanel },
  { value: "categories", key: "admin.tax.tab.categories", Panel: CategoriesPanel },
  { value: "materials", key: "admin.tax.tab.materials", Panel: MaterialsPanel },
  { value: "attachments", key: "admin.tax.tab.attachments", Panel: AttachmentsPanel },
  { value: "compliance", key: "admin.tax.tab.compliance", Panel: ComplianceStandardsPanel },
  { value: "finish-axes", key: "admin.tax.tab.finishAxes", Panel: FinishAxesPanel },
];

import { useLabels } from "./Library";
import Options from "./Options";
export default function AdminTaxonomy({ initial = "families" }: { initial?: string }) {
  const l = useLabels();
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-light tracking-wide text-foreground">{l("Settings", "設定", "设置")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.tax.subtitle")}</p>
      </div>

      <Tabs defaultValue={initial}>
        <TabsList className="flex-wrap h-auto">
          {TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {t(tab.key)}
            </TabsTrigger>
          ))}
          <TabsTrigger value="options">{l("Origins & units", "產地及單位", "产地及单位")}</TabsTrigger>
          <TabsTrigger value="parts">{l("Part types","部件類型","部件类型")}</TabsTrigger>
        </TabsList>
        <TabsContent value="parts"><Presets/></TabsContent>
        <TabsContent value="options">
          <Options />
        </TabsContent>
        {TABS.map(({ value, Panel }) => (
          <TabsContent key={value} value={value} className="pt-4 max-h-[58vh] overflow-auto">
            <Panel />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
