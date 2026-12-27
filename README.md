# Mediary

[Open Mediary](https://mediary.embarko.app) · [Local setup](#local-setup) · [Sandbox walkthrough](#sandbox-walkthrough)

Mediary helps a client and a contractor agree on a job, track scope changes and review delivery before deciding how to split the budget. Both participants sign the same agreement version. The mediator can flag weak evidence, explain a proposal aloud and draft a settlement. Participants decide what to accept.

### Sandbox walkthrough

1. Sign in with two different verified accounts in separate browser profiles. Create a quest as either participant and invite the other account by email. The recipient accepts under **Invitations**.
2. Compile two deliverables, for example a design preview and final source files. On a ₹1,000 quest, set ₹400 for the first milestone. Both people approve the same version.
3. The task giver opens test Checkout on a Stripe-enabled server. Confirm the **Sandbox** label and use [Stripe test details](https://docs.stripe.com/testing). The server verifies the exact session, payer, amount and agreement or amendment before recording funding. A cancelled or unpaid session leaves the balance unchanged.
4. The task taker adds evidence for the first item and requests a partial release. The task giver can ask for revisions or approve ₹400. The balance is now ₹600.
5. Deliver the remaining work. Review the evidence, propose a split of the remaining funds and approve from both accounts. A ₹500 release and ₹100 refund produce a ₹900 total release, ₹100 refund and zero held.

Stripe funds the sandbox session only. Milestone releases, refunds and final settlement are recorded in Mediary’s simulated ledger. There is no bank payout or real escrow.

### Local setup

Use Node.js 22 or later. Run `npm ci`, copy `.env.example` to `.env.local` if missing, then run `npm run dev`. Open [127.0.0.1:5173](http://127.0.0.1:5173). The API runs on port 8787. Run `npm run check` for the tests and frontend build.

- **Identity and data.** For shared quests, configure the matching public Supabase URL and anonymous key, server URL and service role key. Apply the numbered migrations in `supabase/` in order on a new project. Configure auth redirects for the local and hosted origins. Service credentials belong exclusively on the server.
- **Avatar.** Supply a licensed model at `public/avatars/mediary.vrm` and a compatible talking clip at `public/avatars/Talking (1).fbx`. Private model and animation binaries are excluded from source control. The hosted installation includes the owner's approved files.
- **AI and speech.** Set the provider and voice variables documented in `.env.example`. Only use fabricated data when testing. Paid API usage depends on provider settings.
- **Agent drafts.** In Create a quest, enter a brief or connect a trusted HTTP MCP client using the temporary configuration. Call `fill_quest` with the role, title, amount in rupees and description. The pairing is single-use, expires after ten minutes, and is held in the current server process. Review the populated fields before inviting anyone.
- **Stripe test mode.** For the paired Windows CLI installed in the local Mediary tools folder, set `STRIPE_SANDBOX_CLI=1` and `APP_ORIGIN=http://127.0.0.1:5173`. For a hosted sandbox use `STRIPE_TEST_SECRET_KEY` privately on the server and its HTTPS origin. Live Stripe keys are rejected. With Stripe disabled the app simulates funding.

### Project map

- `server/deals.mjs` implements agreements, milestones, reviews, disputes and the ledger. `server/quests.mjs` enforces Supabase membership and revision checks.
- `server/checkout.mjs` persists pending payments, handles retries and verifies Checkout results. `server/stripe.mjs` provides the sandbox adapter.
- `src/` contains the React interface, VRM rendering, voice and participant tools. `tests/` covers API permissions, accounting, evidence, agent drafts and provider validation.
- `npm run build` generates the Vite frontend. The Node API also serves that build. Hosted mode requires private Supabase configuration.
