This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

---

---

# FinTrack phone app: project notes

Everything above is Expo's generic guidance. Everything below is specific to
this app and takes precedence.

## What this app is

**FinTrack** for iPhone: the same account and data as the website
(`../frontend`), talking to the same server (`../backend`). It is the part of
FinTrack you use standing in a shop or on the sofa: see what is left this
month, add an expense, tick bills as paid, update what the savings are worth.
What the months are built from (recurring bills, income, payment accounts,
categories, savings accounts) is changed on the Control tab, the same as on
the website's Control page.

Four tabs, the assistant, Settings behind a gear, and one button:

| Screen | File | What it shows |
| --- | --- | --- |
| Home | `src/app/(tabs)/index.tsx` | The standing figures first, each card drawn its own way (`src/components/HomeFigures.tsx`): the monthly sum (income, less recurring bills, is net monthly, with a bar of how income splits), then net worth with its trend and a bar of what it is made of (investments, savings, return, put in), then single portfolios each with its own return and trend (`src/components/Portfolios.tsx`), then left this month, bills still to pay (tap the circle to mark paid), spending pace, money health, categories, six months, insights |
| Month | `src/app/(tabs)/month.tsx` | Any month, and above all its money flows: what has to be put on each account and what each person has left (tap a row for the items behind it). Then categories (folded away until tapped), every expense by day (tap to change), income (tap to change or remove, "Add income" for a one-off: `src/components/IncomeSheet.tsx`), "add recurring". Tap the title for the month picker (`src/components/MonthPicker.tsx`) |
| Ask | `src/app/assistant.tsx` | The assistant: ask about your money, watch the team work, charts, saved chats. Opened from the middle of the tab bar; a screen of its own over the tabs, not a tab |
| Wealth | `src/app/(tabs)/wealth.tsx` | Net worth, value over time, each savings account (tap to record a new value, a deposit or a withdrawal; from there also rename, change kind, delete), "New account" |
| Control | `src/app/(tabs)/control.tsx` | What the months are built from, in five parts chosen from a row of pills: Bills (recurring), Income (recurring sources), Accounts (payment accounts, owner, "topped up from"), Categories (and the names inside each), Savings (savings and investment accounts). Each part: a summary, a "New …" button, a list; tap a row to change or remove |
| Settings | `src/app/(tabs)/settings.tsx` | Face ID lock, hide amounts, appearance, a row that opens the assistant's team, version, sign out. Not in the tab bar: opened with the gear on Home and Control, closed with its X |
| Assistant team | `src/app/assistant-team.tsx` | Which Claude model each member of the team runs on and how hard it thinks, web research on or off, and a test of the connection. Everyone can read it; only an admin can change it, and a change applies to everyone. Opened from Settings and from the Assistant's opening screen |
| + | `src/components/ExpenseSheet.tsx` | Add an expense from anywhere: amount, a name, category, account, day |

### The assistant

The same assistant as the website's, through the same server endpoints
(`../backend/app/api/chat.py`; the README's "The assistant" section explains
the team and the models). Nothing about Claude lives in the app: it sends a
question and draws the events that come back.

- `src/lib/api.ts` `apiStream` reads the answer as it arrives (one JSON event
  per `data:` line) with Expo's `fetch`, which streams on a phone.
- `src/lib/assistantStore.ts` holds the chat on screen and the answer underway
  **outside React**, so an answer keeps arriving when you leave the screen and
  the chat is as you left it when you come back. One answer at a time. Closing
  the connection (the stop button) makes the server stop and keep what it had.
- `src/components/assistant/`: `Turn.tsx` draws one answer (who is working,
  each step, queries and their rows, sources, charts, the text, follow-ups),
  `Markdown.tsx` turns the answer's text into views (only http(s) links open),
  `Orb.tsx` has the animated mark and the light behind the screen.
- Animations use React Native's own `Animated` and `react-native-svg`
  gradients. Adding Reanimated, a blur or a gradient library means a new
  native build instead of an over-the-air update: not worth it for this.
- With "Hide amounts" on, every digit in an answer is a dot (`maskDigits`),
  and chart figures go through `useMoney()` like everywhere else.
- The team's models are chosen on the "Assistant team" screen with the same
  endpoints as the website (`/api/chat/settings`, and `/settings/test`, which
  sends each chosen model one tiny paid request). Changes are kept on the
  screen until Save.
- Sharing an answer uses the system share sheet (which has Copy). There is no
  clipboard module in the app.

### Control

The owner asked for this to be a place of its own, not rows inside Settings
(it was a "Control Center" on the first website). It is a tab; Settings gave
up its place in the bar for it.

- `src/lib/setup.ts` has every call (the same endpoints as the website's
  Control page: expense and income templates, accounts, categories and
  subcategories, savings accounts, a month's income).
- `src/components/Form.tsx` has the form pieces the pop-ups share (`TextField`,
  `AmountField`, `Select`, `RemoveLink`). `Select` is a folded row that opens a
  list of choices in a pop-up on top.
- `src/components/SavingsAccountForm.tsx` is used by both Control and Wealth.
- Other screens open Control on a part with `openControl("bills")`
  (`src/lib/nav.ts`); `openSettings(from)` opens Settings and remembers where
  to go back to.
- Removing a bill, an income source, a category or a name only switches it
  off on the server (expenses already recorded keep theirs). A payment
  account that has expenses cannot be deleted: the server's reason is shown.
  Deleting a savings account deletes its history with it.

### Portfolios on Home

The owner keeps several investment portfolios (one for the family, one for a
child) and wants each one's value and return on Home by itself, beside the
totals, to plan with. Home shows at most three investments and one savings
account, however many there are.

- The server decides which: `/api/dashboard/overview` carries
  `wealth.portfolios` (the chosen accounts with their figures, or the largest
  ones until something is chosen), and `PUT /api/savings/home` stores the
  choice. The limits (3 and 1) are the server's and come back in `limits`.
- `Portfolios.tsx` draws the card and the "Choose" pop-up. A bar under each
  investment shows what was put in and, beside it, the gain (or inside it, the
  loss); all bars share one scale.
- Each shown account carries `history` (month-end value over the last year);
  the row draws it as a trend (`AreaSpark` in `charts.tsx`). An older server
  sends none, and the row then shows the put-in-and-gained bar instead.
- One colour per thing on Home, from `homeColors(theme)`: income, recurring
  bills, investments, savings. Marks only; words stay in the text colours.
- With amounts hidden the trends are not drawn (their shape gives the figures
  away); the split bars stay, like percentages do.
- The net worth card above it always counts every account.
- An older server sends no `portfolios`; the card is then left out.

### Adding an expense

An expense has no name column of its own. What it is called is its
subcategory (set up on Control), or else a name typed by hand, which the
server keeps in the expense's `subcategory` text. The sheet has one name
field for both: typing offers matching names from every category (picking one
sets the category too), and a name that matches nothing is saved as typed and
offered again next time.

`/api/expenses/usage` says how often each category, subcategory and account
was used in the past year and lists the typed names. It only decides the
order: the six most used categories come first with "Show all" for the rest,
and a new expense starts on the account used last, or else most. If the
request fails the lists are in name order. A choice that has been made folds
down to one line with "Change".

The sheet does not ask whether an expense is paid, and the Month screen shows
nothing about paid or not: no filter, no circles, no "to pay" figure (the
owner asked for all three to go). A new expense is saved as paid; changing one
does not send the paid mark, so the server keeps what it has. Every expense in
a month counts on the Month screen, whatever its mark. Home still lists bills
that are not marked paid (they can only come from the website now) with a
circle that marks them paid.

### The Month screen: money flows

This is what the app is for: at the start of a month, see how much to move
onto each payment account, and what is left for each person afterwards.

- `src/lib/flows.ts` `buildFlows` turns the month's expenses and income and
  the list of accounts into the flows. Per account: what goes out, what lands
  on it, and what has to be put in (out minus what lands there by itself).
  Per person: income minus what their accounts pay. An account with "funded
  by" set on the website counts for the owner of the account that funds it
  (the chain is followed; a loop ends where it started). Expenses or income
  without an account fall under "No account".
- `src/components/MoneyFlows.tsx` draws the two cards. A row is one button
  (the "i" is part of it) that opens a pop-up: an account's items (tap one to
  change it) or a person's income and accounts (tap an account to go on to
  it). Bars grow in when they appear; a bar with money to move has bands of
  light marching along it (`FlowBar`), an account that pays for itself is
  grey and still.
- The figures are worked out in the app from what `/monthly/all-data` and
  `/api/accounts/` return. The server's own `owner_net` in that response
  counts only expenses marked paid, so it is not used here.
- "By category" is one line with a strip of the categories' shares until it
  is tapped.

### The month picker

`MonthPicker` is a pop-up with the years as a strip of small charts and the
chosen year's months as twelve tiles, each with a gauge of what the month
cost. The figures come from `/api/expenses/monthly/totals`; if that request
fails the picker still works, with empty tiles.

### Signing in and Face ID

- The password is typed once (`src/app/login.tsx`). The server's access token
  (short-lived) and refresh token (60 days, renewed each time it is used) are
  kept in the phone's encrypted storage (`src/lib/auth.tsx`, `storage.ts`).
  `src/lib/api.ts` renews the access token quietly when the server answers 401.
- After that the app opens with **Face ID** (`src/lib/lock.tsx`,
  `biometrics.ts`). The lock is on unless it was switched off in Settings; it
  can only be switched on after one successful Face ID. Settings also has
  "Ask again after being away": right away, 1 minute (the default) or 5 minutes.
- While the lock is on, the same cover hides the app whenever it is not in
  front, so amounts do not show in the app switcher.
- Face ID does not replace the password on the server: it guards the tokens
  already on the phone. Signing out deletes them, and then the password is
  needed again.

### The look

The website's design, as a phone app: the same colours (`src/lib/theme.ts`
mirrors `../frontend/src/styles/tokens.css`), dark by default, light when the
phone is light or Settings says so. Text is the system font. Amounts use
`NUM` (tabular digits) and go through `useMoney()` (`src/components/ui.tsx`),
which turns every amount into dots when "Hide amounts" is on.

Charts (`src/components/charts.tsx`) follow the website's rules: a category
keeps one colour everywhere (`src/lib/useCategoryColors.ts`), income is the
first series colour and spending the second, one scale per chart, and text is
never set in a series colour. A touch on a chart reads out the point under
the finger.

## Identifiers

| What | Value |
| --- | --- |
| App name | FinTrack |
| Expo slug / scheme | `fintrack` |
| Bundle identifier | `com.kamra34.fintrack` |
| Expo owner | `kamra34` |
| Server address | `https://agenticfintracker-production.up.railway.app` (`src/lib/config.ts`; Railway deploys the `main` branch) |
| Expo project | `@kamra34/fintrack`, id `5cc99292-cc63-4e7c-a29f-05cdcb709162` |
| Update channel | `production` |
| App Store Connect app id | `6848146215` (in `eas.json` as `ascAppId`) |

The package versions are the ones the owner's other two apps ship with
(`expo` 58.0.x). `expo-doctor` suggests newer 58.1 versions; move to them in a
change of their own, with a build the owner can test.

## Shipping

The server must be deployed before the app: Home needs
`/api/dashboard/overview` (with `wealth.portfolios` for the portfolios card), sign-in needs `/api/auth/refresh`, the assistant
needs `/api/chat/*`, the month picker `/api/expenses/monthly/totals` and the
expense sheet `/api/expenses/usage`.

1. Raise `APP_UPDATE` in `src/lib/version.ts` by one (Settings shows
   "version (build) · update N").
2. Run `npx tsc --noEmit` and `npx expo lint`.
3. From this folder (in a cloud session, on the environment that holds the
   Expo token, with `EXPO_TOKEN=proxy-injected` in front):
   - Only JavaScript changed:
     `EAS_NO_VCS=1 EAS_PROJECT_ROOT=$PWD npx eas-cli@latest update --channel production --platform ios --message "…" --non-interactive`
   - A new native module or a change in `app.json` (raise `version` in
     `app.json` too; `runtimeVersion` follows it):
     `EAS_NO_VCS=1 EAS_PROJECT_ROOT=$PWD EAS_BUILD_NO_EXPO_GO_WARNING=true npx eas-cli@latest build --platform ios --profile production --auto-submit --non-interactive --no-wait`
     then `npx eas-cli@latest build:view <id> --json` to follow it.

The very first build of the app cannot be made with the plain command: with
nobody at the keyboard, Expo's tool refuses to set up signing for a new app.
`scripts/eas-first-build.js` answers that one question (reuse the account's
certificate and App Store Connect key). It was written against eas-cli
27.11.0; install that version in a scratch folder and point `EAS_CLI_DIR` at
it. Apple lets no tool create the App Store Connect entry: the owner creates
it by hand for the bundle identifier, and its Apple ID then goes in `eas.json`.

Running EAS from inside `mobile/` with `EAS_NO_VCS=1 EAS_PROJECT_ROOT=$PWD`
uploads only this folder, not the whole repository.

## Checking your work without an iPhone

The app also builds for the browser, which is how it is tested here:

```bash
EXPO_PUBLIC_API_URL=http://localhost:8001 npx expo export --platform web
```

Serve `dist/` with any static server that answers unknown paths with
`index.html`, on an origin the backend allows (`ALLOWED_ORIGINS`).

- Open once with `?insets=59,34` to lay the screens out with an iPhone's
  status bar and home indicator.
- Face ID does not exist in a browser. Before the page loads, set
  `window.__testBiometrics = { available: true, authenticate: async () => true }`
  to stand in for it (return `false` to test a failed attempt).
- Going to the background is the page becoming hidden (`visibilitychange`).
- The browser keeps tabs that are not in front in the page; a phone does not.

The assistant can be tried without a Claude key by pointing the backend at a
stand-in: start it with `ANTHROPIC_BASE_URL` set to a local server that
speaks the Messages API's streaming format.

What the browser cannot show: the real Face ID prompt, the keyboard (also how
the assistant's question field moves above it), haptics, the share sheet, the
launch screen, over-the-air updates, and what happens to an answer underway
when the phone puts the app to sleep. Say plainly which of these a
change was not tested for.

## Things to know

- **Pop-ups are not system modals.** `Popup` (`src/components/Sheet.tsx`)
  draws through `SheetHost` in the root layout. A system modal would sit above
  the Face ID cover and show amounts on a locked app.
- **The Face ID prompt makes the app "inactive", not "background".** Only
  "background" counts as being away; otherwise unlocking would lock again.
- **Screens wait for the sign-in.** `useLoad` asks for nothing until
  `auth.status === "signedIn"`; a request sent a moment early goes out
  without a token.
- **After saving, call `dataChanged()`** (`src/lib/useLoad.ts`). Every screen
  that is showing data reloads quietly.
- **Money and dates are formatted by hand** (`src/lib/format.ts`), not with
  `Intl`, so every phone shows the same text.
- **`Alert.alert` does nothing in the browser build.** Ask with
  `confirmDestructive()` (`src/lib/confirm.ts`).
- Prefer plain `flex: 1` rows to wrapping grids for text of unknown length.
- **Settings is a tabs screen without a tab.** `TabBar` draws only the routes
  in its `TABS` map, so `settings` stays reachable (and keeps the bar under
  it) without a place in the bar.
- **The tab bar's Ask is not a tab.** It pushes `/assistant` over the tabs.
  That screen checks the sign-in itself, since the tabs' layout is not around it.
- **Say which choice is on twice**: `aria-checked` (`aria-selected` for a tab) and `accessibilityState`.
  The browser build reads only the first.
- **A screen title can be a button** (`Screen`'s `onTitlePress`): the Month
  title opens the month picker. It is then announced as a button, not a heading.
