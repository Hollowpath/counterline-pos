// node --test .github/scripts/check-doc-links.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anchorsOf, brokenLinks } from './check-doc-links.mjs'

const broken = (files) =>
  brokenLinks(Object.keys(files), (path) => files[path]).map(({ file, line, target, reason }) => `${file}:${line} ${reason}: ${target}`)

test('accepts links, anchors and images that resolve', () => {
  assert.deepEqual(
    broken({
      'README.md': [
        '# Top',
        '[doc](docs/a.md) [anchor](docs/a.md#the-second-part) [same](#top) [dir](docs) [dir slash](docs/)',
        '![shot](docs/shot.png "Title") [![badge](https://example.org/b.svg)](LICENSE#L3)',
        '[root](/LICENSE) [spaced](<docs/my file.md>) [encoded](docs/my%20file.md) [elsewhere](mailto:a@b.test)',
        '<img src="docs/shot.png"> <a href="#custom">c</a> <a id="custom"></a>',
        '[ref]: docs/a.md#the-second-part',
      ].join('\r\n'),
      'docs/a.md': '## The second part\n[up](../README.md#top)',
      'docs/my file.md': '',
      'docs/shot.png': '',
      LICENSE: '',
    }),
    [],
  )
})

test('reports a missing file, image or anchor, wrong case and an escape from the repository, with the line', () => {
  assert.deepEqual(
    broken({
      'README.md': '# Top\n\n[a](docs/gone.md)\n![b](shot.PNG)\n[c](#bottom)\n[d](docs/a.md#gone)\n[e](../x.md)\n<img src="gone.png">\n[f]()',
      'docs/a.md': '# A',
      'shot.png': '',
    }),
    [
      'README.md:3 no such file: docs/gone.md',
      'README.md:4 no such file: shot.PNG',
      'README.md:5 no such anchor: #bottom',
      'README.md:6 no such anchor: docs/a.md#gone',
      'README.md:7 points outside the repository: ../x.md',
      'README.md:9 empty link: ',
      'README.md:8 no such file: gone.png',
    ],
  )
})

test('ignores what is inside code and comments', () => {
  const text = '```md\n[a](gone.md)\n```\n~~~\n# Not a heading\n~~~\n`[b](gone.md)` <!-- [c](gone.md) -->\n[d](#not-a-heading)'
  assert.deepEqual(broken({ 'README.md': text }), ['README.md:8 no such anchor: #not-a-heading'])
})

test('keeps what code spans, escapes and autolinks show, and drops real HTML tags', () => {
  // Each anchor is what GitHub's Markdown API gives the heading.
  const cases = {
    'The `<tag>` element': 'the-tag-element',
    'Use `Map<String, List<Integer>>` here': 'use-mapstring-listinteger-here',
    '`a<b` and `c>d`': 'ab-and-cd',
    '5 < 6 and 7 > 3': '5--6-and-7--3',
    'A <b>bold `<i>` mix</b>': 'a-bold-i-mix',
    'Nested <<b>i> brackets': 'nested-i-brackets',
    'Escaped \\<div> text': 'escaped-div-text',
    'Line<br/>break': 'linebreak',
    'Entity &lt;x&gt; here': 'entity-x-here',
    'An <https://example.org> autolink': 'an-httpsexampleorg-autolink',
    'Generic List<T> bare': 'generic-list-bare',
    '``code with ` tick <p>``': 'code-with--tick-p',
    '_under_ and snake_case `__init__`': 'under-and-snake_case-__init__',
    '_around `code`_ and [`linked`](x.md)': 'around-code-and-linked',
  }
  for (const [heading, anchor] of Object.entries(cases)) assert.deepEqual([...anchorsOf(`## ${heading}`)], [anchor], heading)
})

test('makes anchors from headings as GitHub does', () => {
  const headings = [
    '# End-to-end smoke tests (`frontend/e2e`)',
    '## 9. Retained resources & cleanup',
    '## AWS deployment (temporary)',
    '## A [linked](x.md) *word*, _stressed_, snake_case',
    '## Twice',
    '## Twice',
    '## Closed ##',
    'Underlined',
    '---',
  ].join('\n')
  assert.deepEqual(
    [...anchorsOf(headings)],
    [
      'end-to-end-smoke-tests-frontende2e',
      '9-retained-resources--cleanup',
      'aws-deployment-temporary',
      'a-linked-word-stressed-snake_case',
      'twice',
      'twice-1',
      'closed',
      'underlined',
    ],
  )
})
