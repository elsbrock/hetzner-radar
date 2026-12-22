# Design system

Server Radar looks like an instrument, not a SaaS template: the auction is something you watch,
so pages of live data open on a dark console that reads it out, and everything else is a
quiet, ruled datasheet.

- **Tokens and classes:** the top of `src/app.css`.
- **Components:** `src/lib/ui`, and the charts in `src/lib/charts`.
- **Live view:** `/design` in development shows every token and the components, in either
  theme. The rest are seen in use: `PageHeader` on any content page, `Toaster` after an action,
  `TreeSelect` in the search filter, `ViewToggle` on any chart but `Sparkline`.

## Two surfaces

**The console** is a dark instrument panel, dark in either theme, on its own `--console`
ground. It is a compact band that holds three things:

- a status strip (live state, counts, a clock);
- the title and lede;
- actions, such as a button or a `Segmented`.

Every page of live data opens on one with `ConsoleHeader`: `/analyze`, `/configurations`,
`/servers/cpu`, `/servers/cpu/[slug]`, `/cloud-status`, `/statistics` and `/alerts`, and
`/design` to show it. The landing page's hero is a console as well, with the radar and the board of next
price drops. Its headline reads out the auction and the cloud types that are sold out, or the
auction alone when none is or there is no recent cloud status.

Put `ConsoleHeader` outside the page container, as the page's first top-level element, so it is
a direct child of `<main id="main">`. A `:has()` rule in `app.css` then turns the header bar dark
with it, so no page needs a list of paths. Wrapped in a `div`, the console still renders, but the
header bar stays light.

`ConsoleHeader` takes `title` and `lede`, and two optional snippets:

- `status`, for the strip along the top, usually `LiveStatus` and a short note;
- `actions`, for buttons or a `Segmented` beside the title.

**Key figures** go under the console, not in it: a `ReadoutBar` of `Readout`s is the first thing
in the page container, or in the main column where a page has a sidebar (`/analyze`). Give it
`class="mt-6"` (`mb-6` in a main column) and a `label` naming the set for screen readers. Leave
out a figure that is not known, and the whole bar when there is no data, rather than showing
dashes. `/configurations` has a small table there instead: its prices mean something only side by
side, on one scale. The scale's marks stand in the column heads, which makes them its legend, and
each row of it has a tooltip.

`Readout` takes `label`, `value`, `note` and `tone`. The tone is `ink` (the default), `signal`
for the figure that matters, `good` for a gain to the buyer, or `warn`. One figure per page is
`signal`. From `sm` up the figures sit together from the left, each as wide as its value; on a
phone they go two a row, and a value shrinks only when its characters would not fit its half.
`src/routes/servers/cpu/+page.svelte` is a short, complete example to start a new page from.

**Navigation** is in the header from `sm` up, behind its menu button below `lg`. Phones have it at
the bottom (`BottomNav`): Search, Deals, Cloud, Alerts, and "More" for the rest and
the theme. The account (or "Sign in") is top right. The header
scrolls away there, so a page's own sticky bar sits at `top-0 sm:top-14`. Anything fixed to the
bottom of the window stays clear of the bar with `var(--bottom-nav)`, which is 0 from `sm` up.

**Paper** is everything else: sections divided by rules, never boxed into cards. Reading pages
are paper from the top and start with `PageHeader`: the guide, about, legal, changelog and
settings.

## Tokens

Every colour has one `light-dark()` definition. The theme is `data-theme` on `<html>`, or the
OS when it is unset. The tokens resolve through `color-scheme`, which is how `.console`
darkens everything inside it. Components use the semantic utilities (`bg-surface`,
`text-ink-2`, `border-line`) and never raw palette colours or `dark:` pairs. The tokens from
`bg` to `danger` in the table below have utilities. The series, scope, `grid-line`, `console`
and `focus` tokens do not: use them as `var(--series-1)` and so on.

| Token                                                                        | Use                                                                                                                    |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `bg`, `surface`, `surface-2`                                                 | Page, quiet fills, and one step more: hover and selected fills                                                         |
| `line`, `line-strong`                                                        | Rules: `line` between rows, `line-strong` opens a section                                                              |
| `ink`, `ink-2`, `ink-3`                                                      | Text: primary, secondary, metadata                                                                                     |
| `signal`                                                                     | The brand orange as a fill: the one primary action, the live mark, the figure that matters. Text on it is `signal-ink` |
| `signal-strong`, `accent`                                                    | Orange deepened for focus rings (`signal-strong`) and for text and lines (`accent`)                                    |
| `accent-soft`                                                                | A highlighted row                                                                                                      |
| `good`, `warn`, `danger` (+ `-soft`; `danger-fill` for a destructive button) | Live, available or cheaper; time-sensitive or stale; failed or destructive. Never the brand                            |
| `series-1` … `series-4`                                                      | Chart series, assigned in this order and never cycled (validated for colour blindness)                                 |
| `scope`, `scope-line`, `scope-label`                                         | The radar                                                                                                              |
| `grid-line`                                                                  | The console's grid                                                                                                     |
| `console`                                                                    | The console's ground, the same dark in both themes                                                                     |

**Type:**

- **Fonts:** IBM Plex Sans for text, IBM Plex Mono for figures, and Doto for readouts.
- **Sizes:** `text-display` (2.5rem), `text-title` (1.375rem), body (1rem), `text-sm`, and
  `text-label` (13px).
- **Floor:** sans text never goes below 13px. Mono caps (`.eyebrow`, the console's status strip,
  chart axes) are 11px.

**Radii:** `sm` 4px, `md` 6px, `lg` 10px.

## Classes

| Class                          | Use                                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `.figure`                      | A figure on paper: mono, tabular numbers, no wrapping                                    |
| `.readout`                     | A figure at display size: Doto dot matrix. Use `Readout` for a labelled one              |
| `.console`                     | The dark panel. `ConsoleHeader` uses it                                                  |
| `.eyebrow`                     | Small mono caps naming a column, group or section                                        |
| `.link`                        | An inline text link                                                                      |
| `.table-ui` (+ `.table-dense`) | Ruled tables; dense for a chart's table view                                             |
| `.prose-ui`                    | Long text: the guide, about, privacy and terms                                           |
| `.signal-dot`                  | The pulsing live mark                                                                    |
| `.scroll-fade`                 | A horizontal scroller that fades where more content is hidden (`#lib/ui/scroll-fade.ts`) |

## Rules

1. **Orange means something.** It marks the one action, the figure that matters, the live mark,
   a price drop, and what is on or narrowed: a checked box, a switch, a slider's range, the
   current page or tab, the mark on a filter in use. In a chart it is the series the chart is
   about, and a label pointing to that series wears it too. It is never decoration.
2. **Mono for figures, Doto for readouts.** Prices and counts in text and tables are
   `.figure`. Doto appears only at display size: a page's key figures in a `ReadoutBar`, and
   the landing console's headline counts, clock and countdowns.
3. **Rules, not boxes.** The strong rule belongs to the section, one each: above the title in a
   `Panel`, or under a title that has none, as the top of its list. Everything inside a section
   is divided by `line`: a list's rows are `li.border-b.border-line`. In a clickable row, the link covers the row with
   `after:absolute after:inset-0` and draws its focus ring on that layer.
4. **A title outranks what it names.** A page's sections have `text-title` (`Panel`); sections
   inside a titled group or a sheet have `.panel-title` (`Panel level={3}`). Rows below a title
   are never its size or larger, and the space before a section is more than any space inside
   it. In a sheet a section's rule runs edge to edge (`class="-mx-5 px-5"`).
5. **One container.** Paper content sits in `mx-auto max-w-7xl px-4 sm:px-6`. A console spans
   the full width and has the same container inside it. The auth pages (sign-in, consent,
   sign-out) are the exception: their layout centres one narrow column between header and
   footer.
6. **Nothing scrolls inside a chart or its table view.** A wide table may scroll sideways on a
   phone only as a last resort, with `scroll-fade`.
7. **Every page works from 360px wide**, in both themes.
8. **No component libraries.** A missing primitive goes in `src/lib/ui` and on `/design`.
9. **Everything clickable shows it.** Links, buttons, `summary`, form controls and the
   interactive roles get the pointer cursor from the base styles; anything else made clickable
   adds `cursor-pointer`. On hover, a control or row with a shape fills `surface-2` and its text
   turns `ink`, and the primary button deepens to `signal-strong`. A segment or tab, whose
   current one is already marked, only turns its text `ink`. A `.link` makes its underline
   solid; other clickable text turns `ink` and underlines.

## Components

**`src/lib/ui`**

- **Headers and figures:**
  - `ConsoleHeader` for the console, and `ReadoutBar` of `Readout`s for the figures under it;
  - `PageHeader` for paper pages, with `rule={false}` when the first section brings its own rule;
  - `Panel`, a titled section under a rule: `level={3}` inside a group or a sheet, `split` puts the title beside the content, and
    `flush` drops the space above the content, for a table that brings its own (the CPU
    index is `Panel flush` around a `.table-ui`).
- **Actions and status:**
  - `Button`: `primary`, `secondary`, `ghost` or `danger`, in sizes `sm`, `md` and `lg`. The
    primary one is a lit key (`.button-primary`): it has a bright top edge and a dark lower one,
    sinks while pressed, and glows on a console;
  - `IconButton`;
  - `Badge`, `Callout`, `EmptyState`, `Skeleton`, `Spinner`, and toasts (`toast()` and
    `Toaster`).
- **Forms:** `Field` (label, hint and error wiring), `Input`, `Select`, `Checkbox`, `Switch`,
  `Segmented`, `Tabs`, `RangeSlider`, `OptionList`, `TreeSelect` and `Hint` (a "?", or a tooltip
  around something small given as `children`).
- **Overlays:** `Dialog`, a `modal` or a `sheet`. Back closes either. With `entry` its history
  entry survives a reload and a link followed from it, for one that opens again from the
  address (`?server=<id>`).

**`src/lib/charts`:** `LineChart`, `ColumnChart` and `Heatmap` each have a table view behind
`ViewToggle`; `BarList` is a plain list. The colours follow the series tokens. `Sparkline` is the
exception: a small grey line in a table row that shows only the shape of a price, beside the price
as text, or without a usual value the shape of a count. `BarList` draws one at the end of each row
given a `trend`, beside the row's total. `Heatmap` shades up to a `max` share, for rows whose
shares stay small.

**Elsewhere:**

- `LiveStatus` (`#lib/components/shell`): the live mark and the snapshot's age.
- **Prices:** always in the visitor's price view, as
  `prefs.price(monthlyPrice(listing, prefs.view))` (`#lib/prefs.svelte.ts`, `@server-radar/core`).
  This applies VAT, the IPv4 address and the currency the visitor chose.
- **Data:** a page's data comes from its `+page.server.ts`, which reads the snapshot and
  history through `#lib/server/data.ts`. History aggregates a page can do without at first, such
  as the price lines, load after it from the `/api/*` endpoints.
