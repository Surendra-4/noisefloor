import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Callout } from '@/components/Callout';
import { EmptyState } from '@/components/EmptyState';
import { formatDay, formatPlural } from '@/components/format';
import { CheckIcon, CodeIcon, HashIcon, KeyIcon, MailIcon } from '@/components/icons';
import { Item, ItemList, ItemMeta } from '@/components/ItemList';
import { Meter } from '@/components/Meter';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelBody, PanelFoot, PanelHead } from '@/components/Panel';
import { Confirm } from '@/components/app/Confirm';
import { Contents, type TocEntry } from '@/components/read/ReadPage';
import { OpenOnHash } from '@/components/read/OpenOnHash';
import { planLimits } from '@/config/monitoring';
import { PROVIDERS } from '@/core/providers/registry';
import { getDb } from '@/db/client';
import { deleteChannel, deleteProviderKey } from '@/server/accounts/actions';
import { listChannels } from '@/server/accounts/channels';
import { keyProviders, listProviderKeys } from '@/server/accounts/keys';
import { getAccountCreatedAt } from '@/server/accounts/profile';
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
const CHANNEL_ICONS = { email: MailIcon, slack: HashIcon, webhook: CodeIcon } as const;

const SECTIONS: TocEntry[] = [
  { id: 'signin', label: 'Sign-in' },
  { id: 'keys', label: 'Provider keys' },
  { id: 'alerts', label: 'Alert channels' },
  { id: 'delete', label: 'Delete account' },
];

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
      <AccountSettings />
      {/* /account#password opens the change-password form it points at. */}
      <OpenOnHash />
    </div>
  );
}

async function AccountSettings() {
  const user = await requireUser('/account');
  const db = getDb();
  const [keys, channels, monitors, createdAt] = await Promise.all([
    listProviderKeys(db, user.id),
    listChannels(db, user.id),
    listMonitors(db, user.id),
    getAccountCreatedAt(db, user.id),
  ]);
  // Key summaries carry only a count; the monitors' own records say which key each one uses.
  const details = await Promise.all(monitors.map((m) => getMonitor(db, user.id, m.id)));
  const usedBy = (keyId: string) => details.flatMap((d) => (d?.keyId === keyId ? [{ id: d.id, name: d.name }] : []));
  const emailOn = isEmailConfigured();
  const emailUnavailable = !emailOn
    ? 'Unavailable: this installation has no email service set up.'
    : !user.emailVerified
      ? 'Confirm your email address first.'
      : null;
  // Only one add form opens by itself: a new account starts with the key it needs before anything else.
  const keyFormOpen = keys.length === 0;
  const monitorWords = `${monitors.length} of ${formatPlural(planLimits.monitors, 'monitor')}`;

  return (
    <div className={styles.layout}>
      <aside className={styles.aside} aria-label="Account summary">
        <div className={styles.identity}>
          <span className={styles.monogram} aria-hidden="true">
            {Array.from(user.email)[0]?.toLocaleUpperCase()}
          </span>
          <div className={styles.who}>
            <p className={styles.address}>
              <Email address={user.email} />
            </p>
            {createdAt ? <p className={styles.since}>Member since {formatDay(createdAt)}</p> : null}
          </div>
        </div>
        <div className={styles.contents}>
          <p className={styles.asideTitle} aria-hidden="true">
            On this page
          </p>
          <Contents entries={SECTIONS} />
        </div>
        <div className={styles.plan}>
          <p className={styles.asideTitle}>Free beta plan</p>
          <Meter value={monitors.length} max={planLimits.monitors} label={`${monitorWords} used`}>
            {monitorWords}
          </Meter>
          <ul className={styles.planLinks}>
            <li>
              <Link href="/monitors" className="link-standalone">
                Your monitors
              </Link>
            </li>
            <li>
              <Link href="/pricing" className="link-standalone">
                Plan limits
              </Link>
            </li>
          </ul>
        </div>
      </aside>

      <div className={styles.panels}>
        <Panel as="section" flush id="signin" className={styles.panel} aria-labelledby="signin-heading">
          <PanelHead title="Sign-in" titleId="signin-heading" intro="The email address and password you sign in with." />
          <ItemList label="Sign-in details">
            <Item
              id="email"
              icon={<MailIcon />}
              title={<Email address={user.email} />}
              tag={
                user.emailVerified ? (
                  <Badge tone="ok" size="sm" icon={<CheckIcon size={12} />}>
                    Confirmed
                  </Badge>
                ) : (
                  <Badge tone="neutral" size="sm" icon={<PendingShape />}>
                    Not confirmed
                  </Badge>
                )
              }
              actions={emailOn && !user.emailVerified ? <ResendVerification email={user.email} /> : undefined}
            >
              <ItemMeta>
                {user.emailVerified
                  ? 'Alerts and password-reset links can be sent to this address.'
                  : emailOn
                    ? 'Confirming your address lets you receive alerts by email and reset your password if you forget it.'
                    : 'This installation has no email service set up, so addresses cannot be confirmed. Monitors still run, and alerts can go to Slack or a webhook.'}
              </ItemMeta>
            </Item>
          </ItemList>
          <ChangePasswordForm email={user.email} passwordMin={PASSWORD_MIN} />
        </Panel>

        <Panel as="section" flush id="keys" className={styles.panel} aria-labelledby="keys-heading">
          <PanelHead
            title="Provider keys"
            titleId="keys-heading"
            intro="Monitors call the model on your own key."
            aside={
              <Meter
                value={keys.length}
                max={planLimits.providerKeys}
                label={`${keys.length} of ${formatPlural(planLimits.providerKeys, 'provider key')} saved`}
              />
            }
          />
          {keys.length > 0 ? (
            <ItemList label="Saved keys">
              {keys.map((k) => {
                const using = usedBy(k.id);
                const names = using.map((m) => m.name);
                return (
                  <Item
                    key={k.id}
                    icon={<KeyIcon />}
                    title={k.label}
                    actions={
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
                    }
                  >
                    <ItemMeta>
                      {PROVIDERS[k.provider]?.label ?? k.provider} · ends in <code>{k.last4}</code>
                    </ItemMeta>
                    <ItemMeta>
                      {using.length > 0 ? (
                        <>
                          Used by{' '}
                          {using.map((m, i) => (
                            <Fragment key={m.id}>
                              {i > 0 ? ', ' : null}
                              <Link href={`/monitors/${m.id}`}>{m.name}</Link>
                            </Fragment>
                          ))}
                        </>
                      ) : (
                        'Not used by any monitor'
                      )}
                    </ItemMeta>
                  </Item>
                );
              })}
            </ItemList>
          ) : (
            <PanelBody>
              <EmptyState inline title="No keys yet">
                Add one to create your first monitor.
              </EmptyState>
            </PanelBody>
          )}
          {keys.length < planLimits.providerKeys ? (
            <KeyForm providers={keyProviders.map(({ id, label, keysUrl }) => ({ id, label, keysUrl }))} startOpen={keyFormOpen} />
          ) : (
            <PanelBody>
              <Callout variant="caution" word="Limit reached" size="sm" as="div">
                <p>You have {planLimits.providerKeys} keys, the most this plan allows. Delete one to add another.</p>
              </Callout>
            </PanelBody>
          )}
          <PanelFoot note="Keys are encrypted before they are stored and are used only to run your own monitors. After saving, only the last 4 characters are ever shown." />
        </Panel>

        <Panel as="section" flush id="alerts" className={styles.panel} aria-labelledby="alerts-heading">
          <PanelHead
            title="Alert channels"
            titleId="alerts-heading"
            intro="Where alerts go when a monitor flags a change or keeps failing. Every channel gets every alert."
            aside={
              <Meter
                value={channels.length}
                max={planLimits.alertChannels}
                label={`${channels.length} of ${formatPlural(planLimits.alertChannels, 'alert channel')} saved`}
              />
            }
          />
          {channels.length > 0 ? (
            <ItemList label="Alert channels">
              {channels.map((c) => {
                const KindIcon = CHANNEL_ICONS[c.kind];
                return (
                  <Item
                    key={c.id}
                    icon={<KindIcon />}
                    title={c.label}
                    actions={
                      <>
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
                      </>
                    }
                  >
                    <ItemMeta>
                      {CHANNEL_KINDS[c.kind]} · {c.destination}
                    </ItemMeta>
                  </Item>
                );
              })}
            </ItemList>
          ) : (
            <PanelBody>
              <EmptyState inline title="No channels yet">
                Until you add one, changes show only on your monitor pages.
              </EmptyState>
            </PanelBody>
          )}
          {channels.length < planLimits.alertChannels ? (
            <ChannelForm email={user.email} emailUnavailable={emailUnavailable} startOpen={channels.length === 0 && !keyFormOpen} />
          ) : (
            <PanelBody>
              <Callout variant="caution" word="Limit reached" size="sm" as="div">
                <p>You have {planLimits.alertChannels} channels, the most this plan allows. Delete one to add another.</p>
              </Callout>
            </PanelBody>
          )}
        </Panel>

        <Panel as="section" flush id="delete" className={styles.panel} aria-labelledby="delete-heading">
          <PanelHead title="Delete account" titleId="delete-heading" intro="Permanent. There is no undo and no backup to restore from." />
          <PanelBody>
            <Callout variant="changed" word="Warning" size="sm" as="div">
              <p>
                Deletes your account and everything in it: {formatPlural(monitors.length, 'monitor')} with all their runs, results and
                history, {formatPlural(keys.length, 'saved key')} and {formatPlural(channels.length, 'alert channel')}. Scheduled runs stop
                at once.
                {monitors.length > 0 ? (
                  <>
                    {' '}
                    To keep a monitor’s setup, copy its prompts from its page under <Link href="/monitors">Monitors</Link> first.
                  </>
                ) : null}
              </p>
            </Callout>
          </PanelBody>
          <PanelFoot note="Your password is asked for before anything is deleted.">
            <DeleteAccountForm />
          </PanelFoot>
        </Panel>
      </div>
    </div>
  );
}

/** An email address that, when it must wrap, wraps after the @ rather than inside a word. */
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf('@');
  if (at <= 0) return address;
  return (
    <>
      {address.slice(0, at + 1)}
      <wbr />
      {address.slice(at + 1)}
    </>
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
