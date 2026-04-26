import { Link } from "react-router-dom";
import { ThemeToggle } from "components/common/ThemeToggle";

export function Header() {
  return (
    <header
      style={{
        height: "var(--header-height)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 var(--figma-space-md)",
        borderBottom: "1px solid var(--figma-color-border)",
        background: "var(--figma-color-surface)",
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Link
          to="/"
          style={{
            fontWeight: 700,
            fontSize: "var(--figma-font-size-lg)",
            color: "var(--figma-color-text-primary)",
          }}
        >
          ✦ AIGC Editor
        </Link>
        <span
          style={{
            fontSize: "var(--figma-font-size-xs)",
            color: "var(--figma-color-text-tertiary)",
            background: "var(--figma-color-bg-secondary)",
            padding: "2px 6px",
            borderRadius: "var(--figma-radius-sm)",
          }}
        >
          v0.1
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <Link to="/history" className="figma-btn figma-btn-ghost">
          历史
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
