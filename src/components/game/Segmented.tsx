import { Icon, type IconName } from '@/components/icons/Icon';
import styles from './Segmented.module.css';

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  icon?: IconName;
}

/** A row of mutually exclusive options (radio group) with an inline label. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  icon,
}: SegmentedProps<T>) {
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend className={styles.legend}>
        {icon && <Icon name={icon} size={14} />}
        {label}
      </legend>
      <div className={styles.options}>
        {options.map((option) => (
          <label
            key={String(option.value)}
            className={styles.option}
            data-active={option.value === value}
          >
            <input
              type="radio"
              name={label}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
