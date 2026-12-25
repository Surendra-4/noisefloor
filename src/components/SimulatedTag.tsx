import styles from './SimulatedTag.module.css';

/** Marks data from a simulated model (provider `mock`). Required wherever such data is shown. */
export function SimulatedTag() {
  return <span className={styles.tag}>Simulated</span>;
}
