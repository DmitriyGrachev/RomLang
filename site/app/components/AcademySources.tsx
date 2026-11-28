import type { WorkshopSource } from '../../lib/course/academy-types';

export function AcademySources({ sources }: { sources: WorkshopSource[] }) {
 if (!sources.length) return null;
 return <aside className="workshop-sources" aria-label="Материалы задания">
  {sources.map((source, index) => <article key={source.title} className="workshop-source" lang="ro">
   <p className="workshop-byline">Sursa {String.fromCharCode(65 + index)} · {source.byline}</p>
   <h3>{source.title}</h3>
   {source.text && <p className="workshop-excerpt">{source.text}</p>}
   {source.table && <table aria-label={source.title}>
    <thead><tr>{source.table.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
    <tbody>{source.table.rows.map(([head, ...cells]) => <tr key={head}>
     <th scope="row">{head}</th>{cells.map((cell, i) => <td key={i}>{cell}</td>)}
    </tr>)}</tbody>
   </table>}
  </article>)}
 </aside>;
}
