import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { Callout } from '@/components/Callout';
import { MonitorForm } from '@/components/app/monitor-form/MonitorForm';
import styles from '@/components/app/monitor-form/MonitorForm.module.css';
import { planLimits } from '@/config/monitoring';
import { getDb } from '@/db/client';
import { requireUser } from '@/server/auth/current-user';
import { listMonitors } from '@/server/monitors/queries';
import { monitorFormProps } from '../form-props';

export const metadata: Metadata = { title: 'New monitor', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default function NewMonitorPage() {
  return (
    <div className="page">
      <PageHeader
        title="New monitor"
        breadcrumbs={[{ href: '/monitors', label: 'Monitors' }]}
        description="Choose the model, write the prompts your product depends on with checks for each reply, and pick how often to run them."
      />
      <NewMonitor />
    </div>
  );
}

async function NewMonitor() {
  const user = await requireUser('/monitors/new');
  const db = getDb();
  const [monitors, props] = await Promise.all([listMonitors(db, user.id), monitorFormProps(db, user.id)]);
  if (monitors.length >= planLimits.monitors) {
    return (
      <div className={styles.limit}>
        <Callout variant="caution" word="Limit reached" size="sm" as="div">
          <p>
            You have {planLimits.monitors} monitors, the most the free beta plan allows. Delete one you no longer need from{' '}
            <Link href="/monitors">your monitors</Link>, then come back to add this one.
          </p>
        </Callout>
      </div>
    );
  }
  return <MonitorForm {...props} />;
}
