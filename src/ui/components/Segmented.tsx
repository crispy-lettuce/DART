import ui from '../ui.module.css';

export interface SegmentOption<T> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** A row of mutually exclusive buttons; the chosen one is inverted. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`${ui.segmented} ${className ?? ''}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={ui.segment}
          aria-pressed={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
