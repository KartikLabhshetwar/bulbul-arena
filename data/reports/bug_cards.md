# Bug cards — Bulbul v4 Pro evaluation

## BUG-eebd71362b35 · P0 · Numbers / amounts misread: amount 850 · CM-TA-001 · bulbul:v4-pro

- **Language / category:** ta-IN / code-mix
- **Prompt:** `Anna, இன்றைய payment ₹850 done ஆயிடுச்சு, please confirm பண்ணுங்க.`
- **Transcript / what happened:** Transcript: Anna, இன்றைய payment ₹250 done ஆயிடுச்சு. Please confirm பண்ணுங்க. Verbatim: அண்ணா இன்றைய பேமெண்ட் எண்ணூற்று ஐம்பது ருபீஸ் டன் ஆகிடுச்சு ப்ளீஸ் கன்ஃபார்ம் பண்ணுங்கள் Automated checks: flags = wrong_number · failed critical tokens = amount "850" · WER 11.1% · CER 1.9%
- **Suggested fix:** Verify the prompt text for the amount value and regenerate the audio so Bulbul v4-pro speaks ₹850 correctly as 'எண்ணூற்று ஐம்பது' in Tamil.

## BUG-2f0ad4d75ae7 · P0 · Numbers / amounts misread: amount 12,480 · NM-EN-002 · bulbul:v4-flash

- **Language / category:** en-IN / numbers-money
- **Prompt:** `The total is ₹12,480. Pay before 28 February 2027 to avoid a ₹350 late fee.`
- **Transcript / what happened:** Transcript: The total is twelve thousand four hundred and ninety rupees, pay before twenty eighth February twenty twenty seven to avoid a three hundred and fifty rupees late fee. Verbatim: The total is twelve thousand four hundred and ninety rupees, pay before twenty eighth February twenty twenty seven to avoid a three hundred and fifty rupees late fee. Automated checks: flags = wrong_number · failed critical tokens = amount "12,480" · WER 6.7% · CER 1.4%
- **Suggested fix:** Update the TTS prompt or model lexicon so that 12,480 and 350 are spoken as 'twelve thousand four hundred and eighty' and 'three hundred and fifty' respectively.
