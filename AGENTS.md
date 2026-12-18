# HHN Cloud

Self-hosted compute platform on Proxmox. Stack: Next.js (App Router) + tRPC (with oRPC OpenAPI meta) + Drizzle/Postgres + BullMQ + Better Auth (organization plugin, API keys) with Authentik login. Only users from the Authentik directory can sign in, so every user already exists in the app's DB once they have logged in once.

## Layout: feature modules

Target architecture: everything that belongs to a feature lives in that feature's directory, `src/modules/<feature>/`, not only its UI. Only truly shared or cross-cutting code stays outside `modules`.

```
src/modules/<feature>/
  api/          tRPC routers (api/routers/<name>.ts); input/output schemas live next to them or in schemas/
  ui/           client components, split into small relocatable pieces
  layout/       sidebar, header and sub-nav for the feature, if it has its own
  hooks/        client hooks
  helpers/      pure helpers
  schemas/      zod schemas and types owned by the feature
  queries/      shared server-side query functions
  services/     business logic reused by routers and workers
  queues/       BullMQ queues
  workers/      BullMQ workers
  tests/        unit and integration tests for the feature
```

Only create the folders a feature actually needs. Other features import from a module through its files, not through its internals' internals. Sub-features stay inside their parent module as folders under `ui/` (e.g. `instances/ui/firewall`, `admin/ui/catalog`) and as extra files in `api/routers/`, `services/`, etc.; they do not get their own module.

Current modules: `account` (the signed-in user's `/u/*` pages: read-only profile, memberships, personal settings), `activity`, `admin`, `api-keys`, `catalog` (operating systems with their categories, families and releases, resource plans, catalog icons), `instances` (incl. firewall, backups, power actions), `invitations`, `members` (incl. the `access` router), `networking`, `notifications`, `organizations` (incl. the org app shell in `layout/`, the overview page and org settings), `platform-settings`, `roadmap`, `security-groups` (org-wide firewall rule sets and their attachments to instances), `ssh-keys`.

### Shared feature modules

Some features are used by many others (e.g. `activity`: every feature calls `logActivity` and registers activity types; `platform-settings`: read by instances and activity). These still get their own module rather than living in `src/server` or `src/schemas`:

- A feature is a module if it has its own data, schema or business rules, even when most of its callers are other features. Keep all of it together (router, services, schemas, registry, queues, workers, UI).
- Other modules import a shared module's public files directly (`@/modules/activity/services/activity`, `@/modules/activity/schemas/activity`). Keep those entry points stable; renaming them is a cross-cutting change.
- A shared module must not import from the modules that depend on it, except a registry importing other modules' `schemas/` to describe their payloads (e.g. the activity registry using instance and firewall-rule schemas). Never import their services, queries or routers. If it would need more, the shared piece belongs in `src/lib` or `src/helpers` instead.
- Code goes to `src/lib`, `src/helpers` or `src/hooks` only when it has no feature domain at all (HTTP/infra clients such as `lib/proxmox`, `lib/opnsense`, `lib/redis`, generic formatting, generic React hooks).

What stays global (not feature-owned):

- `src/app`: routes only. Pages stay thin: permission check, prefetch, render a module component.
- `src/components/ui`: shared shadcn/Base UI primitives. `src/components/*`: shared app components (sidebar primitives and their `types.ts`, user menu, data-table). `src/helpers`, `src/hooks`, `src/lib`, `src/constants`: shared utilities without a feature domain.
- `src/server/api/init.ts` and `root.ts`: tRPC setup. `root.ts` only registers routers imported from modules.
- `src/server/db/schema.ts` and `drizzle/`: schema and migrations.
- `src/server/auth`: Better Auth setup.
- `src/server/permissions`: the permission engine (registry, roles, resolver, guards, rank rules) is cross-cutting and stays central.
- `src/instrumentation.ts`: registers every module's BullMQ workers. A new worker must be added here, and its queue to the admin queue registry (`src/modules/admin/queues/registry.ts`) so the admin panel can inspect it.

Rules for agents:

- Do not add files to `src/server/{api/routers,queries,services,queues,workers}` or `src/schemas`; those folders no longer exist. New code goes into its module.
- Moves go in their own change so diffs stay reviewable. Never leave a feature half-moved: a move updates every import, `root.ts`, `instrumentation.ts`, tests and this file in the same change.

## Tests

- Each feature's tests live in `src/modules/<feature>/tests/` where there is something worth testing: pure logic as unit tests, procedures and permissions as integration tests against a real Postgres.
- Integration tests need `TEST_DATABASE_URL`; without it they are skipped. Say so if you could not run them.

## Commands

- `bunx vp fmt src`, `bunx vp lint src`, `bunx tsc --noEmit`, `bunx vp test run` (or `vp check` + `vp test`).
- New migration: `SKIP_ENV_VALIDATION=1 DATABASE_URL=postgres://x@localhost/x bunx drizzle-kit generate`. Never hand-edit generated SQL or snapshots; if a migration could fail on existing data, say so in the summary.

## Permissions (scoped RBAC with deny overrides)

- A permission is `resource:action` in `src/server/permissions/registry.ts` with `label`, `description`, `requires` (prerequisites) and `scopes` (`org` and/or `instance`). Adding a feature means adding its permissions here first, then to the built-in roles in `roles.ts` only where they should be default.
- Every tRPC procedure that touches org data must authorize server-side with `assertCan` (or the instance helpers such as `instanceFilter`). UI gating is cosmetic and never a substitute.
- Error semantics: `NOT_FOUND` when the caller should not know a resource exists, `FORBIDDEN` when they can see it but cannot act on it.
- Members, bindings and overrides are managed through `access` router rank rules (`manageDenial`, `roleChangeDenial`, `missingForGrant`). A user can never grant what they do not hold or manage someone of equal or higher rank.
- API keys act as their creator (`ctx.viaApiKey`); they stop working when the creator leaves the org.
- UI: hide tabs/actions the user cannot use (read permissions from `api.access.forOrg`). A direct URL visit must show the "Missing permission: <permission>" page via `requireOrgPermission` in the page.
- Better Auth's own HTTP endpoints bypass our resolver. Anything that mutates orgs, members, invitations or roles through Better Auth must be added to `disabledPaths` in `src/server/auth/index.ts`, and the equivalent done in a tRPC router that checks permissions. Sessions are not in the DB (secondary storage), so server code cannot reset a session's active org.
- Every new permission or guard gets integration test coverage: allowed, denied, deny override, cross-org isolation. Tests for the engine itself live in `src/server/permissions/tests`; tests for a feature's procedures live in that feature's `tests/` directory.

## tRPC conventions

- Routers live in the feature's `api/routers/` and are registered in `src/server/api/root.ts`. Use `protectedProcedure`, `.meta(toTRPCMeta(openapi({...})))`, `.input(...)` and `.output(...)` on every procedure, and scope by `ctx.organizationId`.
- **Admin procedures are never public.** They are used only from the admin area in the browser: `adminProcedure` rejects API keys (even a platform admin's), the admin routers are registered only in `adminRouter` in `root.ts` and never in `publicRouters` (the REST API is built from that, and a type check refuses an `admin` key there), and they get `.input`/`.output` but no OpenAPI meta. Changing them never bumps `API_VERSION`.
- **Every API change bumps `API_VERSION`** in `src/constants/api.ts`, in the same change, following semver. This is mandatory and easy to forget: every procedure in `publicRouters` is part of the public REST API through its OpenAPI meta. Major: anything that can break a client (removing or renaming a procedure, path, method, input or output field; making an input stricter or required; changing a field's type or meaning). Minor: backwards-compatible additions (new procedure, new optional input, new output field). Patch: behaviour fixes with the same contract. The URL follows the major version (`/api/v2`, served by `src/app/api/[version]/`); older majors are not kept, so nothing else has to move, and requests to them get `410 Gone` with a pointer to the current version. Mention the bump and its reason in your summary.
- Mutations that matter write to the activity log with `logActivity` and a type registered in `src/modules/activity/schemas/activity.ts` (with label, icon, and reference type). There is one registry for all features because the activity feed renders every feature's entries.
- Invitations are limited to existing users, accepted/declined in-app; no email sending.

## UI conventions

- Components are shadcn-style on Base UI (`@/components/ui/*`). A Button rendered as a link needs `nativeButton={false}`: `<Button nativeButton={false} render={<Link href=... />}>`. `DialogTrigger render={...}` takes a normal Button; Select needs `SelectValue` children for the label. Use theme tokens, not hardcoded colours.
- Always prefer the shadcn components in `@/components/ui/*` (e.g. `Alert` for banners and callouts, `Card`, `Badge`, `Empty`) over hand-rolled markup with the same purpose. Only build a custom component when no primitive fits, and then compose it from the primitives. If a primitive is missing, add it with the shadcn CLI rather than writing one from scratch.
- Do not put every sub-feature of a feature on one page. Use dedicated routes, tabs, sheets or dialogs: list page links to a dedicated create/edit page (like instances), and sub-features get their own route with a shared sub-nav. Creation behind a dialog is fine (API keys and SSH keys are the accepted exceptions). Don't add inline forms below lists.
- Selects are searchable. Any control that picks one option from a list uses `SearchableSelect` (`@/components/searchable-select`), not `Select`, however short the list is today: a role picker with three options gets search just like the activity-type filter with dozens, because typing beats scanning and lists grow. Give items a `label` and `value`; put other text people search by (slugs, emails, raw keys, fingerprints) in `keywords`, and use `renderItem`/`renderValue` for richer rows. Include "All …" filter options as ordinary items. Always pass `searchPlaceholder` and an `emptyMessage` naming the thing ("No matching roles."). In react-hook-form fields with `mode: "onTouched"`, call `field.onBlur()` from `onOpenChange` when it closes, not on trigger blur. Plain `Select` is only for compact controls whose options are settings rather than things to find: page size and sort order. Free-text inputs with suggestions use `Autocomplete`; multi-select uses the `Combobox` chips primitives.
- Catalog icons (plans, OS categories, OS families) are data, never hardcoded by slug. They are stored as a reference string (`glyph:<key>`, `logo:<key>` or `image:<uuid>`, see `@/modules/catalog/schemas/icon`) and rendered with `CatalogIcon` or `getPlanIcon`/`getFamilyIcon`/`getCategoryIcon` from `@/modules/catalog/ui/catalog-icon`. Admins pick them with `CatalogIconField`. A new built-in glyph goes in `CATALOG_GLYPHS` and `CATALOG_GLYPH_COMPONENTS`; a new built-in logo goes in `CATALOG_LOGOS` with its SVG in `public/catalog/logos/` (a test checks they match).
- Date and time fields use `DateTimePicker` (`@/components/date-time-picker`), not `<Input type="datetime-local">`. On desktop it reads natural language ("in 2 weeks", "friday 5pm") and has a calendar, time and presets in a popover; on phones it falls back to the system picker. Value is `Date | null`; pass `placeholder` saying what empty means ("Never", "Now"), `presets` (`EXPIRY_PRESETS`, `SCHEDULE_PRESETS` or your own phrases) and `min`/`max` from `useNow()` (never `new Date()` in render). Block submit while `onValidityChange` reports `false`. Durations sent to the server are an `expiresAt` date checked with `expiresInSeconds` from `@/lib/expiry`, not a day count.
- Dialogs use `ResponsiveDialog` (`@/components/ui/responsive-dialog`): a dialog on desktop, a bottom drawer on phones. Don't import `Dialog` or `AlertDialog` directly in feature code. Use `ResponsiveDialogBody` for the scrolling middle and `ResponsiveDialogForm` to wrap header, body and footer in a form; don't hand-pad or add `max-md:` hacks for the drawer (use `mobileClassName`/`desktopClassName` if needed). `ResponsiveDialogAction` does not close on click unless `closeOnClick` is set, so async actions close themselves on success.
- Destructive actions confirm with `<ResponsiveDialog variant="alert">` (with `ResponsiveDialogMedia variant="destructive"` for the icon). Every view that shows data designs all five states (see below). Layouts must work down to phone width.
- Prefetch server-side with `HydrateClient` + `api.<proc>.prefetch()` and read with `useSuspenseQuery` where the page prefetches.

### Every data view has five states

A view that shows data is not done when the loaded state looks right. Build and check all five: **loading, empty, error, overflow and loaded**. Users see every one of them, and loading always comes first.

**Loading**

- Keep the page, swap only the box. The page header, tabs, sub-nav, filters, column headers and labels are already known, so they stay on screen; only the region waiting on data shows a loading state. `loading.tsx` files and `Suspense` fallbacks render the surrounding chrome plus a skeleton, never a lone full-page spinner. Put `Suspense` boundaries around the data region, not around the whole page.
- Skeletons are built from the real content (see `InstanceListSkeleton`): same card size, row height, columns and responsive breakpoints, so nothing jumps when the data arrives. Only grey out what is actually waiting on data; static text renders as real text. A change to a list's or card's layout updates its skeleton in the same change.
- Spinners are for small in-place waits (inside a button, a panel refresh). Most requests finish in well under a second, and a spinner that blinks on and off looks broken: show it only after ~500ms, and once shown keep it for at least ~200ms.
- Never take away what the user already has. Changing a filter, page or search keeps the previous rows on screen (`placeholderData: keepPreviousData`), dimmed or with a small inline indicator, until the new ones arrive; it does not fall back to the skeleton. Background refetches show nothing.
- Long waits (provisioning, template builds, reconciles, first syncs) say what is happening and how far along it is (current step, "2 of 4", progress), not just an endless spinner. This is the same live status the "Long-running or background work" rule below asks for.
- "Not loaded yet" and "the server said none" are different states. Don't default query data to `[]` (`const rows = query.data ?? []`) before deciding what to render: every returning user briefly sees the empty state, and a failed request keeps showing it as if it were true. Branch on `isPending` and `isError` first, or use `useSuspenseQuery`. A `?? []` is only fine when the value feeds a control with its own loading state (e.g. autocomplete suggestions).

**Empty**: a list can be empty for different reasons, and each gets its own message (all built with `Empty`):

- **Nothing yet** (first use): a short title of three or four words ("No instances yet"), one sentence on what goes here and how it gets here, and one primary button that does exactly that ("Create instance"). Show the button only if the user has the permission; otherwise say who can do it.
- **No results** for a search or filter: show what was searched for ("No instances match 'web-01'") and a button that clears the search or filters. Never show the first-use state with its create button here.
- **All clear** (no pending invitations, no drift, no failed jobs): say so plainly and positively ("No drift. Everything matches Proxmox."); this is good news, not a missing feature.

**Error** (with the placement rules under "User feedback" below):

- Say what failed in plain words and whose fault it is, so users know it wasn't them ("Couldn't reach Proxmox. This is a problem on our side."), never just "Something went wrong". Always offer "Try again" (`refetch`). Put technical detail (the server or Proxmox message, a job id, a UPID) underneath in monospace with a copy button, so nobody has to retype it into a support request. The admin `QueryError` is the starting point.
- Only break the box that broke. Every region with its own query (a status card, a chart, a side panel) has its own error state; a failing secondary query must not replace a page or panel whose other parts loaded fine.
- Partial failures say how much failed and offer an action for the failed part ("1 of 5 nodes unreachable" with that node's action), not a blanket "Sync failed". Also mark the affected item where it is displayed (a warning badge on the row, node or nav item), so the problem stays visible after the user moves on.

**Overflow and missing data**: test with imperfect, real-world data, not the tidy values of a mockup:

- Long unbroken strings (hostnames, domains, slugs, emails, fingerprints, ids) have nowhere to break and run out of their container. Truncate them or let them wrap anywhere (`wrap-anywhere`); for names that matter, clamp to two lines (`line-clamp-2`) and show the full value in a tooltip or on the detail page.
- `truncate` does nothing when the box around the text won't shrink below its content: give the shrinking flex/grid child `min-w-0` and the neighbour that must stay visible (a balance, badge or action) `shrink-0`. Check that the ellipsis actually appears.
- The same goes for grids: a grid without `grid-cols-*` gets an implicit column as wide as its widest content, so one long fingerprint pushes every row (and its action buttons) out of the card. Responsive grids start from `grid-cols-1` (`minmax(0, 1fr)`): `grid grid-cols-1 @2xl:grid-cols-2`, never `grid @2xl:grid-cols-2`.
- Missing values never render as `undefined`, `null`, `NaN` or `Invalid Date`. Show "—" or a word that says what empty means ("Not set", "Never"), fall back to a sensible default icon, and leave missing numbers out of totals instead of producing `NaN`.
- Big numbers must not squeeze their labels: exact below 1,000, compact above (`Intl.NumberFormat` with `notation: "compact"`), and units through the existing format helpers (`formatBytes`, `formatMemory`). Columns of numbers use `tabular-nums`.
- Counts give zero, one and many their own words: `plural()` from `@/helpers/plural` for "1 instance" / "3 instances", and words instead of "0 …" where it reads better ("No matching instances"). Never "1 results".

### User feedback: no toasts by default

Do not call `toast.*` (sonner) for feedback. A toast shows up far from what the user clicked, disappears before it is read, is easy to miss on phones and tells the user nothing the UI couldn't show itself. Show the outcome where the user's attention already is, and let the changed UI be the confirmation.

- **In progress:** the control that started the action shows it. The button is disabled, shows a `Spinner` and a present-tense label ("Saving…", "Deleting…"); a row or card being changed shows its pending state in place. Don't block the whole page for one action. The button keeps its width so the layout doesn't jump, and ignores further clicks until the server answers, so an impatient double click never creates two instances.
- **Success:** the result is the feedback, so don't announce it again.
  - Create: navigate to the new item, or close the dialog and let the new row appear in the list.
  - Update in a form: the form returns to a clean state (Save disabled until something changes again), and the Save button can briefly show a check icon and "Saved" for about 2s before going back to normal.
  - Toggle, switch, select: the control itself shows the new state. Update optimistically where it is safe (cheap, reversible changes that almost never fail, such as a checkbox or reordering rules), and roll back with an inline error if the mutation fails. Never apply deletes, power actions, provisioning or restores optimistically: wait for the server.
  - Delete: the confirm dialog closes and the item is gone from the list, or the user lands on the parent page.
  - Copy to clipboard: the copy button swaps its icon to a check for about 2s.
- **Errors:** show them next to what failed and keep the user's input.
  - Field validation and server errors that belong to a field: `FieldError` under that field (map server errors onto fields with the form's `setError`).
  - Don't flag a field while the user is still typing in it for the first time. Forms use react-hook-form's `mode: "onTouched"`: validate when the user leaves the field, then re-validate on every change so the error clears the moment it is fixed.
  - Never signal an error or status by colour alone: invalid fields get `aria-invalid` and a `FieldError` message, and alerts and status badges carry an icon or text.
  - Other errors in a form or dialog: an `Alert variant="destructive"` inside the form, above the footer. The form or dialog stays open so the user can fix it and retry without retyping.
  - Errors from a row or card action: show them inline on that row or card, or as an `Alert` at the top of the section. Clear the error on the next attempt.
  - A query that fails to load: an error state in place of the content (`Empty` or `Alert` with a retry button), never a blank area plus a toast.
- **Long-running or background work** (BullMQ jobs, power actions, backups, provisioning): show the live status where the resource is displayed (status `Badge`, progress, "Started 2 min ago"), and leave completion to notifications and the activity log.
- **Information the user must keep** (a new API key secret, a generated private key): show it in the dialog with a copy button and a warning that it will not be shown again; never in a toast.

A toast is allowed only when the outcome has no place on screen: the action finishes after the user has left the view that started it and the new view cannot show the result, or an event arrives that no visible part of the page reflects. Every remaining `toast.*` call needs a comment directly above it saying why the UI cannot show it (`// toast: <reason>`). `toast.success` is almost never justified. When you touch a file that still uses toasts for ordinary feedback, replace them with the patterns above.

## Code style gotchas

- Oxlint `perfectionist` is on: object keys (including tRPC router keys) are naturally sorted, and imports are ordered. Run `bunx vp lint src` and fix instead of disabling rules.
- After writing template literals, check that `${...}` survived intact.
- No `import("...")` type annotations; use `import type`.
- Named functions are function declarations: `function name() {}`, not `const name = () => {}`. This covers components, hooks, helpers, handlers inside components and server code. Arrow functions are fine where a declaration isn't possible or doesn't fit: inline callbacks (`.map((x) => ...)`, `onClick={() => ...}`), a `const` that needs a type annotation a declaration can't take, or code that relies on lexical `this`. An arrow that only returns an object literal, `const name = () => ({ ... })`, is also fine and preferred over `function name() { return { ... } }`. When you touch a file that still has `const name = () => {}` with a block body, convert it to a function declaration.

## Definition of done

1. Format, lint and `tsc` are clean; tests pass (or you state why they could not run).
2. New permissions are in the registry, enforced in the router, reflected in the UI, and tested.
3. Schema changes have a generated migration.
4. For UI work, the page was opened at desktop and phone width, including a low-permission user and the direct-URL denial page, and its loading, empty, error and overflow states were checked (throttle the network, use an empty org, make a query fail, use long names and missing values).
5. The summary lists what changed, anything the owner should double-check, and known caveats.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
