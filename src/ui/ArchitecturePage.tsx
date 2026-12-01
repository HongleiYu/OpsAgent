import { demoMarketplace } from '../config/demoMarketplace';
import { PLATFORM_DEFAULTS } from '../core/platform';
import { orderExceptionWorkflow } from '../scenarios/orderExceptions/machine';
import { orderExceptions } from '../scenarios/orderExceptions/pack';
import { useI18n } from './i18n';

export function ArchitecturePage() {
  const { m } = useI18n();
  const arch = m.architecture;
  return (
    <article className="prose architecture-page" data-testid="page-architecture">
      <h1>{arch.title}</h1>
      <p className="lede">{arch.lede}</p>

      <h2>{arch.backgroundTitle}</h2>
      {arch.background.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}

      <h2>{arch.diagramTitle}</h2>
      <p>{arch.diagramCaption}</p>
      <figure className="diagram" data-testid="architecture-diagram" aria-label={arch.diagramTitle}>
        <ol className="arch-flow">
          <li>
            <strong>{arch.columns.operator}</strong>
          </li>
          <li>
            <strong>{arch.columns.overlay}</strong>
            <ol className="arch-layers">
              {arch.layers.map((layer) => (
                <li key={layer.name}>
                  <strong>{layer.name}</strong>
                  <span>{layer.detail}</span>
                </li>
              ))}
            </ol>
          </li>
          <li>
            <strong>{arch.columns.machine}</strong>
          </li>
          <li className="arch-split">
            <div>
              <strong>{arch.columns.retrieval}</strong>
              <span>{arch.columns.retrievalDetail}</span>
            </div>
            <div>
              <strong>{arch.columns.rules}</strong>
              <span>{arch.columns.rulesDetail}</span>
            </div>
          </li>
          <li>
            <strong>{arch.columns.action}</strong>
            <span>{arch.columns.actionDetail}</span>
          </li>
          <li>
            <strong>{arch.columns.stores}</strong>
            <ol className="arch-layers arch-stores">
              {arch.stores.map((store) => (
                <li key={store.name}>
                  <strong>{store.name}</strong>
                  <span>{store.detail}</span>
                </li>
              ))}
            </ol>
          </li>
        </ol>
      </figure>
      <ul className="versions" data-testid="pinned-versions">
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

      <h2>{arch.decisionTitle}</h2>
      <p>{arch.decisionCaption}</p>
      <figure data-testid="flow-decision" aria-label={arch.decisionTitle}>
        <ol className="flow">
          {arch.decisionSteps.map((step, index) => (
            <li key={step.name}>
              <span className="flow-index">{index + 1}</span>
              <strong>{step.name}</strong>
              <span>{step.detail}</span>
            </li>
          ))}
        </ol>
        <ul className="branches">
          {arch.branches.map((branch) => (
            <li key={branch.name}>
              <strong>{branch.name}</strong>
              <span>{branch.detail}</span>
            </li>
          ))}
        </ul>
      </figure>

      <h2>{arch.safetyTitle}</h2>
      <p>{arch.safetyCaption}</p>
      <figure data-testid="flow-safety" aria-label={arch.safetyTitle}>
        <ol className="flow">
          {arch.safety.map((step, index) => (
            <li key={step.name}>
              <span className="flow-index">{index + 1}</span>
              <strong>{step.name}</strong>
              <span>{step.detail}</span>
            </li>
          ))}
        </ol>
        <p className="mono" data-testid="safety-nodes">
          precheck_refund → confirm_refund → recheck_refund → refund_duplicate
        </p>
      </figure>

      <h2>{arch.pointsTitle}</h2>
      <div data-testid="tech-points">
        {arch.points.map((point) => (
          <section key={point.title}>
            <h3>{point.title}</h3>
            <p>{point.body}</p>
          </section>
        ))}
      </div>

      <aside data-testid="later-note">
        <h2>{arch.laterTitle}</h2>
        <p className="notice">{arch.laterBody}</p>
      </aside>
    </article>
  );
}
