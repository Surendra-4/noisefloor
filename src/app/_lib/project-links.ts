/** What the site needs to know about its repository and licence; `site` in src/config/site.ts satisfies this. */
export interface ProjectFacts {
  repoUrl: string | null;
  dataLicenceUrl: string | null;
  dataLicenceName: string | null;
}

/** The lines of llms.txt's "Project" section: the public repository and the licence, each only when set. */
export function projectLinks({ repoUrl, dataLicenceUrl, dataLicenceName }: ProjectFacts): string[] {
  return [
    repoUrl ? `- [Source code](${repoUrl}): the test questions, the grading rules, the change detector and this site` : null,
    dataLicenceUrl
      ? `- [Licence](${dataLicenceUrl}): ${dataLicenceName ?? 'the licence'} of ${repoUrl ? 'the code and the published readings' : 'the published readings'}; it says who may reuse them and how`
      : null,
  ].filter((line): line is string => line !== null);
}
