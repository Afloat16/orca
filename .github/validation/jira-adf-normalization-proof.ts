import assert from 'node:assert/strict'
import { adfToMarkdownText } from './src/main/jira/adf-markdown'
import { adfToMarkdownText as previousAdfToMarkdownText } from './src/main/jira/.jira-adf-before'

const ordinaryTextCases: [string, string, string][] = [
  ['empty text', '', ''],
  ['plain body', 'A short issue body.', 'A short issue body.'],
  ['internal horizontal whitespace', 'left \t right', 'left \t right'],
  ['horizontal whitespace before LF', 'left \t\nright', 'left\nright'],
  ['horizontal whitespace before CRLF', 'left \t\r\nright', 'left \t\r\nright'],
  ['horizontal whitespace after CR', 'left\r \t\nright', 'left\r\nright'],
  ['spaced blank lines', 'left\n \t\n\t \nright', 'left\n\nright'],
  ['CRLF blank lines', 'left\r\n \t\r\nright', 'left\r\n \t\r\nright'],
  ['terminal horizontal whitespace', 'left \t', 'left'],
  ['outer whitespace', '\u00a0 \tleft \t\nright \t\r\n', 'left\nright'],
  ['internal nonbreaking space', 'left\u00a0\nright', 'left\u00a0\nright'],
  ['horizontal whitespace before nonbreaking space', 'left \t\u00a0\nright', 'left \t\u00a0\nright'],
  ['horizontal whitespace after nonbreaking space', 'left\u00a0 \t\nright', 'left\u00a0\nright'],
  ['internal vertical tab', 'left \t\v\nright', 'left \t\v\nright'],
  ['internal form feed', 'left \t\f\nright', 'left \t\f\nright'],
  ['ordinary Unicode text', '项目 \t\nRésumé ✅', '项目\nRésumé ✅']
]

for (const [name, input, expected] of ordinaryTextCases) {
  assert(input.length <= 64, 'Functional examples remain short')
  assert.equal(previousAdfToMarkdownText(input), expected, `previous: ${name}`)
  assert.equal(adfToMarkdownText(input), expected, `candidate: ${name}`)
}

const alphabet = ['a', ' ', '\t', '\n', '\r', '\u00a0']
let frontier = ['']
let equivalentInputs = 0
for (let length = 0; length <= 4; length += 1) {
  for (const input of frontier) {
    assert(input.length <= 4)
    assert.equal(adfToMarkdownText(input), previousAdfToMarkdownText(input))
    equivalentInputs += 1
  }
  if (length < 4) frontier = frontier.flatMap(input => alphabet.map(character => input + character))
}
assert.equal(equivalentInputs, 1555)

const documentCases: [string, unknown, string][] = [
  ['empty document value', null, ''],
  ['paragraph sequence', {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second' }] }
    ]
  }, 'First\n\nSecond'],
  ['code-block whitespace', {
    type: 'doc',
    content: [{ type: 'codeBlock', content: [{ type: 'text', text: 'left \t\n\n\nright' }] }]
  }, '```\nleft \t\n\n\nright\n```']
]

for (const [name, input, expected] of documentCases) {
  assert.equal(previousAdfToMarkdownText(input), expected, `previous: ${name}`)
  assert.equal(adfToMarkdownText(input), expected, `candidate: ${name}`)
}

console.log(JSON.stringify({
  ordinaryTextExamples: ordinaryTextCases.length,
  maxExampleLength: Math.max(...ordinaryTextCases.map(([, input]) => input.length)),
  boundedEquivalentInputs: equivalentInputs,
  maxEnumeratedLength: 4,
  documentControls: documentCases.length,
  result: 'All bounded functional outputs match the previous implementation'
}, null, 2))
