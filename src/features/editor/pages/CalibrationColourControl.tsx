import { useI18n } from "@/features/i18n/I18nProvider";
import { useEffect, useState } from "react";
import { parseCalibrationColourInput } from "./calibrationColourInput";

const FIELD_CLASS = "w-full min-w-0 rounded border border-input bg-background px-2 py-1.5 font-mono text-sm uppercase";

export function CalibrationColourControl({ label, inputLabel = label, value, onChange }: {
  label: string;
  inputLabel?: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const { language } = useI18n();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  useEffect(() => {
    setDraft(value);
    setError("");
  }, [value]);

  function edit(input: string) {
    setDraft(input);
    const parsed = parseCalibrationColourInput(input);
    if (parsed.ok) {
      setError("");
      onChange(parsed.hex);
    } else {
      setError("");
    }
  }

  function validationMessage(input: string) {
    const parsed = parseCalibrationColourInput(input);
    if (parsed.ok === true) return "";
    return parsed.reason === "unsupported-pantone"
      ? "That Pantone code is not in the supported coated-colour subset; paste its HEX or RGB approximation."
      : "Enter a valid HEX, RGB value, or supported Pantone coated code.";
  }

  return <label className="block space-y-1 text-sm">
    {label}
    <div className="grid grid-cols-[42px_minmax(0,1fr)] gap-2">
      <input type="color" aria-label={language==="en" ? `${inputLabel} swatch` : inputLabel+"色板"} value={value} onChange={event => edit(event.currentTarget.value)} className="h-9 w-[42px] cursor-pointer border border-border bg-transparent p-1" />
      <input type="text" aria-label={inputLabel} data-testid="calibration-colour-value" value={draft} maxLength={40}
        autoComplete="off" spellCheck={false} onChange={event => edit(event.currentTarget.value)}
        onBlur={() => {
          const parsed = parseCalibrationColourInput(draft);
          if (parsed.ok) {
            setDraft(parsed.hex);
            setError("");
          } else setError(validationMessage(draft));
        }}
        onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }}
        className={FIELD_CLASS} />
    </div>
    <span className="block text-xs text-muted-foreground">{language === "en" ? "Paste HEX or RGB, or a supported Pantone coated code. Pantone values are screen approximations." : language === "zh-Hans" ? "可输入色值或受支持的潘通色号，屏幕颜色仅供参考。" : "可輸入色值或支援的潘通色號，螢幕顏色僅供參考。"}</span>
    {error && <span role="alert" className="block text-xs text-amber-300">{language==="en" ? error : language==="zh-Hans" ? "无法识别色值，请检查色号或输入三原色数值。" : "無法識別色值，請檢查色號或輸入三原色數值。"}</span>}
  </label>;
}
