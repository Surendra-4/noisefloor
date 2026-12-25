import Link from 'next/link';
import { planLimits } from '@/config/monitoring';
import { LinkButton } from '../Button';
import { ArrowRightIcon, BellIcon, KeyIcon, ListCheckIcon, PromptIcon } from '../icons';
import styles from './MonitorsClose.module.css';

/** The page's close: watch your own prompts (private monitors). */
export function MonitorsClose() {
  return (
    <section className="page section" data-scale="display" aria-labelledby="monitors-title" id="monitors">
      <div className={styles.inner}>
        <div>
          <h2 id="monitors-title" className="section-title">
            Watch your own prompts
          </h2>
          <p className="section-intro">
            The public results cover general tests. A private monitor watches the prompts your product actually sends,
            with the same detector, and tells you when the model behind them changes.
          </p>
          <ul className={styles.points}>
            <li>
              <PromptIcon size={20} />
              <span>
                <strong>Your prompts.</strong> Paste in the requests your product depends on.
              </span>
            </li>
            <li>
              <KeyIcon size={20} />
              <span>
                <strong>Your key.</strong> Runs are billed to your own provider API key, stored encrypted.
              </span>
            </li>
            <li>
              <ListCheckIcon size={20} />
              <span>
                <strong>Your checks.</strong> Define what a passing answer looks like, with fixed rules you can read.
              </span>
            </li>
            <li>
              <BellIcon size={20} />
              <span>
                <strong>Your alerts.</strong> Email, Slack or a webhook when a change is flagged on your prompts.
              </span>
            </li>
          </ul>
        </div>

        <div className={styles.action}>
          <LinkButton href="/signup" size="lg" icon={<ArrowRightIcon size={18} />} className={styles.button}>
            Start a private monitor
          </LinkButton>
          <LinkButton href="/docs" variant="secondary" size="lg" className={styles.button}>
            Read the docs
          </LinkButton>
          <p className={styles.terms}>
            Free during the beta: up to {planLimits.monitors} monitors with {planLimits.promptsPerMonitor} prompts each.
          </p>
          <p>
            <Link href="/private-monitors" className="link-standalone">
              What a private monitor does
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
