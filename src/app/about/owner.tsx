import { site } from '@/config/site';

/**
 * The about page's last sections: who runs the site, the licence, and how to get in touch. Each appears only
 * when the owner has set what it states (src/config/site.ts): no placeholders. The contact section is the
 * target of the footer's "Contact" link, so it exists whenever that link does.
 */
export function AboutOwner() {
  return (
    <>
      {site.operatorName ? (
        <>
          <h2 id="who-runs-it">Who runs it</h2>
          <p>
            {site.name} is run by {site.operatorUrl ? <a href={site.operatorUrl}>{site.operatorName}</a> : site.operatorName}.
            {site.repoUrl ? (
              <>
                {' '}
                The <a href={site.repoUrl}>source code</a> is public, with the test questions, the grading rules and the
                change detector.
              </>
            ) : null}
          </p>
        </>
      ) : null}
      {site.dataLicenceUrl ? (
        <>
          <h2 id="licence">Licence</h2>
          <p>
            {site.repoUrl ? 'The source code and the published readings are' : 'The published readings are'} released under{' '}
            <a href={site.dataLicenceUrl}>{site.dataLicenceName ?? 'this licence'}</a>. Its text says who may reuse them and
            how; read it before you do.
          </p>
        </>
      ) : null}
      {site.contactEmail ? (
        <>
          <h2 id="contact">Contact</h2>
          <p>
            Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
          </p>
        </>
      ) : site.issuesUrl ? (
        <>
          <h2 id="contact">Contact</h2>
          <p>
            Questions and reports of a reading that looks wrong can be posted in the project&rsquo;s{' '}
            <a href={site.issuesUrl}>public issue tracker</a>. Anyone can read what is posted there.
          </p>
        </>
      ) : null}
    </>
  );
}
