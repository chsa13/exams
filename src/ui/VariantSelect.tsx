import { useCat } from '../exam';

export function useVariants() {
  const cat = useCat();
  return [...new Set(cat.tasks.flatMap((t) => t.variant ? [t.variant] : []))];
}

export function VariantSelect({ value, onChange, empty, label = 'Билет', counts }: {
  value: string;
  onChange: (variant: string) => void;
  empty: string;
  label?: string;
  counts?: (v: string) => number;
}) {
  const variants = useVariants();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {variants.map((v) => <option key={v} value={v}>{v}{counts && ' (' + counts(v) + ')'}</option>)}
    </select>
  );
}
