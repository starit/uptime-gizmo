# Uptime Gizmo Design System

This document is the source of truth for Uptime Gizmo's visual identity and product UI. It consolidates the brand guidance from `Uptime_Gizmo_Color_Guidelines.docx` and the design information previously kept in the README.

## Brand

**Uptime Gizmo** is a calm, capable infrastructure product with a little engineering personality.

> **Uptime is money, friend!**

The identity combines a gear, the letter “G,” and goggles to represent monitoring, engineering, and value. Product UI should be clear and restrained; the mascot can bring warmth to marketing and campaign surfaces.

### Brand assets

- Use [`public/images/uptime-gizmo-logo-horizontal-light.png`](public/images/uptime-gizmo-logo-horizontal-light.png) as the current primary horizontal logo.
- Use `uptime-gizmo-mark-light.png` or `uptime-gizmo-mark-dark.png` for icons, favicons, and compact surfaces.
- Reserve [`public/images/gizmo-mascot-engineer.png`](public/images/gizmo-mascot-engineer.png) and `gizmo-monitoring-workshop-hero.png` for hero artwork, campaigns, and other expressive brand surfaces.
- Keep `uptime-gizmo-brand-reference.png` as a design reference rather than a runtime product asset.
- Keep the logo readable at favicon size. Avoid heavy glow, photorealism, or decorative effects in the core mark.

## Color principles

The palette is built around Gold, Navy, and Blue:

- **Gizmo Gold** carries the brand and engineering personality.
- **Deep Navy** anchors the developer and infrastructure aesthetic.
- **Signal Blue** represents monitoring intelligence, AI, and interaction.
- **Monitoring status colors are semantic, not brand colors.** Never use Gold as the default warning state.

For product and marketing surfaces, target a restrained balance of roughly 60% Navy/White foundations, 25% Gold brand elements, 10% Signal Blue interaction accents, and no more than 5% high-energy supporting color.

## Core palette

| Token | Hex | RGB | Use |
| --- | --- | --- | --- |
| `--gizmo-gold` | `#ECAB24` | `236, 171, 36` | Brand accent, gear and mascot details, selected primary actions |
| `--gizmo-navy` | `#0A151E` | `10, 21, 30` | Dark foundation, wordmark, navigation, high-contrast text |
| `--gizmo-blue` | `#1E64E7` | `30, 100, 231` | AI and monitoring intelligence, active controls, links, information |
| `--gizmo-white` | `#FCFCFC` | `252, 252, 252` | Primary light surface and page background |
| `--gizmo-gray-600` | `#575D64` | `87, 93, 100` | Secondary text, subdued labels, disabled and supporting UI |
| `--gizmo-gray-400` | `#A2A4A7` | `162, 164, 167` | Dividers, borders, and tertiary metadata; use sparingly |

### Semantic status palette

| State | Base token | Hex | Meaning |
| --- | --- | --- | --- |
| Operational | `--status-up` | `#2F9E68` | Healthy, online, passed |
| Degraded | `--status-degraded` | `#BD5804` | Warning, degraded performance |
| Incident | `--status-down` | `#D94048` | Down, failed, incident |
| Maintenance | `--status-maintenance` | `#6A54C4` | Scheduled maintenance, paused |
| Unknown | `--status-unknown` | `#7C828C` | Unknown, no data, disabled |

## Theme tokens

Use semantic UI tokens in application code instead of hard-coding primitive colors. The values below complete the light and dark product themes while retaining the brand palette above.

```css
:root {
    /* Surfaces */
    --color-bg: #FCFCFC;
    --color-surface: #FFFFFF;
    --color-surface-subtle: #F4F5F6;
    --color-surface-hover: #EEF1F4;
    --color-border: #D7DCE1;
    --color-border-strong: #A2A4A7;

    /* Content */
    --color-text: #0A151E;
    --color-text-muted: #575D64;
    --color-text-subtle: #6B7280;
    --color-text-inverse: #FCFCFC;
    --color-tag-default: #4B5563;
    --color-tag-text-light: #FFFFFF;
    --color-tag-text-dark: #0A151E;

    /* Brand and interaction */
    --color-brand: #ECAB24;
    --color-brand-hover: #D99B1E;
    --color-brand-contrast: #0A151E;
    --color-interactive: #1E64E7;
    --color-interactive-hover: #1854C4;
    --color-interactive-subtle: #E8F0FF;
    --color-focus-ring: #1E64E7;
    --color-overlay: rgb(10 21 30 / 68%);

    /* Status: light mode */
    --status-up: #2F9E68;
    --status-up-fg: #146C45;
    --status-up-bg: #E8F8EE;
    --status-up-border: #8FCAA8;
    --status-degraded: #BD5804;
    --status-degraded-fg: #94400A;
    --status-degraded-bg: #FDEFDA;
    --status-degraded-border: #F0B782;
    --status-down: #D94048;
    --status-down-fg: #BC262D;
    --status-down-bg: #FDE9EA;
    --status-down-border: #EFA9AC;
    --status-maintenance: #6A54C4;
    --status-maintenance-fg: #523F9F;
    --status-maintenance-bg: #EFEDFC;
    --status-maintenance-border: #C0B2EF;
    --status-unknown: #7C828C;
    --status-unknown-fg: #5B6068;
    --status-unknown-bg: #F1F2F4;
    --status-unknown-border: #CCCED3;
}

body.dark,
[data-theme="dark"] {
    /* Surfaces */
    --color-bg: #0A151E;
    --color-surface: #101E29;
    --color-surface-subtle: #172937;
    --color-surface-hover: #203746;
    --color-border: #2B3D4B;
    --color-border-strong: #4B6273;

    /* Content */
    --color-text: #FCFCFC;
    --color-text-muted: #C6CBD0;
    --color-text-subtle: #9CA7B1;
    --color-text-inverse: #0A151E;
    --color-tag-default: #4B5563;
    --color-tag-text-light: #FFFFFF;
    --color-tag-text-dark: #0A151E;

    /* Brand and interaction */
    --color-brand: #F5BE4F;
    --color-brand-hover: #FFD06A;
    --color-brand-contrast: #0A151E;
    --color-interactive: #75A7FF;
    --color-interactive-hover: #9ABEFF;
    --color-interactive-subtle: #132E5C;
    --color-focus-ring: #75A7FF;
    --color-overlay: rgb(2 8 13 / 78%);

    /* Status: dark mode */
    --status-up: #3DD68C;
    --status-up-fg: #8FF0BB;
    --status-up-bg: #0F2E21;
    --status-up-border: #1F6B49;
    --status-degraded: #F2A13C;
    --status-degraded-fg: #FFCB8A;
    --status-degraded-bg: #3A2205;
    --status-degraded-border: #8A5A12;
    --status-down: #FF6369;
    --status-down-fg: #FFB3B6;
    --status-down-bg: #3D1315;
    --status-down-border: #9B3237;
    --status-maintenance: #9D84F0;
    --status-maintenance-fg: #C9B9FF;
    --status-maintenance-bg: #241A4D;
    --status-maintenance-border: #5D47A8;
    --status-unknown: #9BA1AB;
    --status-unknown-fg: #D3D8DE;
    --status-unknown-bg: #232C36;
    --status-unknown-border: #4A5561;
}
```

## Usage rules

### Monitoring density

The private monitoring workspace is an operational tool, not a marketing surface. Operators must be able to scan monitor health, recent changes, and available actions quickly—especially during an incident. Information density is therefore a product requirement, not an aesthetic preference.

- Prefer a compact list, table, inline metric, or grouped row when it communicates operational data more directly than a card. Cards must establish a meaningful boundary; do not use one merely to decorate a single value or action.
- Keep primary monitor identity, current status, the most useful recent signal, and the relevant action visible together at desktop widths. Do not require opening a detail view for routine triage.
- Use whitespace to separate semantic groups, not to make routine data look spacious. Avoid oversized page headers, hero areas, repeated card padding, and decorative artwork in authenticated monitoring workflows.
- Make status the strongest signal, monitor name the next strongest, and secondary metadata intentionally quieter. Preserve a stable scan order across rows, filters, and screen sizes.
- Use compact controls for dense desktop workflows, but preserve a minimum 2.5rem target for controls that need pointer or touch interaction. Responsive layouts may reflow or reveal secondary data on demand; they must not discard a monitor's state or its accessible name.
- Keep labels and operational metadata readable: use at least 0.75rem for secondary text, tabular numerals for time, counts, and latency, and avoid wrapping status/action controls where a responsive row layout can prevent it.
- Prefer CSS transitions and already-loaded icons over decorative animation, large illustrations, or continuous effects in the private workspace. Visual effects must never compete with alert, incident, or recovery signals.
- Public status pages may use more breathing room and brand expression, but availability, incident history, and affected components must still be immediately scannable. Operators may pick a self-hosted typeface and a body size for the public page; the title uses the same face and its own size. Serif, Mono, and Display faces load only when that page uses them. The engineer mascot may appear in the public footer as a small lazy-loaded cutout; it must not sit in the overall-status or incident region.

Density does not excuse inaccessible UI: keyboard focus, labels, contrast, error messages, and touch targets remain mandatory. If density and clarity conflict, preserve clarity first.

### Typography and alignment

- Use the shared sans stack with locally hosted IBM Plex Sans and the browser’s language-aware fallback for Chinese and other scripts. Use natural letter spacing in mixed text. Apply the same grayscale font smoothing where supported in both themes. Keep public page font and size choices independent.
- Use 400 for body text, 500 for monitor names, labels and secondary actions, and 600 for headings, primary actions and active navigation. Reserve 700 for deliberate emphasis. Keep table headings in their translated case.
- Use the shared rem scale for page titles (20–24px at the default root size), panel headings (18px), names (15/22px), messages and controls (14/20px), help text (14/21px) and metadata (13/19px). Use 16px input text on phones. Let multi-line labels grow above their fields.
- Align names, messages, form text and longer descriptions to the reading edge. Match the name columns in issues and events. Align numeric columns and their headers to the end. Center compact metric pairs, icon buttons and short greetings as a unit. Preserve the same reading order when rows stack.

### Sign-in and first use

- Keep the wordmark, language selector and a single task heading together. Use persistent field labels and keep password visibility controls beside their inputs. Describe errors at the affected fields.
- Explain each database choice before selection. Show only the connection fields that apply and preserve the draft while checking setup progress.
- Name the affected item and the action in confirmation dialogs. Focus the safe action first. At large text sizes, let the entire dialog scroll if its header and footer would crowd out the message.

### Private workspace

- Use a sticky 4rem header with a surface background. Below 768px use a 3.5rem header and reserve space for the bottom navigation and safe area. Keep the same surface, border, interaction, and status tokens in both themes. Use the subtle surface behind panels in light mode and the page background in dark mode.
- Place icons and labels beside the brand and underline the active tab. Keep theme and account controls at the trailing edge. Fit the tabs to the space left by the instance label and update link. Use text alone at intermediate widths, then icons with accessible names when space is tight.
- From 1120px, attach the monitor rail to the edge of the dashboard and monitor detail pages. Keep search, bulk selection, add and the inventory link visible. Reveal secondary filters on demand and show their active count when collapsed. From 768px to 1119px, open the rail in a searchable dialog. On phones, make the list available in the bottom navigation.
- Link each dashboard status count to its matching monitors. Show failures and retries above recent events, with the latest check time. Keep the operational status visible when history bars are hidden.
- Size the Status and Tags menus to the available space above or below the trigger. Keep every option reachable by scrolling inside the menu, even with no matching monitors. Wrap long tag names in the menu and keep search and filters accessible when text is enlarged.
- At large text sizes, let status totals use one row per label, give the last check its own line, and wrap the bottom navigation into two rows before labels become unreadable.
- At 960px and below, show the monitor inventory as a single compact list. On phones, keep search visible and put secondary filters behind a labelled button with an active count. Above that breakpoint, use three or four columns for dense cards and grids, depending on available width.
- Align monitor names across current issues and recent events on wide screens, with reasons in a separate column. Stack reasons under names as space narrows. In the narrowest panels, move status, history and time above the text. Let names and targets wrap so operators can distinguish similar endpoints by their suffixes.
- In monitor details, put status, ID and parent above the full-width title. Keep edit and pause or resume visible. Place clone and delete in the secondary menu, with confirmation for deletion.
- Keep the latest failure or retry message above the metrics, even when history bars are hidden. Offer the full text when the rendered message overflows its line limit. Preserve keyboard access to the message, chart and certificate details.
- Use the same recent events panel on the dashboard and in monitor details. Show the first date in the header and mark each change of day in the viewer's time zone. Keep full timestamps and column labels accessible. Distinguish loading, empty results and request failures, and offer a retry on failure.
- Keep the monitor editor's save action and section menu above the bottom navigation. List only visible sections and move focus to the selected heading, clear of the sticky header.
- Group settings by task and let people search page and section labels. Keep the filter when returning to the phone menu. Isolate drafts by page and keep edits intact when jumping within a form.
- Pair related fields only when the form has room. Keep the general settings save action above phone navigation, distinguish browser preferences from settings that need saving, and separate destructive actions from routine changes.

### Maintenance

- Show active windows first. Keep the status, title, time zone and actions together when rows stack. Identify the selected window by name and time before pausing or deleting it.
- Place the affected monitors and status pages alongside the schedule when space permits. Keep the selected counts and save action above phone navigation. Use full, focusable labels for day and duration choices.
- Show both private and public windows in the schedule's time zone. Single windows store local times. Recurring windows supply UTC instants that need conversion.

### Status pages

- Preserve the published title and path in destructive confirmations. Validate the path in the editor, including saves from preview. Let operators cancel a discard without losing the draft and explain which changes are already public.
- In the directory, keep the title, path, domains, view and edit links visible. Allow long names and addresses to wrap. Identify the page in the delete confirmation.
- Keep settings alongside services and incidents when both fit. On narrow screens, switch between them under a persistent toolbar. Preserve the draft during preview and distinguish posting an incident from saving the page.
- Offer keyboard and touch alternatives to dragging groups and services. Keep the current status readable when uptime is hidden or no heartbeat has arrived.
- Lead with overall health, the operational count and refresh time. Keep pinned incidents visible independently of history pagination. Reflow service details and heartbeat bars based on the available list width.

### Brand and interaction

- Use Gold for the logo, mascot details, branded highlights, and selected primary calls to action.
- Use Blue for AI actions, links, selected controls, live states, and informational UI.
- Use Navy for dark navigation, dark backgrounds, and strong text—not pure black.
- Keep most surfaces Cloud White or neutral gray. The mascot may be expressive; the interface should remain simple.
- Do not use Gold for small body text on a light surface. Use Navy or a suitable neutral instead.

### Shared controls

- Keep Vue controls and matching native HTML on the same rules in [gizmo-controls.scss](src/assets/gizmo-controls.scss). Use [tokens.scss](src/assets/tokens.scss) for sizing and motion. Keep page-specific layout in the view.
- Default buttons and single-line inputs use a 2.5rem minimum height. Compact actions use 2rem on desktop and 2.5rem below 768px or with a coarse pointer. In those touch layouts, use 1rem input text to avoid focus zoom.
- Reserve Gold for primary actions. Use interaction Blue for checked controls, selected segments and the current page. Destructive actions use the down foreground token with inverse text.
- Preserve visible keyboard focus and native form semantics. Keep read-only values selectable. Pair invalid fields with an error message using `aria-invalid` and `aria-describedby`. Loading buttons remain disabled and expose `aria-busy`.
- Use native Vue text bindings so an input method can finish composing before the value updates. Leave Enter and Escape to the input method during composition. Keep spellcheck, autocorrection and automatic capitalization off for revealed secrets.
- Wrap long labels and action groups. Keep wide tables and long menus scrollable within their own bounds. Let short landscape screens scroll the entire dialog so every action stays reachable.
- Let long notification text scroll within a quarter of the viewport height. Keep the dismiss button outside the scrolling text.
- Check shared states in **Settings → Appearance → UI Components** under both themes. The preview uses live controls with local sample data.

### Chrome and elevation

Authenticated product chrome is flat. In-page panels, tables, rails, and headers use a 1px `--color-border` and no drop shadow. `--shadow-raised` and `--shadow-panel` are intentionally empty so those surfaces stay level with the page.

Reserve `--shadow-float` and `--shadow-overlay` for menus, dialogs, toasts, and tooltips — surfaces that leave the page. Do not use backdrop blur or brand-color washes on the private workspace header, shell, or sticky action bars.

Secondary actions are ghost in spirit (not Gold filled primaries), but they still need a visible control shape on Cloud White pages and on `--color-surface` panels. Idle secondary uses a 1px `--color-border-strong` outline and `--color-surface-subtle` fill so the control does not disappear into a white panel; hover uses `--color-surface-hover`. Do not fill secondary with `--color-surface`, and do not use `--color-border` alone for small control edges — both vanish on Cloud White. Gold remains the filled primary call to action; status colors stay semantic.

### Monitoring status

- Pair a short status label with a distinct icon inside a compact rectangle with a 6px radius. Use a check for up, a cross for down, a retry arrow for pending, a wrench for maintenance, a question mark for unknown, and pause bars for a paused monitor. Icons are decorative for screen readers.
- Give current issues the full badge. Use the same status foreground and icon with an inline label for historical events. In the monitor rail, show the icon alone and retain its label for assistive technology and hover.
- Show user-defined tag colors as swatches on a lightly tinted surface with normal text contrast. Keep instance labels and inline badges rectangular. In dense rows, summarize extra tags with a count and keep the full set available in monitor details.
- Use status tokens only for their semantic meaning; do not repurpose them as decorative accent colors.
- Never communicate a monitoring state with color alone. Pair it with a label, icon, shape, or other non-color cue.
- Use the `*-fg`, `*-bg`, and `*-border` status tokens together for badges, banners, and status rows so contrast remains reliable in both themes.

### Accessibility

- Use Deep Navy on Cloud White for primary light-theme content, and Cloud White on Deep Navy for primary dark-theme content.
- Meet at least WCAG AA contrast: 4.5:1 for normal text and 3:1 for large text and UI components.
- Use `--color-focus-ring` for a visible keyboard focus indicator; do not remove focus styling.
- Treat color as supporting information, never as the only signal for an error, incident, or disabled state.

## Product implementation checklist

Before shipping a UI change, confirm that it:

- Uses semantic tokens rather than new one-off hex values.
- Works in both light and dark themes.
- Keeps status colors separate from brand and AI-interaction colors.
- Provides sufficient contrast and visible focus states.
- Uses the flat logo treatment in product UI and reserves 3D artwork for marketing contexts.
- Handles loading, empty, error, and responsive states when relevant.
- Keeps authenticated monitoring workflows dense enough for rapid incident triage without reducing readability, accessibility, or status clarity.
