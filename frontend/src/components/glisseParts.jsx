// glisseParts.jsx — glisse komponentlari (alohida bo'lak, LiquidGlass.jsx orqali kechikib yuklanadi)
import { Glass, SegmentedControl } from "glisse";

export default function GlisseParts({ kind, items, value, onValueChange, label, size, testId, full }) {
  if (kind === "layer") return <Glass className="uvix-lg-layer" aria-hidden="true" />;
  if (kind === "segmented") {
    return (
      <div data-testid={testId} className="uvix-lgseg" style={{ display: full ? "flex" : "inline-flex", width: full ? "100%" : undefined, minWidth: 0 }}>
        <SegmentedControl aria-label={label} items={items} value={value} onValueChange={onValueChange} size={size} />
      </div>
    );
  }
  return null;
}
