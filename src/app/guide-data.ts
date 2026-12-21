export const guide = {
  kind: "Type design",
  input: "PNG, JPEG, JSON",
  output: "OTF, JSON",
  steps: [
    "Select a letter and draw on the grid or trace an image.",
    "Adjust spacing and check a word in the specimen preview.",
    "Download the font and keep a project copy to revise the letterforms.",
  ],
  question: "What happens to missing characters?",
  answer:
    "Only the characters you draw are included. Check your sample text for missing letters before export.",
} as const;
