// Checks that the repository-relative links, anchors and image paths in its Markdown files resolve, as GitHub
// would resolve them. Addresses elsewhere (anything with a scheme) are not fetched. Run from the repository root:
//   node .github/scripts/check-doc-links.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { pathToFileURL } from 'node:url'

const MARKDOWN = /\.(md|markdown)$/i

/** The text with code blocks and comments blanked, line numbers unchanged. */
function withoutBlocks(text) {
  const blank = (match) => match.replace(/[^\n]/g, '')
  let fence = null
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line)
      if (fence) {
        if (marker && marker[1].startsWith(fence) && marker[2].trim() === '') fence = null
        return ''
      }
      if (marker) {
        fence = marker[1]
        return ''
      }
      return line
    })
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, blank)
}

const withoutCodeSpans = (text) => text.replace(/(?<!`)(`+)(?!`)(?:(?!\n\n)[\s\S])*?(?<!`)\1(?!`)/g, (span) => span.replace(/[^\n]/g, ''))

// The parts of a heading whose source differs from the text GitHub shows. They are matched in one pass from the
// left, so what is inside a code span or behind a backslash is never mistaken for markup.
const INLINE = new RegExp(
  [
    /\\(?<escaped>[!-\/:-@[-`{-~])/, // a backslash escape: the character itself
    /(?<ticks>`+)(?<code>[\s\S]*?[^`])\k<ticks>(?!`)/, // a code span: its contents, as written
    /!\[[^\]]*\]\([^)]*\)/, // an image: nothing
    /\](?:\([^)]*\)|\[[^\]]*\])/, // the target of a link: its text stays
    /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/, // an HTML tag: nothing (an <https://…> autolink is not one)
    /&(?:lt|gt|amp|quot);/, // an entity for punctuation, which an anchor drops anyway
  ]
    .map((part) => part.source)
    .join('|'),
  'g',
)

/** A heading's anchor, before numbering of repeats: GitHub's rule. */
function slug(heading) {
  // Underscores in code are literal, so they are set aside while the ones marking emphasis are removed.
  const literal = (text) => text.replaceAll('_', '\uE000')
  return heading
    .replace(INLINE, (...match) => {
      const { escaped, code } = match.at(-1)
      return literal(escaped ?? code ?? '')
    })
    .replace(/(?<![\p{L}\p{N}])(_{1,2})(?=\S)(.+?)(?<=\S)\1(?![\p{L}\p{N}])/gu, '$2')
    .replaceAll('\uE000', '_')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-')
}

/** Every anchor a Markdown file offers: its headings and any explicit id or name. */
export function anchorsOf(text) {
  const body = withoutBlocks(text)
  const anchors = new Set()
  const seen = new Map()
  const lines = body.split('\n')
  lines.forEach((line, i) => {
    let heading = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line)?.[1]
    // A setext heading: a line of text underlined with = or -.
    if (heading === undefined && /^ {0,3}(=+|-+)[ \t]*$/.test(line) && /^ {0,3}(?![-*+>|#]|\d+\.)\S/.test(lines[i - 1] ?? '')) {
      heading = lines[i - 1]
    }
    if (heading === undefined) return
    const base = slug(heading)
    let anchor = base
    while (seen.has(anchor)) {
      seen.set(base, seen.get(base) + 1)
      anchor = `${base}-${seen.get(base)}`
    }
    seen.set(anchor, 0)
    anchors.add(anchor)
  })
  for (const match of withoutCodeSpans(body).matchAll(/<[a-z][^>]*?\s(?:id|name)=["']([^"']+)["']/gi)) anchors.add(match[1])
  return anchors
}

/** Every link and image target in a Markdown file, with its line. */
export function linksOf(text) {
  const body = withoutCodeSpans(withoutBlocks(text))
  const patterns = [
    // [text](target "title") and ![alt](target); the target may be <in angle brackets> or hold one level of ().
    /\]\(\s*(<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g,
    // [label]: target
    /^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*(<[^<>\n]*>|\S+)/gm,
    // <a href="">, <img src="">, <source srcset="">
    /<(?:a|img|source)\b[^>]*?\s(?:href|src|srcset)=["']([^"']*)["']/gi,
  ]
  return patterns.flatMap((pattern) =>
    [...body.matchAll(pattern)].map((match) => ({
      target: match[1].replace(/^<|>$/g, ''),
      line: body.slice(0, match.index).split('\n').length,
    })),
  )
}

const decode = (part) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/**
 * The broken links among `paths` (the repository's files, as git names them); `read` gives a file's text.
 * Paths are compared exactly, so a difference of case is broken here as it is on GitHub.
 */
export function brokenLinks(paths, read) {
  const files = new Set(paths)
  const directories = new Set([''])
  for (const path of files) {
    for (let dir = posix.dirname(path); dir !== '.'; dir = posix.dirname(dir)) directories.add(dir)
  }
  const anchors = new Map()
  const anchorsIn = (path) => {
    if (!anchors.has(path)) anchors.set(path, anchorsOf(read(path)))
    return anchors.get(path)
  }

  const broken = []
  for (const file of paths.filter((path) => MARKDOWN.test(path))) {
    for (const { target, line } of linksOf(read(file))) {
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue
      const report = (reason) => broken.push({ file, line, target, reason })
      if (target === '') {
        report('empty link')
        continue
      }
      const hash = target.indexOf('#')
      const rawPath = (hash < 0 ? target : target.slice(0, hash)).split('?')[0]
      const fragment = hash < 0 ? '' : decode(target.slice(hash + 1))

      let path = file
      if (rawPath !== '') {
        const wanted = decode(rawPath)
        // A leading slash is the repository root, as on GitHub.
        path = posix.normalize(wanted.startsWith('/') ? `.${wanted}` : posix.join(posix.dirname(file), wanted)).replace(/\/$/, '')
        if (path === '.') path = ''
        if (path === '..' || path.startsWith('../')) {
          report('points outside the repository')
          continue
        }
        if (!files.has(path) && !directories.has(path)) {
          report('no such file')
          continue
        }
      }
      if (fragment === '') continue
      // A directory shows its README. Fragments of other files (#L10) are not checked.
      const page = directories.has(path) ? posix.join(path, 'README.md') : path
      if (MARKDOWN.test(page) && files.has(page) && !anchorsIn(page).has(fragment)) report('no such anchor')
    }
  }
  return broken
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Tracked files and new ones not yet added, so that it can be run before committing.
  const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
    .split('\0')
    .filter((path) => path !== '' && existsSync(path))
  const broken = brokenLinks(paths, (path) => readFileSync(path, 'utf8'))
  for (const { file, line, target, reason } of broken) {
    // The ::error form puts the message on the line in a pull request.
    const prefix = process.env.GITHUB_ACTIONS ? `::error file=${file},line=${line}::` : `${file}:${line}: `
    console.log(`${prefix}${reason}: ${target}`)
  }
  const count = paths.filter((path) => MARKDOWN.test(path)).length
  console.log(`Checked ${count} Markdown files: ${broken.length} broken link(s).`)
  process.exitCode = broken.length === 0 && count > 0 ? 0 : 1
}
