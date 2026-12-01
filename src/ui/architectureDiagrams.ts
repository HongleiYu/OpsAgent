import type { DiagramSpec } from './diagram';

export interface DiagramCopy {
  overviewAria: string;
  caseAria: string;
  loop: string;
  frame: {
    workbench: string;
    overlay: string;
    runner: string;
    money: string;
    evaluation: string;
    lead: string;
  };
  overview: {
    tasks: string;
    login: string;
    feed: string;
    platform: string;
    business: string;
    scenario: string;
    context: string;
    pin: string;
    plan: string;
    call: string;
    observe: string;
    adapter: string;
    retriever: string;
    rules: string;
    safety: string;
    audit: string;
    evaluation: string;
  };
  case: {
    report: string;
    lookup: string;
    retrieve: string;
    rule: string;
    hold: string;
    wait: string;
    blocked: string;
    precheck: string;
    bind: string;
    recheck: string;
    refund: string;
    audit: string;
    outcome: string;
  };
}

export function overviewDiagram(copy: DiagramCopy): DiagramSpec {
  return {
    id: 'overview',
    viewBox: '0 0 1120 812',
    aria: copy.overviewAria,
    frames: [
      { x: 16, y: 8, w: 1088, h: 132, title: copy.frame.workbench },
      { x: 16, y: 168, w: 324, h: 508, title: copy.frame.overlay, kind: 'overlay' },
      { x: 368, y: 168, w: 736, h: 508, title: copy.frame.runner, kind: 'runner' },
      { x: 392, y: 500, w: 664, h: 160, title: copy.frame.money, kind: 'money' },
      { x: 16, y: 692, w: 1088, h: 108, title: copy.frame.evaluation, kind: 'eval' },
    ],
    nodes: [
      { id: 'tasks', x: 36, y: 46, w: 220, h: 74, text: copy.overview.tasks },
      { id: 'login', x: 292, y: 46, w: 380, h: 74, text: copy.overview.login },
      { id: 'feed', x: 736, y: 46, w: 328, h: 74, text: copy.overview.feed, tone: 'strong' },
      { id: 'platform', x: 36, y: 208, w: 284, h: 68, text: copy.overview.platform },
      { id: 'business', x: 36, y: 292, w: 284, h: 68, text: copy.overview.business },
      { id: 'scenario', x: 36, y: 376, w: 284, h: 68, text: copy.overview.scenario },
      { id: 'context', x: 36, y: 460, w: 284, h: 68, text: copy.overview.context },
      { id: 'pin', x: 36, y: 544, w: 284, h: 112, text: copy.overview.pin, tone: 'soft' },
      { id: 'plan', x: 392, y: 236, w: 176, h: 52, text: copy.overview.plan, tone: 'strong' },
      { id: 'call', x: 604, y: 236, w: 196, h: 52, text: copy.overview.call },
      { id: 'observe', x: 836, y: 236, w: 220, h: 52, text: copy.overview.observe },
      { id: 'adapter', x: 392, y: 312, w: 664, h: 56, text: copy.overview.adapter },
      { id: 'retriever', x: 392, y: 392, w: 312, h: 84, text: copy.overview.retriever, tone: 'soft' },
      { id: 'rules', x: 740, y: 392, w: 316, h: 84, text: copy.overview.rules, tone: 'strong' },
      { id: 'safety', x: 408, y: 540, w: 304, h: 100, text: copy.overview.safety },
      { id: 'audit', x: 744, y: 540, w: 296, h: 100, text: copy.overview.audit },
      { id: 'evaluation', x: 180, y: 732, w: 760, h: 52, text: copy.overview.evaluation, tone: 'soft' },
    ],
    edges: [
      { from: 'tasks', to: 'login' },
      { from: 'login', to: 'feed' },
      { from: 'feed', to: 'plan', fromSide: 'bottom', toSide: 'left', via: [[900, 154], [354, 154], [354, 262]] },
      { from: 'platform', to: 'business' },
      { from: 'business', to: 'scenario' },
      { from: 'scenario', to: 'context' },
      { from: 'context', to: 'pin' },
      { from: 'plan', to: 'call' },
      { from: 'call', to: 'observe' },
      {
        from: 'observe',
        to: 'plan',
        fromSide: 'top',
        toSide: 'top',
        via: [
          [946, 214],
          [480, 214],
        ],
        label: copy.loop,
        labelAt: [713, 200],
      },
      { from: 'call', to: 'adapter' },
      { from: 'adapter', to: 'retriever' },
      { from: 'retriever', to: 'rules' },
      {
        from: 'rules',
        to: 'safety',
        fromSide: 'bottom',
        toSide: 'top',
        via: [
          [898, 488],
          [560, 488],
        ],
      },
      { from: 'safety', to: 'audit' },
    ],
  };
}

export function caseDiagram(copy: DiagramCopy): DiagramSpec {
  return {
    id: 'a10288',
    viewBox: '0 0 1080 736',
    aria: copy.caseAria,
    frames: [{ x: 16, y: 504, w: 1048, h: 164, title: copy.frame.lead, kind: 'money' }],
    nodes: [
      { id: 'report', x: 290, y: 12, w: 500, h: 56, text: copy.case.report, tone: 'strong' },
      { id: 'lookup', x: 290, y: 86, w: 500, h: 56, text: copy.case.lookup },
      { id: 'retrieve', x: 290, y: 160, w: 500, h: 64, text: copy.case.retrieve, tone: 'soft' },
      { id: 'rule', x: 290, y: 242, w: 500, h: 68, text: copy.case.rule },
      { id: 'hold', x: 290, y: 328, w: 500, h: 64, text: copy.case.hold, tone: 'warn' },
      { id: 'wait', x: 36, y: 416, w: 470, h: 72, text: copy.case.wait, tone: 'strong' },
      { id: 'blocked', x: 574, y: 416, w: 470, h: 72, text: copy.case.blocked, tone: 'stop' },
      { id: 'precheck', x: 48, y: 560, w: 176, h: 88, text: copy.case.precheck },
      { id: 'bind', x: 248, y: 560, w: 176, h: 88, text: copy.case.bind },
      { id: 'recheck', x: 448, y: 560, w: 176, h: 88, text: copy.case.recheck },
      { id: 'refund', x: 648, y: 560, w: 176, h: 88, text: copy.case.refund },
      { id: 'audit', x: 848, y: 560, w: 176, h: 88, text: copy.case.audit },
      { id: 'outcome', x: 390, y: 684, w: 300, h: 40, text: copy.case.outcome, tone: 'strong' },
    ],
    edges: [
      { from: 'report', to: 'lookup' },
      { from: 'lookup', to: 'retrieve' },
      { from: 'retrieve', to: 'rule' },
      { from: 'rule', to: 'hold' },
      { from: 'hold', to: 'wait' },
      { from: 'hold', to: 'blocked' },
      {
        from: 'wait',
        to: 'precheck',
        fromSide: 'bottom',
        toSide: 'top',
        via: [
          [271, 546],
          [136, 546],
        ],
      },
      { from: 'precheck', to: 'bind' },
      { from: 'bind', to: 'recheck' },
      { from: 'recheck', to: 'refund' },
      { from: 'refund', to: 'audit' },
      {
        from: 'audit',
        to: 'outcome',
        fromSide: 'bottom',
        toSide: 'top',
        via: [
          [936, 676],
          [540, 676],
        ],
      },
    ],
  };
}
