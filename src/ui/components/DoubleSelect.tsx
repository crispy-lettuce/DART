import type { NumberSegment } from '../../engine';
import ui from '../ui.module.css';

export type PreferredDouble = NumberSegment | 25 | undefined;

const OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'No preference' },
  ...Array.from({ length: 20 }, (_, i) => ({ value: String(20 - i), label: `D${20 - i}` })),
  { value: '25', label: 'Bull' },
];

export function DoubleSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: PreferredDouble;
  onChange: (v: PreferredDouble) => void;
}) {
  return (
    <select
      id={id}
      className={ui.select}
      value={value === undefined ? '' : String(value)}
      onChange={(e) => onChange(e.target.value === '' ? undefined : (Number(e.target.value) as PreferredDouble))}
    >
      {OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function doubleLabel(d: PreferredDouble): string {
  if (d === undefined) return '';
  return d === 25 ? 'Bull' : `D${d}`;
}
