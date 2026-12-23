import { DesignNote } from "@/design/DesignSwitch";
import { ClearWork } from "@/site/ClearWork";
import { Leaf, Row } from "@/site/Leaf";
import { pageMetadata } from "@/site/product";

export const metadata = pageMetadata("/privacy/", "Privacy", "Drawings, photos and fonts stay on your device. What this browser remembers, and how to clear it.");

export default function Page() {
  return (
    <Leaf title="Privacy" lead="Files stay on your device. There is no account, no upload and no tracking.">
      <Row title="Drawings and photos">
        <p>Letters are drawn, photos are read and fonts are made in this tab, by your own device. FontLab has no server that could receive them.</p>
      </Row>
      <Row title="What this browser remembers">
        <p>So that a closed tab costs you nothing, this browser keeps the font you are working on, and the last five that were open before it. It also remembers your language and your choice of light or dark. The pages are kept too, so that they open without a connection.</p>
        <DesignNote />
        <ClearWork />
      </Row>
      <Row title="Files you download">
        <p>A font file carries the name you gave it and the date it was made. Nothing else in it points to you. Project files hold your strokes and your sample text.</p>
      </Row>
      <Row title="Other Loadout apps">
        <p>When you send a file to another Loadout app, it goes straight from this tab to the new one, inside your browser.</p>
      </Row>
    </Leaf>
  );
}
