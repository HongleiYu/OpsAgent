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

export interface Actor {
  id: string;
  displayName: string;
  roleId: string;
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
    | 'session_start'
    | 'tool_call'
    | 'policy_retrieval'
    | 'confirmation'
    | 'decision'
    | 'permission_denied'
    | 'policy_required'
    | 'budget_stop';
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

export interface ProposedAction {
  tool: string;
  input: Record<string, unknown>;
  message: string;
  citations: PolicyClause[];
  approval: {
    mode: 'single';
    chain: ApprovalChainStep[];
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
  | { op: 'role_limit_exceeded'; amountPath: string; limitField: string };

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
  type: 'agent_message' | 'tool' | 'audit';
  text?: string;
  record?: ToolCallRecord;
  event?: AuditEvent;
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
}

export interface ExpectedOutcome {
  decision: Decision;
  /** Process rule id that should win. */
  ruleId: string;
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

export interface EvalCase {
  id: string;
  title: string;
  description: string;
  roleId: string;
  ticket: Ticket;
  world: unknown;
  expected: ExpectedOutcome;
}

export interface DemoCase {
  id: string;
  title: string;
  blurb: string;
  employeeMessage: string;
  ticket: Ticket;
  world: unknown;
}

export interface ScenarioPack {
  id: string;
  businessId: string;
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
}
