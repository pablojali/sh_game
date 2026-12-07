import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Panel.module.css';

interface PanelProps extends HTMLAttributes<HTMLElement> {
  label?: string;
  children: ReactNode;
}

/** Framed industrial panel used to group UI regions. */
export function Panel({ label, children, className, ...rest }: PanelProps) {
  const classes = [styles.panel, className].filter(Boolean).join(' ');
  return (
    <section className={classes} {...rest}>
      {label && <span className={styles.label}>{label}</span>}
      {children}
    </section>
  );
}
