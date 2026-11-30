# Ops Agent

Ops Agent is an **employee-facing operations assistant**. Someone handling an exception ticket looks up records, retrieves the policy that applies, and then **executes**, **escalates**, or **refuses**. Irreversible actions wait for a human confirmation. Every run writes an audit: who acted, which tools ran, which clause was cited, and what the decision was.

It is not a consumer shopping bot and not an ERP. This repository is a public demo of one fictional business, **Sample Marketplace**, and one scenario, **order exceptions and refunds**. The orders, payments, and policy text are synthetic. This is not a real company and not an official partnership.

## Try the demo

After this is on `main` and GitHub Pages has deployed:

**https://rico-yu.github.io/OpsAgent/**

The page runs in the browser. There is no backend. The planner is deterministic, so the same case and the same role always produce the same result. The page does not ask for a model credential.

The public site has three pages: **Demo**, **Architecture**, and **Evaluation**. The address uses a hash (`#/demo`, `#/architecture`, `#/evaluation`) so a refresh stays on GitHub Pages. The header switches **EN | 中文**. That choice is stored in the browser. Demo is the landing page.

### Two-minute path

The step bar under the scene toolbar jumps the case and the role:

1. **Execute.** Frontline agent, **A10241 · duplicate €36.50**. Approve the mock refund. The audit cites the duplicate-charge clause.
2. **Escalate.** Frontline agent, **A10288 · duplicate €128**. €128 is over the €50 limit, so the agent opens a supervisor ticket and does not refund.
3. **Team lead.** Same **A10288**, team lead (€500). Approve the mock refund. The order did not change; the role limit did.
4. **Refuse.** **A10402 · already refunded**. The agent cites that clause and does not call the refund tool. **A10555** is the other refusal: the duplicate is real, but delivery is outside the 30-day window. **A10770** is the insufficient-evidence case (there is no A10310).
5. **Audit and eval.** Open the audit for this run, then open Evaluation and re-run the suite.

Other cases on the page: an amount over the lead limit, records that disagree, a charge with no duplicate, and an unknown order id. Those ask or escalate, and they do not refund.

## Run it locally

Requires Node.js 20 or newer.

```bash
npm install
npm test
npm run dev
```

Open http://localhost:5173/

```bash
npm run build
npm run preview
```

The GitHub Pages build sets the site base to `/OpsAgent/`. A local build does not.

## Layers

Each run pins four versions, in overlay order: platform defaults, business profile, scenario package, then the run context (actor, role, case). A later layer does not raise a role limit. The pin is the first audit event.

The order-exception scenario is an explicit TypeScript state machine: look up the order, look up the payment, retrieve policy snippets, then the first matching rule. A refund also pre-checks the role, limit, refund status, and evidence; binds approval to those parameters; reads the records again; and calls `issue_refund` with an idempotency key. A timeout queries that key before one retry. Trace, audit, and workflow state are separate.

The agent loop, permission checks, confirmation gate, and audit log are the **core**. They do not know which company or which scenario they are running. Two configuration layers sit on top:

1. **Business config** — the company, its roles, and numeric limits. V1 ships `demo.marketplace`: frontline agent `refund_limit_eur: 50`, team lead `refund_limit_eur: 500`.
2. **Scenario pack** — tools, policy documents, the process rules, and the eval cases. V1 ships `order_exceptions`.

To change the scenario later, add a scenario pack. To change the business, add a business config and attach packs. Do not rewrite the loop, the permission model, or the audit model. The loader already accepts more than one of each. V1 only fills one business and one scenario. `npm test` registers a second pack and runs it through the same loop.

```yaml
business:
  id: demo.marketplace
  roles:
    agent:
      refund_limit_eur: 50
    lead:
      refund_limit_eur: 500
scenarios:
  - id: order_exceptions
    tools: [get_order, get_payment, add_note, create_ticket, issue_refund]
    irreversible: [issue_refund]
```

The process table lives in the pack. First match wins:

- Duplicate charge confirmed, and the amount is within the role limit → refund, after confirmation
- Duplicate charge over the role limit → escalate, with a ticket that carries the evidence
- Already refunded, or delivery outside the 30-day window → refuse, and do not call `issue_refund`
- Missing records, disagreeing records, or no confirmed duplicate → ask or escalate, and do not execute

An amount equal to the limit is allowed. One cent over it escalates. The permission check also blocks `issue_refund` above the role limit if a planner asks anyway. A refund is not attempted until policy clauses have been retrieved.

## Model

The public site uses the mock planner only (`Planner` in `src/core/planner.ts`). A live model can be added later by implementing that same interface and calling an API from a host that holds the credential. `src/core/llmPlanner.ts` is that unused adapter. This project does not fine-tune a model.

## Eval suite

Gold cases cover execute, escalate, refuse, and ask, including the role-limit boundary and the A10288 role switch. `npm test` runs them. **Re-run evals** on the Evaluation page runs the same checks in the browser.

## What is not in V1

A second scenario, a second company in the demo UI, MCP tools, an eval dashboard in CI, and an observability product are later work. The confirmation gate already carries an approval chain (one step today). Tools already go through a `ToolAdapter` (`native` today, `mcp` later). Audit events already go through an `AuditSink`. Those are the seams. V1 does not build the later products on top of them.

There is no SAP or ERP skin, no advertising, and no real customer data.

## Pages

`.github/workflows/pages.yml` builds the static site and deploys it with GitHub Pages. The Pages source for this repository is **GitHub Actions**. The site is served at `https://rico-yu.github.io/OpsAgent/`.

## Layout

```text
src/core          workflow runner, permissions, confirmation, audit, trace, tool runtime, retriever
src/config        business configs
src/scenarios     scenario packs (workflow, tools, policy, process, cases)
src/locales       English and Chinese UI copy
src/eval          re-runnable gold cases
src/ui            demo, architecture, and evaluation pages
```
