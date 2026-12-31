export const replyLengths = {
  short: {
    instruction:
      "8-16 words (max 20): one clean, sharp sentence that lands immediately.",
  },
  medium: {
    instruction:
      "18-32 words (max 40) in 2-3 clear, natural sentences that stick to one joke and finish strong.",
  },
  long: {
    instruction:
      "35-55 words (max 70) in 3-4 connected sentences: build one clear, logical joke from what they said and land a strong final punchline.",
  },
} as const;
