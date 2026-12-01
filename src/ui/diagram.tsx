export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface DiagramNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  tone?: 'plain' | 'strong' | 'soft' | 'warn' | 'stop';
}

export interface DiagramFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  kind?: 'overlay' | 'runner' | 'money' | 'eval';
}

export interface DiagramEdge {
  from: string;
  to: string;
  fromSide?: Side;
  toSide?: Side;
  via?: Array<[number, number]>;
  label?: string;
  labelAt?: [number, number];
}

export interface DiagramSpec {
  id: string;
  viewBox: string;
  aria: string;
  frames: DiagramFrame[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

function anchor(node: DiagramNode, side: Side): [number, number] {
  if (side === 'top') return [node.x + node.w / 2, node.y];
  if (side === 'bottom') return [node.x + node.w / 2, node.y + node.h];
  if (side === 'left') return [node.x, node.y + node.h / 2];
  return [node.x + node.w, node.y + node.h / 2];
}

function autoSides(from: DiagramNode, to: DiagramNode): [Side, Side] {
  const fromMidY = from.y + from.h / 2;
  const toMidY = to.y + to.h / 2;
  const fromMidX = from.x + from.w / 2;
  const toMidX = to.x + to.w / 2;
  if (Math.abs(fromMidY - toMidY) <= 28 && to.x >= from.x + from.w - 2) return ['right', 'left'];
  if (Math.abs(fromMidX - toMidX) <= 36 && to.y >= from.y) return ['bottom', 'top'];
  if (to.y >= from.y + from.h - 2) return ['bottom', 'top'];
  if (to.x >= from.x + from.w - 2) return ['right', 'left'];
  return ['bottom', 'top'];
}

function elbow(fromSide: Side, toSide: Side, start: [number, number], end: [number, number]): Array<[number, number]> {
  const [x1, y1] = start;
  const [x2, y2] = end;
  const verticalOut = fromSide === 'top' || fromSide === 'bottom';
  const verticalIn = toSide === 'top' || toSide === 'bottom';
  if (verticalOut && verticalIn) {
    const mid = Math.round((y1 + y2) / 2);
    return [
      [x1, mid],
      [x2, mid],
    ];
  }
  if (!verticalOut && !verticalIn) {
    const mid = Math.round((x1 + x2) / 2);
    return [
      [mid, y1],
      [mid, y2],
    ];
  }
  if (verticalOut) return [[x1, y2]];
  return [[x2, y1]];
}

function needsElbow(fromSide: Side, toSide: Side, start: [number, number], end: [number, number]): boolean {
  const sameX = Math.abs(start[0] - end[0]) < 1;
  const sameY = Math.abs(start[1] - end[1]) < 1;
  const verticalOut = fromSide === 'top' || fromSide === 'bottom';
  const verticalIn = toSide === 'top' || toSide === 'bottom';
  if (verticalOut && verticalIn) return !sameX;
  if (!verticalOut && !verticalIn) return !sameY;
  return true;
}

function edgePath(from: DiagramNode, to: DiagramNode, edge: DiagramEdge): string {
  const [autoFrom, autoTo] = autoSides(from, to);
  const fromSide = edge.fromSide ?? autoFrom;
  const toSide = edge.toSide ?? autoTo;
  const start = anchor(from, fromSide);
  const end = anchor(to, toSide);
  const via = edge.via ?? (needsElbow(fromSide, toSide, start, end) ? elbow(fromSide, toSide, start, end) : []);
  const points = [start, ...via, end];
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point[0]} ${point[1]}`).join(' ');
}

function NodeText({ node }: { node: DiagramNode }) {
  const lines = node.text.split('\n');
  const lineHeight = 16;
  const first = node.y + node.h / 2 - ((lines.length - 1) * lineHeight) / 2;
  const className = node.tone === 'strong' ? 'label on-strong' : 'label';
  return (
    <text className={className} textAnchor="middle">
      {lines.map((line, index) => (
        <tspan key={index} x={node.x + node.w / 2} y={first + index * lineHeight} dominantBaseline="middle">
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function Diagram({ spec, testId }: { spec: DiagramSpec; testId: string }) {
  const markerId = `arrow-${spec.id}`;
  const titleId = `${spec.id}-title`;
  const nodes = new Map(spec.nodes.map((node) => [node.id, node]));
  return (
    <svg className="arch-diagram" viewBox={spec.viewBox} role="img" aria-labelledby={titleId} data-testid={testId}>
      <title id={titleId}>{spec.aria}</title>
      <defs>
        <marker id={markerId} viewBox="0 0 8 8" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#0e5c45" />
        </marker>
      </defs>
      {spec.frames.map((frame) => (
        <g key={frame.title}>
          <rect className={frame.kind ? `frame frame-${frame.kind}` : 'frame'} x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx={14} />
          <text className="frame-title" x={frame.x + 16} y={frame.y + 22}>
            {frame.title}
          </text>
        </g>
      ))}
      {spec.edges.map((edge) => {
        const from = nodes.get(edge.from);
        const to = nodes.get(edge.to);
        if (!from || !to) return null;
        return <path key={`${edge.from}-${edge.to}`} className="edge" d={edgePath(from, to, edge)} markerEnd={`url(#${markerId})`} />;
      })}
      {spec.nodes.map((node) => (
        <g key={node.id} data-node={node.id}>
          <rect className={`node tone-${node.tone ?? 'plain'}`} x={node.x} y={node.y} width={node.w} height={node.h} rx={10} />
          <NodeText node={node} />
        </g>
      ))}
      {spec.edges.map((edge) =>
        edge.label && edge.labelAt ? (
          <text key={`${edge.from}-${edge.to}-label`} className="edge-label" x={edge.labelAt[0]} y={edge.labelAt[1]} textAnchor="middle">
            {edge.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}
