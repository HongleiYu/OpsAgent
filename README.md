# Ops Agent

Ops Agent is an **employee-facing operations assistant**. Someone handling an exception ticket looks up records, retrieves the policy that applies, and then **executes**, **escalates**, or **refuses**. Irreversible actions wait for a human confirmation. Every run writes an audit: who acted, which tools ran, which clause was cited, and what the decision was.

It is not a consumer shopping bot and not an ERP. This repository is a public demo of one fictional business, **Sample Marketplace**, and one scenario, **order exceptions and refunds**. The orders, payments, and policy text are synthetic. This is not a real company and not an official partnership.

## Try the demo

After this is on `main` and GitHub Pages has deployed:

**https://rico-yu.github.io/OpsAgent/**

The page runs in the browser. There is no backend. The planner is deterministic, so the same case and the same role always produce the same result. The page does not ask for a model credential.

The public site has three pages: **Demo**, **Architecture**, and **Evaluation**. The address uses a hash (`#/demo`, `#/architecture`, `#/evaluation`) so a refresh stays on GitHub Pages. The header switches **EN | 中文**. That choice is stored in the browser. Demo is the landing page.

### Four scenes

The demo shows one scene at a time. Buttons pick the others. The conversation is on the left. The run trace and the audit are on the right. Each scene says which flow it is demonstrating, then waits for a click or a typed step.

1. **Within-limit refund.** Frontline agent, **A10241 · duplicate €36.50**. Structured rules pass, then the irreversible-action safety sequence: preview, confirm, re-check, idempotent mock refund, audit.
2. **Over-limit, then team lead.** **A10288 · duplicate €128**, one scene and two roles. The frontline agent must escalate because €128 is over €50. The same scene then continues as the team lead, who can approve within €500. The role switch is a demo. It is not a real authorization.
3. **Already refunded.** **A10402**. The rule refuses a second refund. The refund tool is not called.
4. **Not enough evidence.** **A10770**. The duplicate cannot be identified, so the agent asks and does not refund.

Other fixtures, including the out-of-window order A10555, stay in the scenario pack for tests. They are not scenes on the page.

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

Gold cases cover execute, escalate, refuse, and ask, including the role-limit boundary and the A10288 role switch. `npm test` runs the full set. The Evaluation page explains the standards, the dataset split, and the iteration loop, and shows A10288 as one synthetic example. It does not list every case.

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
