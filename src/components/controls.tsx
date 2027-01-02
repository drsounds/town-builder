import { Check, Minus, Plus } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";
import type { PropValue } from "@/core/doc/types";

// The rows every panel is built from, after SettingRow in soarfulness.

export const Row = ({
  label,
  stack = false,
  children,
}: {
  label: string;
  stack?: boolean;
  children: ReactNode;
}) => (
  <div
    className={`ui-line-1 border-b py-2 last:border-b-0 ${stack ? "flex flex-col gap-1.5" : "flex min-h-11 items-center justify-between gap-3"}`}
  >
    <span className={`shrink-0 text-[15px] leading-tight ${stack ? "ui-ink-muted" : "ui-ink"}`}>
      {label}
    </span>
    {children}
  </div>
);

export function Choice<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-h-9 rounded-lg border px-2.5 text-[15px] leading-none ${v === value ? "ui-on" : "ui-tint-1 ui-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const round = (v: number, step: number) => Math.round(v / step) * step;
const tidy = (v: number) => String(Math.round(v * 100) / 100);

export const Stepper = ({
  value,
  min,
  max,
  step,
  unit = "",
  wrap = false,
  format = tidy,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  wrap?: boolean;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) => {
  const to = (v: number) => {
    const next = Math.round(round(v, step) * 1000) / 1000;
    onChange(
      wrap ? (next > max ? min : next < min ? max : next) : Math.min(max, Math.max(min, next)),
    );
  };
  const button = "ui-tint-1 ui-ink flex h-9 w-10 items-center justify-center rounded-lg border";
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={button} aria-label="Less" onClick={() => to(value - step)}>
        <Minus className="h-4 w-4" />
      </button>
      <span className="ui-ink min-w-14 text-center text-[16px] tabular-nums">
        {format(value)}
        {unit}
      </span>
      <button type="button" className={button} aria-label="More" onClick={() => to(value + step)}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
};

export const Slider = ({
  value,
  min,
  max,
  step,
  unit = "",
  format,
  onChange,
  onStart,
  onEnd,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  onStart?: () => void;
  onEnd?: () => void;
}) => (
  <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
    <input
      type="range"
      className="w-full max-w-36"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-valuetext={format ? format(value) : tidy(value) + unit}
      onPointerDown={onStart}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
      onChange={(e) => onChange(Number(e.target.value))}
    />
    <span className="ui-ink w-14 shrink-0 text-right text-[15px] tabular-nums">
      {format ? format(value) : tidy(value) + unit}
    </span>
  </div>
);

export const Toggle = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={value}
    onClick={() => onChange(!value)}
    className="ui-line-1 flex min-h-11 w-full items-center justify-between gap-3 border-b py-2 text-left last:border-b-0"
  >
    <span className="ui-ink text-[15px] leading-tight">{label}</span>
    <span
      className={`flex h-6 w-11 shrink-0 items-center rounded-full border px-0.5 ${value ? "ui-on justify-end" : "ui-tint-1 justify-start"}`}
    >
      <span
        className={`flex h-4.5 w-4.5 items-center justify-center rounded-full ${value ? "bg-[var(--ui-accent-ink)]" : "bg-white/70"}`}
      >
        {value && <Check className="h-3 w-3 text-[var(--ui-accent)]" strokeWidth={4} />}
      </span>
    </span>
  </button>
);

export const Swatches = ({
  value,
  colors,
  label,
  onChange,
}: {
  value: string;
  colors: string[];
  label: string;
  onChange: (c: string) => void;
}) => (
  <div className="flex flex-wrap justify-end gap-1.5">
    {colors.map((c) => (
      <button
        key={c}
        type="button"
        aria-label={`${label} ${c}`}
        aria-pressed={c === value}
        onClick={() => onChange(c)}
        className="h-8 w-8 rounded-full border-2"
        style={{
          background: c,
          borderColor: c === value ? "var(--ui-accent)" : "rgb(255 255 255 / .25)",
        }}
      />
    ))}
    <label
      className="relative h-8 w-8 overflow-hidden rounded-full border-2 border-white/25"
      style={{ background: value }}
      title="Any colour"
    >
      <input
        type="color"
        aria-label={`${label}, any`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute -inset-2 h-14 w-14 cursor-pointer opacity-0"
      />
      <Plus className="pointer-events-none absolute inset-0 m-auto h-4 w-4 text-white drop-shadow" />
    </label>
  </div>
);

export const Button = ({
  icon: Icon,
  onClick,
  children,
  danger = false,
}: {
  icon?: ComponentType<{ className?: string }>;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`ui-tint-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 text-[15px] leading-tight ${danger ? "text-[#ff9c90]" : "ui-ink"}`}
  >
    {Icon && <Icon className="h-4.5 w-4.5 shrink-0" />}
    {children}
  </button>
);

const field =
  "ui-tint-1 ui-ink h-10 w-full min-w-0 rounded-lg border px-2.5 text-[16px] outline-none focus:border-[var(--ui-line-3)]";

/** Keeps what is typed until Enter or blur, so that every key isn't an undo step. */
export const TextField = ({
  id,
  label,
  value,
  onChange,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => {
    if (draft !== null && draft !== value) onChange(draft);
    setDraft(null);
  };
  return (
    <input
      id={id}
      aria-label={label}
      className={field}
      value={draft ?? value}
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
};

export const NumberField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) => (
  <label className="flex min-w-0 flex-1 flex-col gap-0.5">
    <span className="ui-ink-faint text-[13px] leading-none">{label}</span>
    <TextField
      label={label}
      value={tidy(value)}
      onChange={(t) => {
        const v = Number(t.replace(",", "."));
        if (t.trim() && Number.isFinite(v)) onChange(v);
      }}
    />
  </label>
);

/** "true" and "12" become a boolean and a number, as glTF extras should. */
export const parseValue = (t: string): PropValue =>
  t === "true"
    ? true
    : t === "false"
      ? false
      : t.trim() !== "" && Number.isFinite(Number(t))
        ? Number(t)
        : t;

export const Hint = ({ children, onDone }: { children: ReactNode; onDone?: () => void }) => (
  <div className="flex items-center gap-3 pt-2">
    <p className="ui-ink-muted flex-1 text-[14px] leading-snug">{children}</p>
    {onDone && (
      <button
        type="button"
        onClick={onDone}
        className="ui-tint-1 ui-ink min-h-10 rounded-lg border px-3 text-[15px]"
      >
        Done
      </button>
    )}
  </div>
);
