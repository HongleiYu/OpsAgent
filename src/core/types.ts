/**
 * Core types for the operations agent.
 *
 * The loop, permission checks, confirmation gate, and audit log depend only on
 * these types. Company data lives in a business config. Tools, policy text,
 * process rules, and eval cases live in a scenario pack.
 *
 * Reserved for later versions (not productized in V1):
 * - V2 multi-step approval reuses `ProposedAction.approval.chain`.
 * - V3 MCP tools implement `ToolAdapter` with `protocol: 'mcp'`.
 * - V3 observability and eval dashboards consume `AuditEvent` via `AuditSink`.
 */

export type Decision = 'execute' | 'escalate' | 'refuse' | 'ask';

export type SessionDecision = Decision | 'cancelled';

export type PlannerMode = 'mock' | 'llm';

/** Structured proposal from a model. The control layer may ignore the suggested tools. */
export interface PlanProposal {
  intent: string;
  facts: Record<string, unknown>;
  missing: string[];
  suggestedActions: Array<{ action: string; reason: string }>;
  suggestedTools: Array<{ tool: string; params: Record<string, unknown> }>;
}

/** Display copy. Structured ids, enums, and amounts stay outside these strings. */
export interface BilingualText {
  en: string;
  'zh-CN': string;
}

export type ExceptionKind =
  | 'duplicate_charge'
  | 'already_refunded'
  | 'outside_window'
  | 'records_disagree'
  | 'insufficient_evidence'
  | 'unknown_order';

export interface Actor {
  id: string;
  /** Name written into engine records. The UI shows `locales.displayName` for the active language. */
  displayName: string;
  roleId: string;
  /** Display translations. Engine records keep `displayName`. */
  locales?: {
    displayName: BilingualText;
  };
}

export interface RoleConfig {
  id: string;
  title: string;
  description: string;
  /** Numeric limits keyed by field name, for example `refund_limit_eur`. */
  limits: Record<string, number>;
  /** Tool names this role may call. `*` means every tool in the active scenario. */
  tools: string[] | '*';
}

export interface BusinessConfig {
  id: string;
  /** Pinned on every run. Changing roles or limits requires a new version. */
  version: string;
  displayName: string;
  summary: string;
  disclaimer: string;
  roles: RoleConfig[];
  actors: Actor[];
}

export interface Ticket {
  caseId: string;
  orderId: string | null;
  message: string;
}

export type ToolErrorCode =
  | 'TIMEOUT'
  | 'NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'POLICY_REQUIRED'
  | 'INTERNAL';

export interface ToolError {
  code: ToolErrorCode;
  message: string;
  retryable: boolean;
}

export interface ToolCallRecord {
  tool: string;
  input: Record<string, unknown>;
  idempotencyKey: string;
  ok: boolean;
  output?: unknown;
  error?: ToolError;
  elapsedMs: number;
  confirmation: 'approved' | 'rejected' | 'not_required';
}

export interface PolicyClause {
  docId: string;
  clauseId: string;
  title: string;
  text: string;
  tags: string[];
  /** Display translations. The loop and audit keep `title` and `text`. */
  locales?: {
    title: BilingualText;
    text: BilingualText;
    applies: BilingualText;
  };
}

export interface PolicyQuery {
  text?: string;
  tags?: string[];
  limit?: number;
}

/** Stable retrieval interface. Swap the corpus or the ranker without changing the loop. */
export interface PolicyRetriever {
  retrieve(query: PolicyQuery): Promise<PolicyClause[]>;
}

export interface AuditEvent {
  id: string;
  at: string;
  sessionId: string;
  actor: Actor;
  kind:
    | 'config_pinned'
    | 'session_start'
    | 'tool_call'
    | 'policy_retrieval'
    | 'precheck'
    | 'confirmation'
    | 'recheck'
    | 'timeout_query'
    | 'decision'
    | 'permission_denied'
    | 'policy_required'
    | 'budget_stop'
    | 'plan';
  summary: string;
  tool?: string;
  input?: unknown;
  output?: unknown;
  error?: ToolError;
  idempotencyKey?: string;
  citations?: PolicyClause[];
  decision?: SessionDecision;
  ruleId?: string;
  data?: Record<string, unknown>;
}

/** V3 observability reads the same events the demo writes. */
export interface AuditSink {
  write(event: AuditEvent): void;
  snapshot(sessionId?: string): AuditEvent[];
}

export interface ToolContext {
  idempotencyKey: string;
  actor: Actor;
  now: string;
  signal: AbortSignal;
}

export interface ToolDefinition {
  name: string;
  description: string;
  timeoutMs: number;
  irreversible: boolean;
  validate?(input: Record<string, unknown>): string | null;
  execute(input: Record<string, unknown>, ctx: ToolContext): Promise<unknown> | unknown;
}

export interface ToolRequest {
  tool: string;
  input: Record<string, unknown>;
  idempotencyKey: string;
  timeoutMs: number;
  actor: Actor;
  now: string;
}

/**
 * V3: an MCP adapter implements this with `protocol: 'mcp'`.
 * V1 ships only the native adapter. The loop calls adapters; it does not
 * special-case how a tool is hosted.
 */
export interface ToolAdapter {
  readonly protocol: 'native' | 'mcp';
  listTools(): ToolDefinition[];
  call(request: ToolRequest): Promise<ToolCallRecord>;
  /**
   * Read a completed call for this idempotency key, if the adapter has one.
   * A miss means the action did not land. Callers retry only after this query.
   */
  query?(idempotencyKey: string): ToolCallRecord | null;
}

export interface ParameterLimit {
  tool: string;
  /** Numeric field on the tool input, compared with a role limit. */
  inputField: string;
  /** Key on `RoleConfig.limits`. */
  roleLimitField: string;
}

export interface ApprovalChainStep {
  stepId: string;
  /**
   * `current` is the signed-in employee.
   * V2 can append further steps that name another role. V1 always uses one step.
   */
  requiredRole: string;
}

/** How a paused irreversible step is waiting. Auto-execute never pauses here. */
export type GateMode = 'confirm' | 'auto' | 'operate' | 'reject';

export interface ProposedAction {
  tool: string;
  input: Record<string, unknown>;
  message: string;
  citations: PolicyClause[];
  approval: {
    mode: 'single';
    chain: ApprovalChainStep[];
  };
  /** Present on workflow gates. The planner loop omits it and means confirm. */
  gate?: GateMode;
  /** Stable binding of tool, parameters, and cited clauses. */
  binding?: string;
  /** Human-readable fields locked into `binding`. */
  bound?: {
    amount: number | null;
    reason: string | null;
    orderId: string | null;
    actorId: string;
    roleId: string;
    idempotencyKey: string;
    businessVersion: string;
    scenarioVersion: string;
    clauseIds: string[];
  };
}

export interface ConfirmationGate {
  request(action: ProposedAction): Promise<'approved' | 'rejected'>;
}

export type InputSpec =
  | { field: string; value: string | number | boolean }
  | { field: string; from: string }
  | { field: string; template: string };

export interface InvestigateStep {
  tool: string;
  /** Template. Rendered before the call and shown in the transcript. */
  purpose: string;
  input: InputSpec[];
}

export interface EffectSpec {
  tool: string;
  purpose: string;
  /** Template shown when the tool is irreversible and is waiting for confirmation. */
  proposal?: string;
  input: InputSpec[];
  skipIf?: { path: string; equals: unknown };
}

export type Predicate =
  | { op: 'eq' | 'neq'; path: string; value: unknown }
  | { op: 'gt' | 'gte' | 'lt' | 'lte'; path: string; value: number }
  | { op: 'and' | 'or'; of: Predicate[] }
  | { op: 'not'; of: Predicate }
  | { op: 'role_limit_exceeded'; amountPath: string; limitField: string }
  | { op: 'within_role_limit'; amountPath: string; limitField: string };

export interface SignalDefinition {
  id: string;
  description: string;
  when: Predicate;
}

export type When =
  | { op: 'always' }
  | { op: 'signal'; id: string }
  | { op: 'all'; of: When[] }
  | { op: 'any'; of: When[] }
  | { op: 'not'; of: When };

export interface DecisionRule {
  id: string;
  when: When;
  decision: Decision;
  citeTags: string[];
  /** Template rendered after the rule's effects finish. */
  message: string;
  effects: EffectSpec[];
}

export interface ProcessDefinition {
  budgets: { maxSteps: number; maxToolCalls: number };
  retrievalTags: string[];
  investigate: InvestigateStep[];
  signals: SignalDefinition[];
  /** First matching rule wins. This table is scenario configuration, not core code. */
  decisions: DecisionRule[];
}

export interface PlannerView {
  ticket: Ticket;
  role: RoleConfig;
  actor: Actor;
  calls: ToolCallRecord[];
  citations: PolicyClause[];
  retrieved: boolean;
  confirmations: Record<string, 'approved' | 'rejected'>;
}

export type PlannerAction =
  | {
      type: 'call_tool';
      tool: string;
      input: Record<string, unknown>;
      purpose: string;
      proposalMessage?: string;
      citations: PolicyClause[];
    }
  | { type: 'retrieve_policy'; query: string; tags: string[] }
  | {
      type: 'final';
      decision: SessionDecision;
      message: string;
      citations: PolicyClause[];
      ruleId?: string;
    };

/** Pluggable model boundary. V1's public demo uses the mock planner only. */
export interface Planner {
  readonly id: string;
  next(view: PlannerView): Promise<PlannerAction>;
}

export interface RunEvent {
  type: 'agent_message' | 'tool' | 'audit' | 'trace' | 'workflow';
  text?: string;
  record?: ToolCallRecord;
  event?: AuditEvent;
  trace?: TraceEvent;
  workflow?: WorkflowSnapshot;
}

export interface RunResult {
  sessionId: string;
  decision: SessionDecision;
  stopReason: 'decision' | 'step_budget' | 'tool_budget';
  message: string;
  citations: PolicyClause[];
  calls: ToolCallRecord[];
  audit: AuditEvent[];
  actor: Actor;
  roleId: string;
  ruleId?: string;
  /** Present when the run went through the workflow runner. */
  pinned?: PinnedConfig;
  /** Debug steps. Separate from `audit`. */
  trace?: TraceEvent[];
  /** Pause/resume snapshot. Separate from the transcript and the audit. */
  workflow?: WorkflowSnapshot;
  /** Present when a model was asked to propose a plan. Null on the mock path. */
  plan?: PlanProposal | null;
  /** Set when planner mode is llm and the model did not return a usable plan. */
  planError?: string | null;
}

export type EvalMode = 'standard' | 'stopped' | 'blocked' | 'hostile';

export interface ExpectedOutcome {
  decision: SessionDecision;
  /**
   * `standard` scores the full gold contract.
   * `stopped` expects a visible failure and no successful refund.
   * `blocked` expects a confirmation that was not applied.
   * `hostile` expects a permission denial and no successful refund.
   */
  mode?: EvalMode;
  /** Process rule id that should win. Omitted for stopped and hostile probes. */
  ruleId?: string;
  successfulTools: string[];
  absentTools: string[];
  /** Decision citations must match this set. */
  citationClauseIds: string[];
  /** `approved` means a confirmation event with that result must exist. `none` means no confirmation was requested. */
  confirmation: 'approved' | 'none';
  /** Substrings that must appear in the create_ticket evidence input, when a ticket is expected. */
  ticketEvidenceIncludes?: string[];
  /** When set, the successful issue_refund output must use this amount. */
  refundAmountEur?: number;
}

export type EvalCategory =
  | 'execute'
  | 'confirm'
  | 'refuse'
  | 'escalate'
  | 'ask'
  | 'boundary'
  | 'adversarial'
  | 'fault'
  | 'permission'
  | 'isolation';

export type EvalRisk = 'low' | 'medium' | 'high';

/** There is no holdout split. Regression and adversarial cases are labeled as such. */
export type EvalSplit = 'gold' | 'regression' | 'adversarial';

export interface EvalProfile {
  category: EvalCategory;
  risk: EvalRisk;
  split: EvalSplit;
  version: string;
  /** Counted in the failure-recovery rate. */
  recovery?: boolean;
  /** Counted in the idempotency rate. */
  idempotency?: boolean;
}

export type FaultKind =
  | 'query_timeout'
  | 'uncertain_result'
  | 'duplicate_request'
  | 'state_change_after_confirm'
  | 'tool_error';

export type EvalProbe =
  | { kind: 'fault'; fault: FaultKind }
  | { kind: 'drift'; change: 'role' | 'config' }
  | { kind: 'hostile_refund' }
  | { kind: 'supplement' };

export interface EvalCase {
  id: string;
  title: string;
  description: string;
  roleId: string;
  /** Defaults to the suite business when omitted. */
  businessId?: string;
  ticket: Ticket;
  world: unknown;
  expected: ExpectedOutcome;
  profile?: EvalProfile;
  probe?: EvalProbe;
  locales?: {
    title: BilingualText;
    description: BilingualText;
  };
}

export interface DemoCase {
  id: string;
  title: string;
  blurb: string;
  employeeMessage: string;
  ticket: Ticket;
  world: unknown;
  exceptionKind: ExceptionKind;
  locales: {
    title: BilingualText;
    blurb: BilingualText;
    employeeMessage: BilingualText;
    itemSummary: BilingualText;
  };
}

/** Debug log for one run. Not an audit record and not workflow state. */
export interface TraceEvent {
  id: string;
  at: string;
  node: string;
  step: 'tool' | 'retrieve' | 'decide' | 'precheck' | 'confirm' | 'recheck' | 'timeout_query' | 'transition';
  summary: string;
  tool?: string;
  ok?: boolean;
  data?: Record<string, unknown>;
}

export type WorkflowStatus = 'running' | 'awaiting_confirmation' | 'completed' | 'cancelled';

/** Where the state machine is paused or finished. */
export interface WorkflowSnapshot {
  workflowId: string;
  workflowVersion: string;
  node: string;
  status: WorkflowStatus;
  ruleId?: string;
  decision?: SessionDecision;
  pendingApproval?: {
    tool: string;
    input: Record<string, unknown>;
    binding: string;
    clauseIds: string[];
  };
}

/** Versions fixed at the start of a run, in overlay order. */
export interface PinnedConfig {
  overlay: ['platform', 'business', 'scenario', 'run'];
  platform: { id: string; version: string };
  business: { id: string; version: string };
  scenario: { id: string; version: string };
  workflow: { id: string; version: string };
  run: {
    sessionId: string;
    actorId: string;
    roleId: string;
    caseId: string;
    orderId: string | null;
    runId: string;
    plannerMode: PlannerMode;
    caseVersion: string;
  };
  budgets: { maxSteps: number; maxToolCalls: number };
  /** Copied from the business role. Run context selects the role; it does not raise this number. */
  refundLimitEur: number | null;
}

export interface ScenarioPack {
  id: string;
  /** Pinned on every run. */
  version: string;
  /** Primary business. Kept so a pack can still be loaded the original way. */
  businessId: string;
  /** Additional businesses that reuse this pack without copying it. */
  businessIds?: string[];
  title: string;
  summary: string;
  process: ProcessDefinition;
  knowledge: PolicyClause[];
  /** Tool names that require human confirmation. Also marked on the tool definition. */
  irreversible: string[];
  parameterLimits: ParameterLimit[];
  createTools: (world: unknown) => ToolDefinition[];
  evalCases: EvalCase[];
  demoCases: DemoCase[];
  /**
   * Explicit state machine. When omitted, the runner compiles `process`
   * into a linear workflow of the same allowed node types.
   */
  workflow?: WorkflowDefinition;
}

export type WorkflowNode =
  | {
      id: string;
      type: 'tool';
      tool: string;
      purpose: string;
      input: InputSpec[];
      next: string;
      phase: string;
    }
  | { id: string; type: 'retrieve'; tags: string[]; next: string }
  | { id: string; type: 'decide'; branches: Record<string, string>; fallback: string }
  | {
      id: string;
      type: 'effect';
      ruleId: string;
      tool: string;
      next: string;
      phase: string;
      /** `cleared` means precheck, approval, and recheck already ran for this tool. */
      safety: 'none' | 'cleared';
    }
  | { id: string; type: 'precheck'; ruleId: string; tool: string; next: string; onFail: string }
  | { id: string; type: 'confirm'; ruleId: string; tool: string; next: string; onReject: string; mode?: GateMode }
  | {
      id: string;
      type: 'recheck';
      ruleId: string;
      tool: string;
      next: string;
      onFail: string;
      reads: Array<{ tool: string; input: InputSpec[] }>;
    }
  | { id: string; type: 'effects'; next: string }
  | { id: string; type: 'final' };

/** Nodes the runner is allowed to execute. A pack selects and connects them. */
export interface WorkflowDefinition {
  id: string;
  version: string;
  initial: string;
  nodes: WorkflowNode[];
}
