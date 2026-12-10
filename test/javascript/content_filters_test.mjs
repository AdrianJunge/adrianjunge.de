import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceUrl = new URL('../../app/javascript/content_filters.js', import.meta.url);
const source = await readFile(sourceUrl, 'utf8');
const filters = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('search normalization removes accents and punctuation', () => {
  assert.equal(filters.normalizeToken('  Mixed CASE  '), 'mixed case');
  assert.equal(filters.normalizeSearchValue('Café / CVE-2099'), 'cafecve2099');
  assert.deepEqual(filters.normalizeSearchWords('Café / CVE-2099'), [ 'cafe', 'cve', '2099' ]);
});

test('a typed word matches word starts, longer words inside a word, and single typos, but not scattered letters', () => {
  assert.equal(filters.searchTermMatches('priv', 'privilege'), true);
  assert.equal(filters.searchTermMatches('rce', 'rce'), true);
  for (const word of [ 'resource', 'experience', 'firedancer', 'practice', 'service' ]) {
    assert.equal(filters.searchTermMatches('rce', word), false, word);
  }
  for (const word of [ 'combinatorics', 'escalation', 'localhost', 'minecraft' ]) {
    assert.equal(filters.searchTermMatches('cat', word), false, word);
  }
  assert.equal(filters.searchTermMatches('prvlg', 'privilege'), false);
  assert.equal(filters.searchTermMatches('script', 'javascript'), true);
  assert.equal(filters.searchTermMatches('sql', 'mysql'), false);
  assert.equal(filters.searchTermMatches('algoritms', 'algorithms'), true);
  assert.equal(filters.searchTermMatches('algortihms', 'algorithms'), true);
  assert.equal(filters.searchTermMatches('algorithmsx', 'algorithms'), true);
  assert.equal(filters.searchTermMatches('algoxxthms', 'algorithms'), false);
  assert.equal(filters.searchTermMatches('heep', 'heap'), false);
  assert.equal(filters.searchTermMatches('', 'anything'), true);
});

test('search matches every query term against text, tag words, or compact tags', () => {
  const terms = filters.searchTermsFrom(
    'Café memory corruption',
    [ 'Privilege Escalation', 'Web' ]
  );

  assert.equal(filters.matchesSearchQuery('cafe priv', terms), true);
  assert.equal(filters.matchesSearchQuery('cafe prvlg', terms), false);
  assert.equal(filters.matchesSearchQuery('privilegeescalation', terms), true);
  assert.equal(filters.matchesSearchQuery('crypto', terms), false);
});

test('card matching combines search, year, and all selected tags', () => {
  const record = {
    searchTerms: filters.searchTermsFrom('Fixture writeup', [ 'Web', 'Hard' ]),
    tagSet: new Set([ 'web', 'hard' ]),
    yearSet: new Set([ '2025' ])
  };

  assert.equal(filters.matchesCardRecord(record, [ 'fxture' ], '2025', [ 'web', 'hard' ]), true);
  assert.equal(filters.matchesCardRecord(record, [ 'fxture' ], '2024', [ 'web', 'hard' ]), false);
  assert.equal(filters.matchesCardRecord(record, [ 'fxture' ], '2025', [ 'crypto' ]), false);
});

test('posts view is a union of blog and writeup kinds combined with the other filters', () => {
  const record = {
    searchTerms: ['web'], tagSet: new Set(['web']), yearSet: new Set(['2025'])
  };
  for (const kind of ['blog', 'writeup', 'cve', 'timeline_event', 'achievement']) {
    assert.equal(filters.matchesCardRecord({ ...record, kind }, [], '', [], 'posts'), ['blog', 'writeup'].includes(kind), kind);
    assert.equal(filters.matchesCardRecord({ ...record, kind }, [], '', [], 'all'), true, kind);
  }
  assert.equal(filters.matchesCardRecord({ ...record, kind: 'blog' }, ['web'], '2025', ['web'], 'posts'), true);
  assert.equal(filters.matchesCardRecord({ ...record, kind: 'writeup' }, ['crypto'], '2025', ['web'], 'posts'), false);
  assert.equal(filters.matchesCardRecord({ ...record, kind: 'blog' }, [], '2024', [], 'posts'), false);
  assert.equal(filters.matchesCardRecord({ ...record, kind: 'blog' }, [], '', ['pwn'], 'posts'), false);
});

test('pipe-delimited values and URL tag parameters normalize consistently', () => {
  assert.deepEqual(filters.tokensFrom(' Web | HARD || '), [ 'web', 'hard' ]);

  const params = new URLSearchParams('tag=Web&tag=Pwn%7CCrypto&tags=Hard,Easy');
  assert.deepEqual(filters.tagValuesFromParams(params), [ 'web', 'pwn', 'crypto', 'hard', 'easy' ]);
});

test('uncombinable tags exclude active and currently available choices', () => {
  const records = [ { tags: [ 'web', 'pwn' ] } ];
  const chips = [ 'Web', 'Pwn', 'Crypto' ].map(filterTag => ({ dataset: { filterTag } }));

  assert.deepEqual(
    filters.uncombinableTagsFor(records, new Set([ 'web' ]), chips),
    new Set([ 'crypto' ])
  );
});

test('unknown year values reset while known values remain selected', () => {
  const select = { options: [ { value: '' }, { value: '2024' }, { value: '2025' } ] };

  assert.equal(filters.validSelectValue(select, '2025'), '2025');
  assert.equal(filters.validSelectValue(select, '2099'), '');
  assert.equal(filters.validSelectValue(null, '2025'), '2025');
});

test('server supplied aliases preserve category URLs and legacy difficulty filters', () => {
  const available = new Set(['reverse', 'blockchain', 'difficulty:medium']);
  const aliases = { rev: 'Reverse', reversing: 'Reverse', web3: 'Blockchain' };
  assert.equal(filters.canonicalFilterTag(' REV ', available, aliases), 'reverse');
  assert.equal(filters.canonicalFilterTag('reversing', available, aliases), 'reverse');
  assert.equal(filters.canonicalFilterTag('web3', available, aliases), 'blockchain');
  assert.equal(filters.canonicalFilterTag('Medium', available, aliases), 'difficulty:medium');
  assert.equal(filters.canonicalFilterTag('unknown', available, aliases), 'unknown');
  assert.equal(filters.canonicalFilterTag('rev', new Set(), aliases), 'rev');
});

test('independent fixture cases cover exact fuzzy combined and empty outcomes', async () => {
  const contract = JSON.parse(await readFile(new URL('../fixtures/content_filter_cases.json', import.meta.url), 'utf8'));
  const records = contract.algorithm_records.map(record => ({
    id: record.id,
    searchTerms: filters.searchTermsFrom(record.text, record.tags),
    tagSet: new Set(record.tags.map(tag => tag.toLowerCase())),
    yearSet: new Set(record.years)
  }));
  for (const example of contract.algorithm_cases) {
    const actual = records.filter(record => filters.matchesCardRecord(
      record, filters.normalizeSearchWords(example.query), example.year || '', example.tags || []
    )).map(record => record.id);
    assert.deepEqual(actual, example.expected, JSON.stringify(example));
  }
});
