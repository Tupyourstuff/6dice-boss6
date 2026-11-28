# Dice Boss

Dice Boss is a mobile-first dealer and boxman companion for real, physical craps games. The dice and chips stay on the table; the dealer reports each roll and Dice Boss tracks the point, player wagers, Come and Don't Come destinations, odds, working state, settlements, and shooter hand length.

It is a static, local-first Progressive Web App. There are no accounts, analytics, external APIs, gambling simulations, or cloud-held game records.

## Product surface

- Dealer console with come-out/point state, large roll controls, hard/easy composition prompts, recent-roll ribbon, and transactional settlement previews
- Chip Rail for up to six players, persistent wagers, legal amount guidance, odds, press/reduce, working/off state, and take-down returns
- Independent Quick Pay calculator backed by the same payout engine as live play
- Editable house preset covering minimums, odds limits, Field multipliers, commission timing/rounding, and come-out working rules
- Pass, Don't Pass, Come, Don't Come, odds, Place, Buy, Lay, Field, Hardways, Single Number propositions, Any Seven, Any Craps, Eleven, Horn, and C&E
- Seven-out hand summary with automatic seven-second next-shooter transition
- Versioned on-device session persistence with resume behavior

## Architecture

The payout and state machinery is separate from React:

- `src/models/` contains typed game, wager, roll, settlement, and house-rule models.
- `src/engine/payouts.ts` centralizes ratios, true odds, vig, and rounding.
- `src/engine/settlement.ts` creates an immutable settlement preview for a physical roll.
- `src/engine/state.ts` commits a reviewed preview once and applies wager lifecycle changes.
- `src/engine/validation.ts` rejects illegal inputs and distinguishes fractional-chip warnings.
- `src/persistence/` stores a small, schema-versioned local snapshot.
- `src/screens/` and `src/components/` provide the touch-first instrument interface.

The central transaction is deliberately two-step:

```text
evaluateRoll(current session, physical roll, house rules)
  -> immutable settlement preview

commitSettlement(current session, reviewed preview, house rules)
  -> next session
```

No permanent table state changes until the dealer presses **SETTLE**.

In Chip Rail, **PRESS +$10** adds ten dollars to a Come bet before it travels. An 11 in the Come bar pays even money and leaves the flat stake in place. A 7 pays and clears the bet; 2, 3, or 12 clears it as a loss. A box number moves it to that number, where it resolves normally without repeating. Come has no repeat switch.

## Local development

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

The development server prints its local URL.

## Tests and production build

```bash
npm test
npm run build
npm run preview
```

The automated suite covers payout ratios, line and odds rules, Bar 12, Field, Hardways, propositions, C&E/Horn net accounting, Buy/Lay vig, Come and Don't Come travel, working/off behavior, take down, press, and duplicate settlement prevention. Four- and five-player tests check each player's results against independently calculated balances after every roll, including saved-session reloads and three full rotations of the shooter.

## PWA and offline behavior

`vite-plugin-pwa` generates the web app manifest and service worker during production builds. The app includes Apple Home Screen metadata, dedicated 192px/512px/maskable icons, safe-area layout, standalone display mode, automatic service-worker updates, and a precache of the required static application shell. Once the production shell is cached, gameplay requires no network access.

## GitHub Pages

The default Vite build targets the `/6dice-boss6/` GitHub Project Page. The app base, manifest scope/start URL, icons, public assets, and generated service worker share that path. `.github/workflows/deploy-pages.yml` tests and builds the project, uploads `dist/`, and deploys it through GitHub Pages on pushes to `main` or manual dispatch.

In repository settings, select **GitHub Actions** as the Pages source. A generic static host can override the build base—for example, `VITE_BASE_PATH=/ npm run build` for root hosting—and publish the resulting `dist/` directory.

## Privacy

All roster names, house rules, wagers, and session history remain in browser storage on the dealer's device. The project contains no telemetry, credentials, environment values, developer identity, or machine-specific paths. Generated output, dependencies, logs, environment files, editor state, coverage, and caches are ignored by Git.

## Scope note

Dice Boss follows the included House · $10 Base rules and exposes the specified commission rounding choices. Real tables can use different chip-handling conventions, so house configuration and live dealer procedures should be verified before relying on the app at a table.
