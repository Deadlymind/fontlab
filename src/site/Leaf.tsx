import type { ReactNode } from "react";
import "./leaf.css";

/** A page of the exercise book: headings in the margin, a red line, the text. */
export function Leaf({ title, lead, figure, children }: { title: string; lead?: string; figure?: ReactNode; children: ReactNode }) {
  return (
    <article className="leaf">
      <header className="leaf-head">
        <h1 className="hand">{title}</h1>
        {lead ? <p className="lead">{lead}</p> : null}
      </header>
      {figure}
      <div className="leaf-rows">{children}</div>
    </article>
  );
}

export function Row({ title, id, children }: { title: string; /** For links to this part of the page. */ id?: string; children: ReactNode }) {
  return (
    <section className="leaf-row" id={id}>
      <h2 className="hand">{title}</h2>
      <div>{children}</div>
    </section>
  );
}
