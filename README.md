# Ops Agent

Ops Agent is an **employee-facing operations assistant**. Someone handling an exception ticket looks up records, retrieves the policy that applies, and then **executes**, **escalates**, or **refuses**. Irreversible actions wait for a human confirmation. Every run writes an audit: who acted, which tools ran, which clause was cited, and what the decision was.

It is not a consumer shopping bot and not an ERP. This repository is a public demo of one fictional business, **Sample Marketplace**, and one scenario, **order exceptions and refunds**. The orders, payments, and policy text are synthetic. This is not a real company and not an official partnership.

## Try the demo

After this is on `main` and GitHub Pages has deployed:

**https://rico-yu.github.io/OpsAgent/**

The page runs in the browser. There is no backend. The planner is deterministic, so the same task and the same login always produce the same result. The page does not ask for a model credential.

The public site has three sections: **Demo**, **Architecture**, and **Evaluation**. The address uses a hash (`#/demo`, `#/architecture`, `#/evaluation`) so a refresh stays on GitHub Pages. The header switches **EN | 中文** and the signed-in employee. That language choice is stored in the browser. Demo is the landing page. Leaving Demo hides the task list and any open task without clearing them.

### Two-minute path

Demo opens on **My tasks** for **李敏 · Frontline**. Filter by status, then open a task. The dialog keeps the customer on the left and Ops Bot or the named operator on the right. The processing panel is on the right.

1. **A10241 · €24.** Inside the €30 auto-execute band. Ops Bot completes it. Outcome: completed automatically.
2. **A10315 · €42.** Above €30 and within the €50 confirmation band. Confirm the bound plan. You cannot edit the amount, reason, or idempotency key. Outcome: completed after confirmation.
3. **A10288 · €128.** Over €50, so it is escalated. 李敏 cannot act. Switch the login to **王磊 · Lead** and choose **Execute refund** (not Confirm). The lead operate limit is €500. Outcome: completed by operator.
4. **A10402.** Already refunded. Ops Bot recommends rejection and does not close the ticket. 李敏 rejects it. Outcome: rejected.
5. **A10770.** One charge, so Ops Bot asks the customer. Use the supplement shortcut. The bot then auto-completes. No operator confirmation.

Older fixtures such as **A10555** stay in the test suite. They are not primary tasks on the workbench.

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

1. **Business config** — the company, its roles, and numeric limits. V1 ships `demo.marketplace`: frontline auto-execute €30, frontline confirm €50, lead operate €500.
2. **Scenario pack** — tools, policy documents, the process rules, and the eval cases. V1 ships `order_exceptions`.

To change the scenario later, add a scenario pack. To change the business, add a business config and attach packs. Do not rewrite the loop, the permission model, or the audit model. The loader already accepts more than one of each. V1 only fills one business and one scenario. `npm test` registers a second pack and runs it through the same loop.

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

The public site uses the mock planner only (`Planner` in `src/core/planner.ts`). A live model can be added later by implementing that same interface and calling an API from a host that holds the credential. `src/core/llmPlanner.ts` is that unused adapter. This project does not fine-tune a model.

## Eval suite

Gold cases cover auto-execute, confirmation, operator execution, escalation, rejection, and ask, including the €30 / €50 / €500 boundaries and the A10288 login switch. `npm test` runs them. The Evaluation page explains the standards, the synthetic splits, and the iteration loop, and shows one confirmation example. **Re-run synthetic checks** runs the same gold split in the browser.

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
