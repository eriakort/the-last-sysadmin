# Topic guide

Searchable notes on the subjects the missions deal with, shared by all five workspaces.

| File | What it is |
| --- | --- |
| `topic-guide.js` | Search, mission linking, text rendering and the dialog. Pages include only this file. |
| `topics-linux.js`, `topics-network.js`, `topics-sql.js`, `topics-automation.js`, `topics-aisec.js` | The notes, one file per workspace, loaded when the guide first opens. |
| `mission-index.js` | **Generated** by `tools/build-topic-guide.js` (part of `npm run build`): every campaign mission's id, title and chapter. Do not edit. |
| `topic-guide.test.js` | Structure, coverage, search and rendering checks (`npm run test:guide`). |

## Using it from a page

```html
<script src="../topic-guide/topic-guide.js" data-track="sql" defer></script>
<button type="button" data-topic-guide>Topic guide</button>
<button type="button" data-topic-guide-mission="pg-first-look">Read about this</button>
```

`data-track` is `linux`, `network`, `sql`, `automation` or `aisec`. Any element with `data-topic-guide` opens the guide (`data-topic-guide-query` pre-fills the search); `data-topic-guide-mission` opens the topics for that mission (`data-topic-guide-chapter` tells apart missions that share an id). `window.TopicGuide.open({ query, mission, track })` does the same from code.

## Writing a topic

```js
{
  id: 'lx-permissions',              // unique, kebab-case, prefixed by workspace
  group: 'Users and permissions',    // heading in the topic list
  title: 'File permissions and ownership: chmod and chown',
  summary: 'One line, at most 140 characters.',
  keywords: ['chmod', '755', 'permission denied'],   // words and phrases people search for
  what:  ['What it is and what it does.'],
  how:   ['How it works.'],
  steps: ['How to do it, usually with a ``` code block.'],
  why:   ['Why someone needs it.'],
  pitfalls: ['At least two things to watch out for.'],
  related: ['lx-special-perms'],      // topic ids in the same workspace
  links: ['id:private', '~perm', 'ch:24', 'lvl:3'],   // which missions it covers
  sources: [{ title: 'chmod(1) manual page', url: 'https://man7.org/...' }]
}
```

Text fields are arrays of lines (or a string). Supported markup: paragraphs, `- ` and `1. ` lists, ``` code blocks, `` `code` `` and `**bold**`; everything else is escaped.

**Mission links:** `id:<mission id>` one mission; `~<text>` every mission whose id contains the text (check what it matches: `~gre` also matches "egress"); `ch:<chapter key>` a whole chapter (Linux chapter index, Automation chapter id, Network curriculum label); `lvl:<n>` an SQL level.

**Sources:** link only official documentation (RFCs, vendor docs, man pages, project manuals) and open every link before adding it. State facts only as far as the source supports them, and say "Cisco IOS default" or "PostgreSQL 15 and later" where behaviour depends on a product or version.

## Checks

`npm run test:guide` fails if a topic is missing a field or a source, links to a related topic that does not exist, has a link rule that matches no mission, or if any campaign mission of any workspace has no topic. It also runs question-style searches that must find the expected topic in the top three, and checks that `mission-index.js` is up to date. `npm run test:guide:ui` opens the guide on all four pages in a browser.
