/* eslint-disable no-await-in-loop */
/* eslint no-shadow: 0 */

require('@colors/colors');
const fs = require('fs');
const path = require('path');
const _ = require('lodash');
const { Command, Flags } = require('@oclif/core');
const { glob } = require('glob');
const { CliUx } = require('@oclif/core');
const { extractPhrases } = require('../api/extract');
const { uploadPhrases, pollJob } = require('../api/upload');
const { mergePayload } = require('../api/merge');
const { stringToArray, normalizeArray } = require('../api/utils');

/**
 * Test if path is folder
 *
 * @param {String} path
 * @returns {Boolean}
 */
function isFolder(path) {
  try {
    const stat = fs.lstatSync(path);
    return stat.isDirectory();
  } catch (error) {
    return false;
  }
}

class PushCommand extends Command {
  async run() {
    const { args, flags } = await this.parse(PushCommand);
    const pwd = path.resolve(process.cwd());
    let filePattern = path.isAbsolute(args.pattern)
      ? args.pattern
      : path.join(pwd, args.pattern);

    if (isFolder(filePattern)) {
      filePattern = path.join(filePattern, PushCommand.args[0].default);
    }
    filePattern = filePattern.replace(/\\/g, '/');

    const appendTags = stringToArray(flags['append-tags']);
    const filterWithTags = stringToArray(flags['with-tags-only']);
    const filterWithoutTags = stringToArray(flags['without-tags-only']);
    const useHashedKeys = flags['key-generator'] === 'hash';

    this.log('Parsing all files to detect translatable content...');

    // glob v9+ returns a promise and no longer sorts results by default;
    // sort to keep the pushed payload deterministic across machines/runs.
    const allFiles = (await glob(filePattern)).sort();

    let emptyFiles = 0;
    const errorFiles = [];
    const payload = {};
    const tree = {};

    const bar = CliUx.ux.progress({
      format: '⸨{bar}⸩ {value}/{total} {file}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '⠂',
      stream: process.stdout,
    });
    bar.start(allFiles.length, 0);

    const extractOptions = {
      appendTags,
      filterWithTags,
      filterWithoutTags,
      useHashedKeys,
      parser: flags.parser,
    };

    _.each(allFiles, (file) => {
      const relativeFile = path.relative(pwd, file);
      bar.increment({ file: relativeFile.gray });
      try {
        const data = extractPhrases(file, relativeFile, extractOptions);
        tree[relativeFile] = data;
        if (_.isEmpty(data)) {
          emptyFiles += 1;
        } else {
          mergePayload(payload, data);
        }
      } catch (error) {
        errorFiles.push({
          file: relativeFile,
          error,
        });
      }
    });

    bar.stop();

    this.log([
      `${'✓'.green} Processed ${allFiles.length.toString().green} file(s) and found`,
      `${_.keys(payload).length.toString().green} translatable phrases.`,
    ].join(' '));

    this.log(`${'✓'.green} Content detected in ${(allFiles.length - emptyFiles).toString().green} file(s).`);

    if (flags.verbose) {
      _.each(tree, (data, file) => {
        if (_.isEmpty(data)) return;
        this.log(file.green);
        _.each(data, (value, key) => {
          if (key !== value.string) {
            this.log(`  └─ ${key}: ${value.string.underline}`);
          } else {
            this.log(`  └─ ${value.string.underline}`);
          }
          _.each(value.meta, (meta, metaKey) => {
            if ((_.isObject(meta) || _.isArray(meta)) && _.isEmpty(meta)) {
              return;
            }
            this.log(`    └─ ${metaKey}: ${JSON.stringify(meta)}`.gray);
          });
        });
      });
    }

    if (errorFiles.length) {
      this.log(`⚠ Failed to process ${errorFiles.length} file(s).`.yellow);
      if (flags.verbose) {
        _.each(errorFiles, ({ file, error }) => {
          this.log(`${'✘'.red} ${file}`);
          if (flags.verbose) {
            this.log(error.toString().red);
          }
        });
      }
    }

    if (!flags.fake) {
      if (_.isEmpty(payload)) {
        this.log('⚠ Nothing to upload.'.yellow);
        return;
      }

      let cdsHost = process.env.TRANSIFEX_CDS_HOST || 'https://cds.svc.transifex.net';
      let projectToken = process.env.TRANSIFEX_TOKEN;
      let projectSecret = process.env.TRANSIFEX_SECRET;

      if (flags.token) projectToken = flags.token;
      if (flags.secret) projectSecret = flags.secret;
      if (flags['cds-host']) cdsHost = flags['cds-host'];

      if (!projectToken || !projectSecret) {
        this.log(`${'✘'.red} Cannot push content, credentials are missing.`);
        this.log('Tip: Set TRANSIFEX_TOKEN and TRANSIFEX_SECRET environment variables'.yellow);
        this.exit(1);
      }

      const uploadMessage = flags['dry-run']
        ? 'Uploading content to Transifex (dry run, no changes will be applied)'
        : 'Uploading content to Transifex';

      this.log('');

      // Split of updated strings into source and metadata-only updates,
      // when the server reports it
      const updatedBreakdown = (report) => {
        if (!_.isNumber(report.updated_source)
          || !_.isNumber(report.updated_metadata)) return '';
        return ` (source: ${report.updated_source}, `
          + `metadata only: ${report.updated_metadata})`;
      };

      /**
       * Print detailed verbose output for a group of items
       *
       * @param {String} label - Label for the group
       * @param {Array} items - Items to display
       * @param {String} groupColor - Color for the group label
       * @param {String} suffix - Text appended to the item count
       */
      const printVerboseGroup = (label, items, groupColor = 'white', suffix = '') => {
        const arr = normalizeArray(items);
        if (!arr.length) return;
        this.log(`  ${label}: ${arr.length}${suffix}`[groupColor]);
        arr.forEach((item) => {
          const {
            key = '',
            string = '',
            context = [],
            occurrences = [],
            changes = [],
          } = item;
          if (string) {
            if (key !== string) {
              this.log(`    └─ ${key}: ${string.underline}`);
            } else {
              this.log(`    └─ ${string.underline}`);
            }
            if (occurrences.length) {
              this.log(`      └─ occurrences: ${occurrences.join(', ')}`.gray);
            }
            if (context.length) {
              this.log(`      └─ context: ${context}`.gray);
            }
            if (changes.length) {
              const names = changes.map((c) => (c === 'strings' ? 'source' : c));
              this.log(`      └─ changes: ${names.join(', ')}`.gray);
            }
          }
        });
      };

      CliUx.ux.action.start(uploadMessage, '', { stdout: true });
      let jobFailed = false;
      try {
        let res = await uploadPhrases(payload, {
          url: cdsHost,
          token: projectToken,
          secret: projectSecret,
          purge: flags.purge,
          do_not_keep_translations: flags['do-not-keep-translations'],
          override_tags: flags['override-tags'],
          override_occurrences: flags['override-occurrences'],
          force_source_update: flags['force-source-update'],
          dry_run: flags['dry-run'],
        });

        if (flags['no-wait']) {
          CliUx.ux.action.stop('Queued'.green);
          return;
        }

        // poll for completion
        const jobUrl = `${cdsHost}${res.jobUrl}`;
        let status = '';
        do {
          await CliUx.ux.wait(1500);
          res = await pollJob({
            url: jobUrl,
            token: projectToken,
            secret: projectSecret,
          });
          if (status !== res.status) {
            status = res.status;
            switch (status) {
              case 'pending':
                CliUx.ux.action.start(uploadMessage, 'In queue', { stdout: true });
                break;
              case 'processing':
                CliUx.ux.action.start(uploadMessage, 'Processing', { stdout: true });
                break;
              default:
                break;
            }
          }
        } while (status === 'pending' || status === 'processing');

        if (status === 'completed') {
          CliUx.ux.action.stop('Success'.green);
          this.log(`${'✓'.green} Successfully pushed strings to Transifex:`);

          if (res.verbose && flags.verbose) {
            printVerboseGroup('Created strings', res.verbose.created, 'green');
            printVerboseGroup(
              'Updated strings',
              res.verbose.updated,
              'yellow',
              updatedBreakdown(res),
            );
            printVerboseGroup('Deleted strings', res.verbose.deleted, 'red');
            printVerboseGroup('Skipped strings', res.verbose.skipped, 'green');
            printVerboseGroup('Failed strings', res.verbose.failed, 'red');
          } else {
            if (res.created > 0) {
              this.log(`  Created strings: ${res.created}`.green);
            }
            if (res.updated > 0) {
              this.log(`  Updated strings: ${res.updated}${updatedBreakdown(res)}`.yellow);
            }
            if (res.deleted > 0) {
              this.log(`  Deleted strings: ${res.deleted}`.red);
            }
            if (res.skipped > 0) {
              this.log(`  Skipped strings: ${res.skipped}`.green);
            }
            if (res.failed > 0) {
              this.log(`  Failed strings: ${res.failed}`.red);
            }
          }
        } else {
          CliUx.ux.action.stop('Failed'.red);
          jobFailed = true;
        }
        _.each(res.errors, (error) => {
          this.log(`Error: ${JSON.stringify(error).red}`);
        });
      } catch (err) {
        CliUx.ux.action.stop('Failed'.red);
        this.error(err);
      }
      // outside the try: the ExitError would otherwise be caught and turned into exit 2
      if (jobFailed) this.exit(1);
    }
  }
}

PushCommand.description = `Detect and push source content to Transifex
Parse .js, .ts, .jsx, .tsx and .html files and detect phrases marked for
translation by Transifex Native toolkit for Javascript and
upload them to Transifex for translation.

To push content some environment variables must be set:
TRANSIFEX_TOKEN=<Transifex Native Project Token>
TRANSIFEX_SECRET=<Transifex Native Project Secret>
(optional) TRANSIFEX_CDS_HOST=<CDS HOST>

or passed as --token=<TOKEN> --secret=<SECRET> parameters

Default CDS Host is https://cds.svc.transifex.net

--force-source-update with --do-not-keep-translations deletes the
translations of a string every time it is reverted to a previous revision.

Examples:
txjs-cli push -v
txjs-cli push src/
txjs-cli push /home/repo/src
txjs-cli push "*.js"
txjs-cli push --dry-run
txjs-cli push --fake -v
txjs-cli push --no-wait
txjs-cli push --key-generator=hash
txjs-cli push --append-tags="master,release:2.5"
txjs-cli push --with-tags-only="home,error"
txjs-cli push --without-tags-only="custom"
txjs-cli push --token=mytoken --secret=mysecret
txjs-cli push en.json --parser=i18next
txjs-cli push en.json --parser=txnativejson
TRANSIFEX_TOKEN=mytoken TRANSIFEX_SECRET=mysecret txjs-cli push
`;

PushCommand.args = [{
  name: 'pattern',
  description: 'file pattern to scan for strings',
  default: '**/*.{js,jsx,ts,tsx,html,vue,pug,ejs}',
  required: false,
}];

PushCommand.flags = {
  'dry-run': Flags.boolean({
    description: 'dry run, do not apply changes in Transifex',
    default: false,
  }),
  fake: Flags.boolean({
    description: 'do not push content to remote server',
    default: false,
  }),
  verbose: Flags.boolean({
    char: 'v',
    description: 'verbose output',
    default: false,
  }),
  purge: Flags.boolean({
    description: 'purge content on Transifex',
    default: false,
  }),
  'no-wait': Flags.boolean({
    description: 'disable polling for upload results',
    default: false,
  }),
  token: Flags.string({
    description: 'native project public token',
    default: '',
  }),
  secret: Flags.string({
    description: 'native project secret',
    default: '',
  }),
  'append-tags': Flags.string({
    description: 'append tags to strings',
    default: '',
  }),
  'with-tags-only': Flags.string({
    description: 'push strings with specific tags',
    default: '',
  }),
  'without-tags-only': Flags.string({
    description: 'push strings without specific tags',
    default: '',
  }),
  'cds-host': Flags.string({
    description: 'CDS host URL',
    default: '',
  }),
  'do-not-keep-translations': Flags.boolean({
    description: 'remove translations when source strings change',
    default: false,
  }),
  'override-tags': Flags.boolean({
    description: 'override tags when pushing content',
    default: false,
  }),
  'override-occurrences': Flags.boolean({
    description: 'override occurrences when pushing content',
    default: false,
  }),
  'force-source-update': Flags.boolean({
    description: 'update source strings that differ from their current version, even if they match a previous revision',
    default: false,
  }),
  parser: Flags.string({
    description: 'file parser to use',
    default: 'auto',
    options: ['auto', 'i18next', 'txnativejson'],
  }),
  'key-generator': Flags.string({
    description: 'use hashed or source based keys',
    default: 'source',
    options: ['source', 'hash'],
  }),
};

module.exports = PushCommand;
