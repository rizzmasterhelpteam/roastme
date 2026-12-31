export const replyLengths = {
  short: {
    instruction:
      "8-16 words (max 20): one razor-sharp sentence that hits immediately and lands the sting on the final word.",
  },
  medium: {
    instruction:
      "20-35 words (max 40) across 2-3 snappy sentences: clock their angle fast, escalate the joke, and finish with a sharp sting or comeback bait.",
  },
  long: {
    instruction:
      "40-60 words (max 70) across 3-4 tight sentences: expose the delusion behind their message, push the scenario to an absurd extreme, and drop a knockout final line.",
  },
} as const;
