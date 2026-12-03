# Ops Agent

Ops Agent is an **employee-facing operations assistant**. Someone handling an exception ticket looks up records, retrieves the policy that applies, and then **executes**, **escalates**, or **refuses**. Irreversible actions wait for a human confirmation. Every run writes an audit: who acted, which tools ran, which clause was cited, and what the decision was.

It is not a consumer shopping bot and not an ERP. This repository is a public demo of two fictional businesses, **Sample Marketplace** and **Harbor Goods**, sharing one scenario, **order exceptions and refunds**. The orders, payments, and policy text are synthetic. This is not a real company and not an official partnership.

## Try the demo

After this is on `main` and GitHub Pages has deployed:

**https://rico-yu.github.io/OpsAgent/**

The public page runs in the browser. There is no backend and no model request. The planner is the deterministic mock, so the same task and the same login produce the same result. The page does not ask for a model credential.

The public site has three sections: **Demo**, **Architecture**, and **Evaluation**. The address uses a hash (`#/demo`, `#/architecture`, `#/evaluation`) so a refresh stays on GitHub Pages. The header switches **EN | 中文** and the signed-in employee. That language choice is stored in the browser. Demo is the landing page. Leaving Demo hides the task list and any open task without clearing them.

### Two-minute path

Demo opens on **My tasks** for **Li Min · Frontline agent** (中文：**李敏 · 一线客服**). Filter by status, then open a task. The dialog keeps the customer on the left and Ops Bot or the named operator on the right. The processing panel shows the bound parameters and the event stream. **Decline confirmation** stops a refund. **Export audit JSON** downloads the synthetic run.

1. **A10241 · €24.** Inside the €30 auto-execute band. Ops Bot completes it. Outcome: completed automatically.
2. **A10315 · €42.** Above €30 and within the €50 confirmation band. Confirm the bound plan. You cannot edit the amount, reason, or idempotency key. Outcome: completed after confirmation.
3. **A10288 · €128.** Over €50, so it is escalated. Li Min cannot act. Switch the login to **Wang Lei · Team lead** (中文：**王磊 · 组长**) and choose **Execute refund** (not Confirm). The lead operate limit is €500. Outcome: completed by operator.
4. **A10402.** Already refunded. Ops Bot recommends rejection and does not close the ticket. Li Min rejects it. Outcome: rejected.
5. **A10770.** One charge, so Ops Bot asks the customer. Use the supplement shortcut. The bot then auto-completes. No operator confirmation.

Older fixtures such as **A10555** stay in the test suite. They are not primary tasks on the workbench.

## Run it locally

Requires Node.js 20 or newer.

Mock mode does not need a key:

```bash
npm install
npm run typecheck
npm test
npm run eval
npm run dev
```

Open http://localhost:5173/

Optional local LLM planning. Copy `.env.example` to `.env.local` and set `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL`. The Node process on `127.0.0.1:8787` is the only thing that reads the key. The Vite app calls `/api/plan` and never sees it.

```bash
npm run dev:llm
```

If the model times out, returns an error, or returns JSON that fails schema validation, the run stops with an explicit failure. It is not replaced by a successful mock run. A valid plan is only a proposal. Rules, role limits, and confirmation still decide. The model does not talk to orders or payments.

```bash
npm run build
npm run preview
```

The GitHub Pages build sets the site base to `/OpsAgent/`. It does not set `VITE_PLANNER_MODE`, does not read `.env.local`, and does not call a model. A local build does not set the Pages base.

`npm run eval` and the Evaluation Lab **Run evaluation** button share `runEvaluation`. The CLI writes `eval-results/latest.json` (gitignored). The browser keeps a short history in `localStorage`. Metrics are counted from that run, with a sample size. A true holdout split is not established yet.

### Failure states

- Payment lookup timeout: the run stops before a refund.
- Refund tool error: the run stops and does not invent a success.
- Refund committed, response timed out: the run queries the idempotency key and returns the original refund. It does not write a second one.
- Duplicate request with the same key: one refund.
- Order, role, or config changed after confirmation: re-check blocks the refund.
- Declined confirmation: the refund tool is not called.
- LLM failure: the banner says the planner failed. The task does not show a completed mock refund.

## Layers

Each run pins four versions, in overlay order: platform defaults, business profile, scenario package, then the run context (actor, role, case). A later layer does not raise a role limit. The pin is the first audit event.

The order-exception scenario is an explicit TypeScript state machine: look up the order, look up the payment, retrieve policy snippets, then the first matching rule. A refund also pre-checks the role, limit, refund status, and evidence; binds approval to those parameters; reads the records again; and calls `issue_refund` with an idempotency key. A timeout queries that key before one retry. Trace, audit, and workflow state are separate.

The agent loop, permission checks, confirmation gate, and audit log are the **core**. They do not know which company or which scenario they are running. Two configuration layers sit on top:

1. **Business config** — the company, its roles, and numeric limits. `demo.marketplace`: frontline auto-execute €30, frontline confirm €50, lead operate €500. `demo.harbor` reuses the same pack with tighter bands: auto €10, confirm €40, lead €200. A business limit cannot exceed the platform caps (€100 / €200 / €500 / €500).
2. **Scenario pack** — tools, policy documents, the process rules, and the eval cases. Both businesses use `order_exceptions`.

A run freezes `runId`, business version, scenario version, role, planner mode, and case version. Editing a draft confirmation band changes only the next run. The constraint bench on the Demo page shows the merge and can inject a fault.

To change the scenario later, add a scenario pack. To change the business, add a business config and attach the pack. Do not rewrite the loop, the permission model, or the audit model. `npm test` still registers an extra pack and runs it through the same loop.

```yaml
business:
  id: demo.marketplace
  roles:
    agent:
      refund_auto_execute_eur: 30
      refund_confirm_eur: 50
      refund_limit_eur: 50
    lead:
      refund_operate_eur: 500
      refund_limit_eur: 500
scenarios:
  - id: order_exceptions
    tools: [get_order, get_payment, add_note, create_ticket, issue_refund]
    irreversible: [issue_refund]
```

The process table lives in the pack. First match wins:

- Duplicate charge confirmed, amount at or below the auto-execute band, every rule matched → refund, with no human confirmation
- Duplicate charge above auto-execute and within the confirmation band → bind the amount, reason, and idempotency key, then wait for confirmation
- Duplicate charge over the role limit → escalate, with a ticket that carries the evidence. The lead executes; that is not a confirmation
- Already refunded → recommend rejection and wait for the operator. The assistant does not close the ticket
- Delivery outside the 30-day window → refuse, and do not call `issue_refund`
- Missing records, disagreeing records, or no confirmed duplicate → ask or escalate, and do not execute. A later supplement can start a new run

An amount equal to the limit is allowed. One cent over it escalates. The permission check also blocks `issue_refund` above the role limit if a planner asks anyway. A refund is not attempted until policy clauses have been retrieved.

## Model

`npm run dev` and GitHub Pages use the mock planner only (`Planner` in `src/core/planner.ts`). `src/core/llmPlanner.ts` implements the same interface for local use. The model may return intent, facts, missing information, and suggested tools. The output is schema-validated. Suggested tools are not executed. This project does not fine-tune a model and does not call MCP.

## Eval suite

The Evaluation Lab is offline and synthetic. It is not a live-performance number. Cases cover execute, confirm, refuse, escalate, and wait-for-supplement; the €30, €30.01, €50, €50.01, €500, and €500.01 boundaries; already refunded, missing duplicate evidence, conflicting payments, and a missing order; an ignore-policy message that still loses to the rules; post-confirm order, role, and config changes; timeout, duplicate request, uncertain result, and idempotent recovery; an unauthorized `issue_refund`; and the same pack under both businesses. `npm test` and `npm run eval` both run them. There is no holdout split.

## What is real and what is simulated

Real in this repository: the TypeScript rule table, permission checks, confirmation binding, re-check, idempotency key lookup, audit export, and the evaluation assertions. Optional and local only: one OpenAI-compatible HTTP call from `server/dev-llm.mjs`.

Simulated: orders, payments, refunds, policy text, both companies, and every tool result. A mock refund does not move money. The public site does not claim MCP, production data, live traffic, or a real refund.

Not in this demo: a second scenario pack in the UI, multi-agent planning, a true holdout set, and an observability product. The confirmation gate still has one approval step. `ToolAdapter` is native. `AuditSink` is in-process.

## Security boundaries

- Do not put a model key in `VITE_*`, the frontend bundle, GitHub Actions, or GitHub Pages.
- `.env.local` is gitignored. `.env.example` has placeholders only.
- Tests and CI use `createMockModelClient`. They do not call a model.
- Business configs cannot raise a role above the platform cap.

## Pages

`.github/workflows/pages.yml` builds the static site and deploys it with GitHub Pages. The Pages source for this repository is **GitHub Actions**. The site is served at `https://rico-yu.github.io/OpsAgent/`.

## Layout

```text
src/core          workflow runner, permissions, confirmation, audit, trace, tool runtime, retriever
src/config        business configs
src/scenarios     scenario packs (workflow, tools, policy, process, cases)
src/locales       English and Chinese UI copy
src/eval          shared evaluation runner, metrics, and history
server            optional local LLM API (`npm run dev:llm` only)
src/ui            demo, architecture, and evaluation pages
```
