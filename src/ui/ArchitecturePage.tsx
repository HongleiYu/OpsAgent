import { demoMarketplace } from '../config/demoMarketplace';
import { PLATFORM_DEFAULTS } from '../core/platform';
import { orderExceptionWorkflow } from '../scenarios/orderExceptions/machine';
import { orderExceptions } from '../scenarios/orderExceptions/pack';
import type { Messages } from '../locales';
import { useI18n } from './i18n';

function nodeText(id: string, m: Messages): string {
  if (id in m.architecture.nodes) return m.architecture.nodes[id as keyof Messages['architecture']['nodes']];
  return id;
}

export function ArchitecturePage() {
  const { m } = useI18n();
  return (
    <article className="prose" data-testid="page-architecture">
      <h1>{m.architecture.title}</h1>
      <p className="lede">{m.architecture.lede}</p>
      <div className="layer-row">
        <section>
          <p className="kicker">{m.architecture.coreKicker}</p>
          <h2>{m.architecture.coreTitle}</h2>
          <p>{m.architecture.coreBody}</p>
        </section>
        <section>
          <p className="kicker">{m.architecture.businessKicker}</p>
          <h2>{m.architecture.businessTitle}</h2>
          <p>{m.architecture.businessBody}</p>
        </section>
        <section>
          <p className="kicker">{m.architecture.scenarioKicker}</p>
          <h2>{m.architecture.scenarioTitle}</h2>
          <p>{m.architecture.scenarioBody}</p>
        </section>
      </div>

      <h2>{m.architecture.overlayTitle}</h2>
      <p>{m.architecture.overlayBody}</p>
      <dl className="stack">
        {m.architecture.overlay.map((row) => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.contains}</dd>
            <dd>{row.boundary}</dd>
          </div>
        ))}
      </dl>
      <p className="kicker">{m.architecture.versions}</p>
      <ul className="versions">
        <li>
          {PLATFORM_DEFAULTS.id} {PLATFORM_DEFAULTS.version}
        </li>
        <li>
          {demoMarketplace.id} {demoMarketplace.version}
        </li>
        <li>
          {orderExceptions.id} {orderExceptions.version}
        </li>
        <li>
          {orderExceptionWorkflow.id} {orderExceptionWorkflow.version}
        </li>
      </ul>

      <h2>{m.architecture.flowTitle}</h2>
      <p>{m.architecture.flowBody}</p>
      <dl className="stack">
        {m.architecture.flows.map((row) => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.detail}</dd>
          </div>
        ))}
      </dl>
      <h2>{m.architecture.statusTitle}</h2>
      <dl className="stack">
        {m.architecture.statuses.map((row) => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.detail}</dd>
          </div>
        ))}
      </dl>
      <h2>{m.architecture.diagramTitle}</h2>
      <pre>{m.architecture.diagram}</pre>

      <h2>{m.architecture.workflowTitle}</h2>
      <p>{m.architecture.workflowBody}</p>
      <h3>{m.architecture.nodeIntro}</h3>
      <ol className="node-list">
        {orderExceptionWorkflow.nodes.map((node) => (
          <li key={node.id}>
            <code>{node.id}</code>
            <span>{nodeText(node.id, m)}</span>
          </li>
        ))}
      </ol>

      <h2>{m.architecture.rulesTitle}</h2>
      <p>{m.architecture.rulesBody}</p>
      <h2>{m.architecture.safetyTitle}</h2>
      <ol>
        {m.architecture.safety.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h2>{m.architecture.storesTitle}</h2>
      <p>{m.architecture.storesBody}</p>
      <h2>{m.architecture.hostingTitle}</h2>
      <p>{m.architecture.hostingBody}</p>

      <h2>{m.architecture.laterTitle}</h2>
      <p className="notice">{m.architecture.laterNote}</p>
      <dl className="stack">
        {m.architecture.later.map((row) => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.use}</dd>
          </div>
        ))}
      </dl>

      <h2>{m.architecture.profileTitle}</h2>
      <p>{m.architecture.profileBody}</p>
      <h3>{m.architecture.exampleTitle}</h3>
      <pre>{m.architecture.example}</pre>
      <h2>{m.architecture.roadmapTitle}</h2>
      <dl className="stack">
        {m.architecture.roadmap.map((row) => (
          <div key={row.phase}>
            <dt>{row.phase}</dt>
            <dd>{row.delivery}</dd>
            <dd>{row.check}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
