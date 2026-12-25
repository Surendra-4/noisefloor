import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/PageHeader';
import { MonitorForm } from '@/components/app/monitor-form/MonitorForm';
import { getDb } from '@/db/client';
import { requireUser } from '@/server/auth/current-user';
import { getMonitor } from '@/server/monitors/queries';
import { monitorFormProps } from '../../form-props';

export const metadata: Metadata = { title: 'Edit monitor', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

export default function EditMonitorPage({ params }: PageProps<'/monitors/[id]/edit'>) {
  return (
    <div className="page">
      <EditMonitor params={params} />
    </div>
  );
}

async function EditMonitor({ params }: Pick<PageProps<'/monitors/[id]/edit'>, 'params'>) {
  const { id } = await params;
  const user = await requireUser(`/monitors/${id}/edit`);
  const db = getDb();
  const [m, props] = await Promise.all([getMonitor(db, user.id, id), monitorFormProps(db, user.id)]);
  if (!m) notFound();
  return (
    <>
      <PageHeader
        title={`Edit ${m.name}`}
        breadcrumbs={[
          { href: '/monitors', label: 'Monitors' },
          { href: `/monitors/${m.id}`, label: m.name },
        ]}
        description="Changing the model, provider, system prompt or token cap starts a new baseline. Renaming or reordering prompts keeps their history."
      />
      <MonitorForm
        {...props}
        monitor={{
          id: m.id,
          name: m.name,
          provider: m.provider,
          apiModel: m.apiModel,
          keyId: m.keyId,
          system: m.system,
          maxOutputTokens: m.maxOutputTokens,
          samplesPerPrompt: m.samplesPerPrompt,
          schedule: m.schedule,
          sensitivity: m.sensitivity,
          prompts: m.prompts.map(({ id, name, prompt, checks }) => ({ id, name, prompt, checks })),
        }}
      />
    </>
  );
}
