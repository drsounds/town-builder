import type { ComponentType } from "react";

/** Round button with a caption underneath, as in the soarfulness HUD. */
export const HudIconButton = ({
  label,
  hint,
  icon: Icon,
  active = false,
  disabled = false,
  onClick,
}: {
  label: string;
  hint?: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={active}
    title={hint ?? label}
    className="pointer-events-auto flex w-[66px] shrink-0 flex-col items-center gap-1 select-none"
  >
    <span
      className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md ${active ? "ui-on" : "ui-surface-strong ui-line-2 ui-ink"}`}
    >
      <Icon className="h-5 w-5" strokeWidth={1.8} />
    </span>
    <span
      className={`text-[13px] leading-none whitespace-nowrap ${active ? "text-[var(--ui-accent)]" : "ui-ink"}`}
      style={{ textShadow: "0 1px 3px rgb(0 0 0 / .7)" }}
    >
      {label}
    </span>
  </button>
);

export const GlassPanel = ({
  title,
  onClose,
  children,
  className = "",
}: {
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
  className?: string;
}) => (
  <section
    aria-label={title}
    className={`ui-surface-strong pointer-events-auto flex min-h-0 flex-col rounded-2xl border shadow-xl backdrop-blur-lg ${className}`}
  >
    <header className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1">
      <h2 className="ui-ink text-[19px] leading-none">{title}</h2>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="ui-ink-muted -m-2 p-2 text-xl leading-none"
        >
          ×
        </button>
      )}
    </header>
    <div className="no-bar min-h-0 overflow-y-auto overscroll-contain px-4 pb-3">{children}</div>
  </section>
);
