/* globals describe */
const { expect, test } = require('@oclif/test');

describe('push command', () => {
  test
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--fake'])
    .it('extracts simple phrases', (ctx) => {
      expect(ctx.stdout).to.contain('Processed 1 file(s) and found 8 translatable phrases');
      expect(ctx.stdout).to.contain('Content detected in 1 file(s)');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--fake', '-v', '--key-generator=hash'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('f2138b2131e064313c369b20006549df: Text 1');
      expect(ctx.stdout).to.contain('5d47152bcd597dd6adbff4884374aaad: Text 2');
      expect(ctx.stdout).to.contain('3cd62915590816fdbf53852e44ee675a: Text 3');
      expect(ctx.stdout).to.contain('33f5afa925f1464280d72d6d9086057c: Text 4');
      expect(ctx.stdout).to.contain('occurrences: ["test/fixtures/simple.js"]');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--fake', '-v'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('Text 1');
      expect(ctx.stdout).to.contain('Text 2');
      expect(ctx.stdout).to.contain('Text 3');
      expect(ctx.stdout).to.contain('Text 4');
      expect(ctx.stdout).to.contain('occurrences: ["test/fixtures/simple.js"]');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/', '--fake', '-v', '--key-generator=hash'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('f2138b2131e064313c369b20006549df: Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/', '--fake', '-v'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/*.js', '--fake', '-v', '--key-generator=hash'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('f2138b2131e064313c369b20006549df: Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/*.js', '--fake', '-v'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/*.foo', '--fake', '-v', '--key-generator=hash'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.not.contain('f2138b2131e064313c369b20006549df: Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/*.foo', '--fake', '-v'])
    .it('outputs strings on verbose mode', (ctx) => {
      expect(ctx.stdout).to.not.contain('Text 1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/tags.js', '--fake', '-v', '--append-tags=custom'])
    .it('append tags', (ctx) => {
      expect(ctx.stdout).to.contain('tags: ["tag1","tag2","custom"]');
      expect(ctx.stdout).to.contain('tags: ["tag2","tag3","custom"]');
      expect(ctx.stdout).to.contain('tags: ["custom"]');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/tags.js', '--fake', '-v', '--with-tags-only=tag1'])
    .it('filters-in tags', (ctx) => {
      expect(ctx.stdout).to.not.contain('tag3');
      expect(ctx.stdout).to.contain('tag1');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/tags.js', '--fake', '-v', '--without-tags-only=tag1'])
    .it('filters-out tags', (ctx) => {
      expect(ctx.stdout).to.contain('tag2');
      expect(ctx.stdout).to.contain('tag3');
      expect(ctx.stdout).to.not.contain('tag1');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(200, {
        data: {
          id: '1',
          links: {
            job: '/jobs/content/1',
          },
        },
      }))
    .nock('https://cds.svc.transifex.net', (api) => api
      .get('/jobs/content/1')
      .reply(200, {
        data: {
          details: {
            created: 2,
            updated: 2,
            skipped: 0,
            deleted: 0,
            failed: 0,
          },
          errors: [],
          status: 'completed',
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--secret=s', '--token=t'])
    .it('pushes content', (ctx) => {
      expect(ctx.stdout).to.contain('Created strings: 2');
      expect(ctx.stdout).to.contain('Updated strings: 2');
      expect(ctx.stdout).to.not.contain('metadata only');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(200, { data: { id: '1', links: { job: '/jobs/content/1' } } }))
    .nock('https://cds.svc.transifex.net', (api) => api
      .get('/jobs/content/1')
      .reply(200, {
        data: {
          details: {
            created: 0,
            updated: 4,
            updated_source: 1,
            updated_metadata: 3,
            skipped: 0,
            deleted: 0,
            failed: 0,
          },
          errors: [],
          status: 'completed',
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--secret=s', '--token=t'])
    .it('reports source and metadata-only updates', (ctx) => {
      expect(ctx.stdout).to.contain('Updated strings: 4 (source: 1, metadata only: 3)');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(200, { data: { id: '1', links: { job: '/jobs/content/1' } } }))
    .nock('https://cds.svc.transifex.net', (api) => api
      .get('/jobs/content/1')
      .reply(200, {
        data: {
          details: {
            created: 0,
            updated: 2,
            updated_source: 1,
            updated_metadata: 1,
            skipped: 0,
            deleted: 0,
            failed: 0,
            verbose: {
              created: [],
              updated: [
                {
                  key: 'Text 1', string: 'Text 1', occurrences: [], context: [], changes: ['strings'],
                },
                {
                  key: 'Text 2', string: 'Text 2', occurrences: [], context: [], changes: ['occurrences'],
                },
              ],
              deleted: [],
              skipped: [],
              failed: [],
            },
          },
          errors: [],
          status: 'completed',
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '-v', '--secret=s', '--token=t'])
    .it('lists what changed for each updated string in verbose mode', (ctx) => {
      expect(ctx.stdout).to.contain('Updated strings: 2 (source: 1, metadata only: 1)');
      expect(ctx.stdout).to.contain('changes: source');
      expect(ctx.stdout).to.contain('changes: occurrences');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(200, {
        data: {
          id: '1',
          links: {
            job: '/jobs/content/1',
          },
        },
      }))
    .nock('https://cds.svc.transifex.net', (api) => api
      .get('/jobs/content/1')
      .reply(200, {
        data: {
          details: {
            created: 2,
            updated: 2,
            skipped: 0,
            deleted: 0,
            failed: 0,
          },
          errors: [],
          status: 'completed',
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--dry-run', '--secret=s', '--token=t'])
    .it('pushes conten with dry-run', (ctx) => {
      expect(ctx.stdout).to.contain('Created strings: 2');
      expect(ctx.stdout).to.contain('Updated strings: 2');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content', (body) => body.meta.force_source_update === true)
      .reply(200, {
        data: {
          id: '1',
          links: {
            job: '/jobs/content/1',
          },
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--force-source-update', '--no-wait', '--secret=s', '--token=t'])
    .it('pushes content with force-source-update', (ctx) => {
      expect(ctx.stdout).to.contain('Queued');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content', (body) => body.meta.force_source_update === false)
      .reply(200, {
        data: {
          id: '1',
          links: {
            job: '/jobs/content/1',
          },
        },
      }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--no-wait', '--secret=s', '--token=t'])
    .it('does not force source update by default', (ctx) => {
      expect(ctx.stdout).to.contain('Queued');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(403))
    .stdout()
    .stderr()
    .command(['push', 'test/fixtures/simple.js', '--secret=s', '--token=t'])
    .exit(2)
    .it('handles push error', (ctx) => {
      expect(ctx.stdout).to.contain('Uploading content to Transifex... Failed');
    });

  test
    .env({ TRANSIFEX_TOKEN: '', TRANSIFEX_SECRET: '' })
    .stdout()
    .command(['push', 'test/fixtures/simple.js'])
    .exit(1)
    .it('exits with code 1 when credentials are missing', (ctx) => {
      expect(ctx.stdout).to.contain('Cannot push content, credentials are missing.');
    });

  test
    .stdout()
    .command(['push', 'test/fixtures/nonexistent.js'])
    .it('exits with code 0 when there is nothing to upload', (ctx) => {
      expect(ctx.stdout).to.contain('Nothing to upload.');
    });

  test
    .nock('https://cds.svc.transifex.net', (api) => api
      .post('/content')
      .reply(200, { data: { id: '1', links: { job: '/jobs/content/1' } } }))
    .nock('https://cds.svc.transifex.net', (api) => api
      .get('/jobs/content/1')
      .reply(200, { data: { errors: [{ detail: 'boom' }], status: 'failed' } }))
    .stdout()
    .command(['push', 'test/fixtures/simple.js', '--secret=s', '--token=t'])
    .exit(1)
    .it('exits with code 1 when the push job fails', (ctx) => {
      expect(ctx.stdout).to.contain('Uploading content to Transifex... Failed');
      expect(ctx.stdout).to.contain('boom');
    });
});
