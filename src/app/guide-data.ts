export const guide = {
  kind: "Type design",
  input: "PNG, JPEG, WebP, JSON",
  output: "OTF, JSON",
  steps: [
    "Select a letter and draw on the grid or trace an image.",
    "Adjust the spacing and preview a word in your font.",
    "Download your font and save the project so you can edit the letters later.",
  ],
  question: "What happens to missing characters?",
  answer:
    "Grey characters in the preview won’t appear in the exported font. You can draw any character listed in the editor.",
} as const;
