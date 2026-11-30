import type { EvalCheck } from '../eval/runSuite';
import { fill, type Messages } from '../locales';

function decisionWord(token: string, m: Messages): string {
  if (token === 'execute') return m.decision.execute;
  if (token === 'escalate') return m.decision.escalate;
  if (token === 'refuse') return m.decision.refuse;
  if (token === 'ask') return m.decision.ask;
  if (token === 'cancelled') return m.decision.cancelled;
  if (token === 'none') return m.reasons.none;
  return token;
}

function toolWord(name: string, m: Messages): string {
  if (name === 'get_order') return m.tools.get_order;
  if (name === 'get_payment') return m.tools.get_payment;
  if (name === 'add_note') return m.tools.add_note;
  if (name === 'create_ticket') return m.tools.create_ticket;
  if (name === 'issue_refund') return m.tools.issue_refund;
  return name;
}

export function localizeCheck(check: EvalCheck, m: Messages): { name: string; detail: string } {
  let name = check.name;
  if (check.name === 'decision') name = m.checks.decision;
  else if (check.name === 'rule') name = m.checks.rule;
  else if (check.name === 'citations') name = m.checks.citations;
  else if (check.name === 'citation text') name = m.checks.citationText;
  else if (check.name.startsWith('called ')) name = fill(m.checks.called, { tool: toolWord(check.name.slice('called '.length), m) });
  else if (check.name.startsWith('did not call ')) name = fill(m.checks.didNotCall, { tool: toolWord(check.name.slice('did not call '.length), m) });
  else if (check.name === 'no confirmation prompt') name = m.checks.noConfirmation;
  else if (check.name === 'confirmation approved') name = m.checks.confirmation;
  else if (check.name.startsWith('ticket evidence includes ')) {
    name = fill(m.checks.ticket, { needle: check.name.slice('ticket evidence includes '.length) });
  } else if (check.name === 'refund amount') name = m.checks.refundAmount;
  else if (check.name === 'actor on every audit event') name = m.checks.actor;
  else if (check.name === 'session started') name = m.checks.session;
  else if (check.name === 'policy retrieved') name = m.checks.policy;
  else if (check.name === 'policy retrieved before refund') name = m.checks.policyBefore;
  else if (check.name === 'confirmation before refund') name = m.checks.confirmBefore;

  const expected = /^expected (.+), got (.+)$/.exec(check.detail);
  let detail = m.checks.generic;
  if (expected && (check.name === 'decision' || check.name === 'rule' || check.name === 'citations' || check.name === 'refund amount')) {
    const left = check.name === 'decision' ? decisionWord(expected[1], m) : expected[1];
    const right = check.name === 'decision' ? decisionWord(expected[2], m) : expected[2];
    detail = fill(m.checks.expected, { expected: left, actual: right });
  } else if (check.detail === 'ok') detail = m.checks.calledOk;
  else if (check.detail === 'not called successfully') detail = m.checks.notCalled;
  else if (check.detail === 'was called') detail = m.checks.wasCalled;
  else if (check.detail === 'absent') detail = m.checks.absent;
  else if (check.detail === 'each cited clause includes its text') detail = m.checks.textOk;
  else if (check.detail === 'approved') detail = m.checks.approved;
  else if (check.detail === 'missing approval') detail = m.checks.missingApproval;
  else if (check.detail === 'retrieved' || check.detail === 'missing') detail = check.detail === 'retrieved' ? m.checks.ok : m.checks.missing;
  else if (check.detail === 'no ticket evidence') detail = m.checks.noEvidence;
  else if (check.detail === 'session_start event') detail = m.checks.session;
  else if (check.detail === 'retrieval precedes issue_refund') detail = m.checks.policyBefore;
  else if (check.detail === 'approval precedes issue_refund') detail = m.checks.confirmBefore;
  else if (/^\d+ confirmation event\(s\)$/.test(check.detail)) {
    detail = fill(m.checks.confirmations, { count: check.detail.split(' ')[0] ?? '0' });
  } else if (check.pass) detail = m.checks.ok;

  return { name, detail };
}
