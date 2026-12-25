import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { formatPlural } from '@/components/format';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { Callout } from '@/components/Callout';
import { CheckIcon } from '@/components/icons';
import { Confirm } from '@/components/app/Confirm';
import { planLimits } from '@/config/monitoring';
import { PROVIDERS } from '@/core/providers/registry';
import { getDb } from '@/db/client';
import { deleteChannel, deleteProviderKey } from '@/server/accounts/actions';
import { listChannels } from '@/server/accounts/channels';
import { keyProviders, listProviderKeys } from '@/server/accounts/keys';
import { logOut } from '@/server/auth/actions';
import { requireUser } from '@/server/auth/current-user';
import { PASSWORD_MIN } from '@/server/auth/password';
import { isEmailConfigured } from '@/server/email';
import { getMonitor, listMonitors } from '@/server/monitors/queries';
import { ChannelForm } from './ChannelForm';
import { KeyForm } from './KeyForm';
import { ChangePasswordForm, DeleteAccountForm, ResendVerification } from './PasswordForms';
import { TestAlert } from './TestAlert';
import styles from './account.module.css';

export const metadata: Metadata = { title: 'Account', robots: { index: false } };

/*
 * Rendered per request with no Suspense fallback in front of the content, so the forms are in the
 * HTML itself and work without JavaScript (a streamed Suspense boundary is swapped in by script).
 * `instant = false` is the documented opt-out for a route with no useful static shell. The response
 * still starts with 200 once the shell is sent: a redirect or not-found raised here is streamed
 * (with noindex), and the signed-out 307 for /monitors and /account comes from src/proxy.ts.
 */
export const instant = false;

const CHANNEL_KINDS = { email: 'Email', slack: 'Slack', webhook: 'Webhook' } as const;

export default function AccountPage() {
  return (
    <div className="page">
      <PageHeader
        title="Account"
        description="Your email address, provider keys, alert channels and password."
        actions={
          <form action={logOut}>
            <Button type="submit" variant="secondary">
              Sign out
            </Button>
          </form>
        }
      />
      <AccountSections />
    </div>
  );
}

async function AccountSections() {
  const user = await requireUser('/account');
  const db = getDb();
  const [keys, channels, monitors] = await Promise.all([listProviderKeys(db, user.id), listChannels(db, user.id), listMonitors(db, user.id)]);
  // Key summaries carry only a count; the monitors' own records say which key each one uses.
  const details = await Promise.all(monitors.map((m) => getMonitor(db, user.id, m.id)));
  const usedBy = (keyId: string) => details.filter((d) => d?.keyId === keyId).map((d) => d!.name);
  const emailOn = isEmailConfigured();
  const emailUnavailable = !emailOn
    ? 'Unavailable: this installation has no email service set up.'
    : !user.emailVerified
      ? 'Confirm your email address first.'
      : null;

  return (
    <div>
      <Section id="email" title="Email" intro="Where we reach you about your account.">
        <p className={styles.email}>
          <span className={styles.address}>{user.email}</span>
          {user.emailVerified ? (
            <Badge tone="ok" size="md" icon={<CheckIcon size={12} />}>
              Confirmed
            </Badge>
          ) : (
            <Badge tone="neutral" size="md" icon={<PendingShape />}>
              Not confirmed
            </Badge>
          )}
        </p>
        {user.emailVerified ? (
          <p className={styles.text}>Alerts and password-reset links can be sent to this address.</p>
        ) : emailOn ? (
          <>
            <p className={styles.text}>
              Confirming your address lets you receive alerts by email and reset your password if you forget it.
            </p>
            <ResendVerification email={user.email} />
          </>
        ) : (
          <p className={styles.text}>
            This installation has no email service set up, so addresses cannot be confirmed. Monitors still run, and alerts can
            go to Slack or a webhook.
          </p>
        )}
      </Section>

      <Section
        id="keys"
        title="Provider keys"
        intro={`Monitors call the model on your own key. Up to ${planLimits.providerKeys} keys.`}
      >
        {keys.length > 0 ? (
          <ul className={styles.list} aria-label="Saved keys">
            {keys.map((k) => {
              const names = usedBy(k.id);
              return (
                <li key={k.id} className={styles.item}>
                  <div className={styles.itemText}>
                    <span className={styles.itemTitle}>{k.label}</span>
                    <span className={styles.itemMeta}>
                      {PROVIDERS[k.provider]?.label ?? k.provider} · ends in <code className={styles.last4}>{k.last4}</code>
                    </span>
                    <span className={styles.itemMeta}>{names.length > 0 ? `Used by ${names.join(', ')}` : 'Not used by any monitor'}</span>
                  </div>
                  <div className={styles.itemActions}>
                    <Confirm
                      trigger="Delete"
                      triggerLabel={`Delete ${k.label}`}
                      align="end"
                      confirmLabel="Delete key"
                      action={deleteProviderKey}
                      fields={{ id: k.id }}
                    >
                      <p>
                        Delete “{k.label}”? It is removed from this server at once.
                        {names.length > 0 ? ` First switch ${names.join(', ')} to another key; a key in use cannot be deleted.` : ''}
                      </p>
                    </Confirm>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState inline title="No keys yet">
            Add one below to create your first monitor.
          </EmptyState>
        )}
        <div className={styles.subsection}>
          <div className={styles.subhead}>
            <h3 className="section-subtitle">Add provider key</h3>
            <p className={styles.text}>
              Keys are encrypted before they are stored and are used only to run your own monitors; after saving, only the last 4
              characters are ever shown.
            </p>
          </div>
          {keys.length < planLimits.providerKeys ? (
            <KeyForm providers={keyProviders.map(({ id, label, keysUrl }) => ({ id, label, keysUrl }))} />
          ) : (
            <Callout variant="caution" word="Limit reached" size="sm" as="div">
              <p>You have {planLimits.providerKeys} keys, the most this plan allows. Delete one to add another.</p>
            </Callout>
          )}
        </div>
      </Section>

      <Section
        id="alerts"
        title="Alert channels"
        intro={`Where alerts go when a monitor flags a change or keeps failing. Every channel gets every alert. Up to ${planLimits.alertChannels}.`}
      >
        {channels.length > 0 ? (
          <ul className={styles.list} aria-label="Alert channels">
            {channels.map((c) => (
              <li key={c.id} className={styles.item}>
                <div className={styles.itemText}>
                  <span className={styles.itemTitle}>{c.label}</span>
                  <span className={styles.itemMeta}>
                    {CHANNEL_KINDS[c.kind]} · {c.destination}
                  </span>
                </div>
                <div className={styles.itemActions}>
                  <TestAlert id={c.id} destination={c.destination} />
                  <Confirm
                    trigger="Delete"
                    triggerLabel={`Delete ${c.label}`}
                    align="end"
                    confirmLabel="Delete channel"
                    action={deleteChannel}
                    fields={{ id: c.id }}
                  >
                    <p>Delete “{c.label}”? Alerts stop going there at once.</p>
                  </Confirm>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState inline title="No channels yet">
            Until you add one, changes show only on your monitor pages.
          </EmptyState>
        )}
        <div className={styles.subsection}>
          <h3 className="section-subtitle">Add channel</h3>
          {channels.length < planLimits.alertChannels ? (
            <ChannelForm email={user.email} emailUnavailable={emailUnavailable} />
          ) : (
            <Callout variant="caution" word="Limit reached" size="sm" as="div">
              <p>You have {planLimits.alertChannels} channels, the most this plan allows. Delete one to add another.</p>
            </Callout>
          )}
        </div>
      </Section>

      <Section id="password" title="Password" intro="Changing it signs you out everywhere else.">
        <ChangePasswordForm email={user.email} passwordMin={PASSWORD_MIN} />
      </Section>

      <Section id="delete" title="Delete account" intro="Permanent. There is no undo and no backup to restore from.">
        <Callout variant="changed" word="Warning" size="sm" as="div">
          <p>
            Deletes your account and everything in it: {formatPlural(monitors.length, 'monitor')} with all their runs, results and
            history, {formatPlural(keys.length, 'saved key')} and {formatPlural(channels.length, 'alert channel')}. Scheduled runs stop at
            once.
            {monitors.length > 0 ? (
              <>
                {' '}
                To keep a monitor’s setup, copy its prompts from its page under <Link href="/monitors">Monitors</Link> first.
              </>
            ) : null}
          </p>
        </Callout>
        <DeleteAccountForm />
      </Section>
    </div>
  );
}

/** One setting: the shared Panel, its heading and intro on the left from 896px, the controls on the right. */
function Section({ id, title, intro, children }: { id: string; title: string; intro: string; children: ReactNode }) {
  return (
    <Panel as="section" id={id} className={`section ${styles.section}`} aria-labelledby={`${id}-heading`}>
      <div className={styles.sectionHead}>
        <h2 id={`${id}-heading`} className="section-title">
          {title}
        </h2>
        <p className="section-intro">{intro}</p>
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </Panel>
  );
}

/** "Not confirmed": a dashed ring, the site's shape for "not yet" (12px, the badge's icon size). */
function PendingShape() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.4 1.6" />
    </svg>
  );
}
