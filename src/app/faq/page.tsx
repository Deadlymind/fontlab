import { Leaf, Row } from "@/site/Leaf";
import { pageMetadata } from "@/site/product";

export const metadata = pageMetadata("/faq/", "FAQ", "Missing characters, languages, kerning in Word, who owns the font, and where your work is kept.");

const answers: readonly (readonly [question: string, ...answer: string[]])[] = [
  ["What happens to missing characters?", "They are not in the font, so programs show them in another one. The text field in the editor sets them in a pale stand-in, and one click takes you to the first of them."],
  ["Which languages can I write?", "Those with the Latin alphabet. Once a letter is drawn, its accented forms are made from it, for example for French, German, Polish, Spanish, Turkish and Vietnamese. If you don’t like an accent, add that character and draw it yourself."],
  ["Who owns the font?", "The letters are yours, and so is the font made from them. The file is not locked: it may be embedded and passed on."],
  ["Why is there no kerning in my text program?", "Some programs only use it when it is switched on. In Microsoft Word the setting is under Font, Advanced, Kerning for fonts."],
  ["Why do double letters look alike in my text program?", "Your font has three forms of every letter that take turns, and some programs only use them when told to. In Microsoft Word the setting is under Font, Advanced, Use Contextual Alternates."],
  ["How do I keep my work?", "The editor remembers your last state in this browser. To be on the safe side, or to go on somewhere else, save the project file. It holds every stroke."],
  ["My photo was not read. What helps?", "All four corner marks have to be in the picture, sharp and not covered. Lay the sheet flat, use daylight and stand so that your own shadow falls elsewhere. Pencil can be read too, but a dark felt pen gives cleaner letters."],
  ["Does it work without a connection?", "Yes. After the first visit the whole editor stays on your device, the paper reader included."],
  ["Can I open old projects?", "Yes, project files from the first version of FontLab still open. Their letters are turned into smooth outlines."],
];

const facts = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: answers.map(([name, ...answer]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: answer.join(" ") } })),
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(facts)}</script>
      <Leaf title="FAQ">
        {answers.map(([question, ...answer]) => (
          <Row key={question} title={question}>
            {answer.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </Row>
        ))}
      </Leaf>
    </>
  );
}
