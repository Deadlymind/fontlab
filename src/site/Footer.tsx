import { product } from "./product";

export function Footer() {
  return (
    <footer className="foot">
      <p>Files stay on your device</p>
      <nav aria-label="More">
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={product.source} target="_blank" rel="noreferrer">
          View source
        </a>
        <a href="https://deadlymind.com/en/loadout" target="_blank" rel="noreferrer" translate="no">
          Loadout
        </a>
      </nav>
    </footer>
  );
}
