import { describe, expect, it } from 'vitest';
import { projectLinks } from './project-links';

describe('projectLinks', () => {
  it('is empty when neither the repository nor the licence is set', () => {
    expect(projectLinks({ repoUrl: null, dataLicenceUrl: null, dataLicenceName: null })).toEqual([]);
  });

  it('lists the repository and the named licence of the code and the readings', () => {
    const lines = projectLinks({ repoUrl: 'https://example.com/project', dataLicenceUrl: 'https://example.com/licence', dataLicenceName: 'Example Licence 1.0' });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('[Source code](https://example.com/project)');
    expect(lines[1]).toBe('- [Licence](https://example.com/licence): Example Licence 1.0 of the code and the published readings; it says who may reuse them and how');
  });

  it('speaks of the readings alone when there is no repository, and of "the licence" when it has no name', () => {
    expect(projectLinks({ repoUrl: null, dataLicenceUrl: 'https://example.com/licence', dataLicenceName: null })).toEqual([
      '- [Licence](https://example.com/licence): the licence of the published readings; it says who may reuse them and how',
    ]);
  });
});
