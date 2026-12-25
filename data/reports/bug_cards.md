# Bug cards — Bulbul v4 Pro evaluation

## BUG-eebd71362b35 · P0 · STT misrecognized ₹850 as ₹250 in Tamil transcript

- **Language / category:** ta-IN / code-mix
- **Prompt:** `Anna, இன்றைய payment ₹850 done ஆயிடுச்சு, please confirm பண்ணுங்க.`
- **Transcript / what happened:** Transcript: Anna, இன்றைய payment ₹250 done ஆயிடுச்சு. Please confirm பண்ணுங்க. Verbatim: அண்ணா இன்றைய பேமெண்ட் எண்ணூற்று ஐம்பது ருபீஸ் டன் ஆகிடுச்சு ப்ளீஸ் கன்ஃபார்ம் பண்ணுங்கள் The prompt specifies ₹850, but the transcript shows ₹250. The verbatim transcript spells out 'நூற்று ஐம்பது' (250), matching the transcript and not the prompt. The audio was correct; the STT stage failed.
- **Suggested fix:** Investigate the STT pipeline for number misrecognition. Ensure ₹850 is transcribed as 'எண்ணூற்று ஐம்பது' to align with the prompt.
