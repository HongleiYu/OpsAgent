import { useI18n } from './i18n';
import { Diagram } from './diagram';
import { caseDiagram, overviewDiagram } from './architectureDiagrams';

export function ArchitecturePage() {
  const { m } = useI18n();
  const copy = m.architecture.diagrams;
  return (
    <article className="prose architecture" data-testid="page-architecture">
      <h1>{m.architecture.title}</h1>
      <div className="arch-callout" data-testid="architecture-lede">
        <p>{m.architecture.lede}</p>
        <p className="seam">{m.architecture.seam}</p>
      </div>

      <section data-testid="architecture-overview">
        <h2>{m.architecture.overviewTitle}</h2>
        <figure className="arch-figure">
          <Diagram spec={overviewDiagram(copy)} testId="diagram-overview" />
          <figcaption>{m.architecture.overviewCaption}</figcaption>
        </figure>
      </section>

      <section data-testid="architecture-highlights">
        <h2>{m.architecture.highlightsTitle}</h2>
        <div className="highlight-grid">
          {m.architecture.highlights.map((card, index) => (
            <article key={card.title} className="highlight-card" data-testid={`highlight-${index + 1}`}>
              <span className="highlight-index">{index + 1}</span>
              <div>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section data-testid="architecture-case">
        <h2>{m.architecture.caseTitle}</h2>
        <figure className="arch-figure">
          <Diagram spec={caseDiagram(copy)} testId="diagram-a10288" />
          <figcaption>{m.architecture.caseCaption}</figcaption>
        </figure>
      </section>
    </article>
  );
}
