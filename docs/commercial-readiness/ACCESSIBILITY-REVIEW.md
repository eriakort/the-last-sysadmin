# Accessibility review checklist

Status: **Not yet tested or certified**. This is a practical release checklist, not a claim of WCAG conformance or legal compliance. Use WCAG 2.2 AA as the target baseline and have qualified reviewers validate the result.

## Manual test matrix

| Area | Test | Evidence / pass condition |
|---|---|---|
| Keyboard | Navigate every page, menu, dialog, lab, terminal control and quiz without a pointer | All functions operable; no keyboard trap; logical order |
| Focus | Open/close dialogs, change tabs, complete tasks and navigate between modules | Focus is visible, logical and restored appropriately |
| Semantics | Inspect headings, landmarks, buttons, links, form labels and controls | Native semantic elements; accessible names and roles |
| Screen reader | Test at least NVDA with Firefox/Chrome and VoiceOver with Safari | State changes, errors, progress and feedback are announced usefully |
| Contrast | Check text, controls, focus indicators, charts and disabled states | Meets WCAG 2.2 AA contrast requirements |
| Zoom/reflow | Test 200% zoom and narrow viewport equivalent to 320 CSS px | No loss of content/functionality or unnecessary two-dimensional scrolling |
| Motion | Enable reduced-motion preference | Nonessential motion is reduced or removed |
| Color | Review status and correctness indicators in grayscale/high contrast | Meaning is not conveyed by color alone |
| Forms | Submit empty, invalid and valid values | Labels, instructions and errors are programmatically associated |
| Timed tasks | Review time limits and provide extension/untimed alternatives where appropriate | Timing is not an avoidable barrier |
| Learning labs | Operate device canvas, terminal, drag/drop and simulation controls by keyboard | Equivalent non-pointer path exists for core learning outcomes |
| Captions | Review all instructional audio/video | Accurate captions and transcripts are available |

## High-risk product-specific areas
- Network topology canvas: provide keyboard-accessible device selection, movement, connection creation and an equivalent structured view.
- Device terminal: preserve keyboard navigation and announce connection state, command results and errors without stealing focus.
- Quiz and assessment flows: announce question changes, selected answers, correctness and explanations; do not rely on color alone.
- Linux/network mission feedback: announce completion and failure status through an appropriate live region.
- Menus and dialogs: implement expected focus management, Escape behavior and return focus to the trigger.

## Defect severity
- **Blocker:** core learning path or account/payment task is inaccessible to a user relying on assistive technology.
- **High:** a substantial feature has no equivalent accessible interaction.
- **Moderate:** significant friction with a viable workaround.
- **Low:** cosmetic or minor usability issue.

Record browser, OS, assistive technology, viewport, steps, expected/actual result, severity and a reproducible screenshot/video or transcript. Retest every fix. Do not mark this review complete based solely on automated scans.
