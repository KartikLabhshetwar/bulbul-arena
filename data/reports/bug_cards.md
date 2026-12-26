# Bug cards — Bulbul v4 Pro evaluation

## BUG-eebd71362b35 · P0 · Numbers / amounts misread: amount 850 · CM-TA-001 · bulbul:v4-pro

- **Language / category:** ta-IN / code-mix
- **Prompt:** `Anna, இன்றைய payment ₹850 done ஆயிடுச்சு, please confirm பண்ணுங்க.`
- **Transcript / what happened:** Transcript: Anna, இன்றைய payment ₹250 done ஆயிடுச்சு. Please confirm பண்ணுங்க. Verbatim: அண்ணா இன்றைய பேமெண்ட் எண்ணூற்று ஐம்பது ருபீஸ் டன் ஆகிடுச்சு ப்ளீஸ் கன்ஃபார்ம் பண்ணுங்கள் Automated checks: flags = wrong_number · failed critical tokens = amount "850" · WER 11.1% · CER 1.9%
- **Suggested fix:** Verify the TTS number generation for ₹850 in Tamil; ensure it outputs 'எண்ணூற்று ஐம்பது' instead of 'நூற்று ஐம்பது' or 'இருநூற்று ஐம்பது'.

## BUG-2f0ad4d75ae7 · P0 · Numbers / amounts misread: amount 12,480 · NM-EN-002 · bulbul:v4-flash

- **Language / category:** en-IN / numbers-money
- **Prompt:** `The total is ₹12,480. Pay before 28 February 2027 to avoid a ₹350 late fee.`
- **Transcript / what happened:** Transcript: The total is twelve thousand four hundred and ninety rupees, pay before twenty eighth February twenty twenty seven to avoid a three hundred and fifty rupees late fee. Verbatim: The total is twelve thousand four hundred and ninety rupees, pay before twenty eighth February twenty twenty seven to avoid a three hundred and fifty rupees late fee. Automated checks: flags = wrong_number · failed critical tokens = amount "12,480" · WER 6.7% · CER 1.4%
- **Suggested fix:** Fix the TTS number-to-words mapping for 12,480 to 'twelve thousand four hundred and eighty' and ensure 350 is spoken as 'three hundred and fifty'.

## BUG-1c3d4b0eb8a1 · P0 · Round-trip transcript differs (check STT script/words) · CV-HI-003 · bulbul:v4-pro

- **Language / category:** hi-IN / conversation
- **Prompt:** `SPEAKER_1: नमस्ते, आपका पिछला बिल अभी तक नहीं आया।
SPEAKER_2: मैंने कल ही UPI से ₹1,280 भेजे थे।
SPEAKER_1: धन्यवाद, रेफरेंस नंबर बता दीजिए।
SPEAKER_2: रेफरेंस 7 3 4 9 2 1 है।`
- **Transcript / what happened:** Transcript: नमस्ते, आपका पिछला bill अभी तक नहीं आया। मैंने कल ही UPI से ₹1280 भेजे थे। धन्यवाद, reference number बता दीजिए। reference 734921 है। Verbatim: नमस्ते आपका पिछला बिल अभी तक नहीं आया मैंने कल ही यू पी आई से एक हज़ार दो सौ अस्सी रुपये भेजे थे धन्यवाद रेफरेंस नंबर बता दीजिए रेफरेंस सात तीन चार नौ दो एक है Automated checks: flags = high_wer · failed critical tokens = none · WER 16.7% · CER 32.9%
- **Suggested fix:** Ensure the STT pipeline preserves spoken number words as digits when matching the prompt, or standardize number formatting in the transcript output.

## BUG-1f4090a02af7 · P0 · Round-trip transcript differs (check STT script/words) · CV-TA-006 · bulbul:v4-pro

- **Language / category:** ta-IN / conversation
- **Prompt:** `SPEAKER_1: டாக்டர் சுப்பிரமணியம் இன்று மாலை 6 மணிக்கு free-யாக இருக்கிறார்.
SPEAKER_2: 6 மணி எனக்கு சரியாக இருக்கும்.
SPEAKER_1: உங்கள் பெயரும் ஃபோன் நம்பரும் சொல்லுங்கள்.
SPEAKER_2: ராகுல் சர்மா, 9 8 7 6 5 4 3 2 1 0.`
- **Transcript / what happened:** Transcript: Doctor சுப்பிரமணியம் இன்று மாலை 6 மணிக்கு free-ஆக இருக்கிறார். 6 மணி எனக்கு சரியாக இருக்கும். உங்கள் பெயரும் phone number-உம் சொல்லுங்கள். ராகுல் சர்மா. 9876543210. Verbatim: டாக்டர் சுப்பிரமணியம் இன்று மாலை ஆறு மணிக்கு ஃப்ரீயாக இருக்கிறார் ஆறு மணி எனக்கு சரியாக இருக்கும் உங்கள் பெயரும் ஃபோன் நம்பரும் சொல்லுங்கள் ராகுல் சர்மா ஒன்பது எட்டு ஏழு ஆறு ஐந்து நான்கு மூன்று இரண்டு ஒன்று பூஜ்ஜியம் Automated checks: flags = high_wer · failed critical tokens = none · WER 22.7% · CER 18.3%
- **Suggested fix:** Ensure the STT correctly recognizes spoken Tamil number words and digit sequences, and preserves English loanwords like 'free' as spoken. Validate STT output against the verbatim_transcript rather than the prompt.

## BUG-4c522b3e4a41 · P0 · Round-trip transcript differs (check STT script/words) · CV-HI-003 · bulbul:v4-flash

- **Language / category:** hi-IN / conversation
- **Prompt:** `SPEAKER_1: नमस्ते, आपका पिछला बिल अभी तक नहीं आया।
SPEAKER_2: मैंने कल ही UPI से ₹1,280 भेजे थे।
SPEAKER_1: धन्यवाद, रेफरेंस नंबर बता दीजिए।
SPEAKER_2: रेफरेंस 7 3 4 9 2 1 है।`
- **Transcript / what happened:** Transcript: नमस्ते, आपका पिछला bill अभी तक नहीं आया। मैंने कल ही UPI से ₹1280 भेजे थे। धन्यवाद, reference number बता दीजिए। reference 734921 है। Verbatim: नमस्ते आपका पिछला बिल अभी तक नहीं आया मैंने कल ही यू पी आई से एक हज़ार दो सौ अस्सी रुपये भेजे थे धन्यवाद रेफरेंस नंबर बता दीजिए रेफरेंस सात तीन चार नौ दो एक है Automated checks: flags = high_wer · failed critical tokens = none · WER 16.7% · CER 32.9%
- **Suggested fix:** Ensure the TTS model reads numerals and currency exactly as in the prompt, and verify the STT pipeline preserves Devanagari punctuation and digit sequences without collapsing them into words.

## BUG-80d4945c968d · P0 · Round-trip transcript differs (check STT script/words) · CV-TA-006 · bulbul:v4-flash

- **Language / category:** ta-IN / conversation
- **Prompt:** `SPEAKER_1: டாக்டர் சுப்பிரமணியம் இன்று மாலை 6 மணிக்கு free-யாக இருக்கிறார்.
SPEAKER_2: 6 மணி எனக்கு சரியாக இருக்கும்.
SPEAKER_1: உங்கள் பெயரும் ஃபோன் நம்பரும் சொல்லுங்கள்.
SPEAKER_2: ராகுல் சர்மா, 9 8 7 6 5 4 3 2 1 0.`
- **Transcript / what happened:** Transcript: Doctor சுப்பிரமணியம் இன்று மாலை 6 மணிக்கு free-ஆக இருக்கிறார். 6 மணி எனக்கு சரியாக இருக்கும். உங்கள் பெயரும் phone number-உம் சொல்லுங்கள். Rahul Sharma 9876543210. Verbatim: டாக்டர் சுப்ரமணியம் இன்று மாலை ஆறு மணிக்கு ஃப்ரீயாக இருக்கிறார் ஆறு மணி எனக்கு சரியாக இருக்கும் உங்கள் பெயரும் ஃபோன் நம்பரும் சொல்லுங்கள் ராகுல் சர்மா ஒன்பது எட்டு ஏழு ஆறு ஐந்து நான்கு மூன்று இரண்டு ஒன்று பூஜ்ஜியம் Automated checks: flags = high_wer · failed critical tokens = none · WER 31.8% · CER 28.4%
- **Suggested fix:** Configure the TTS model to preserve digits, English names, and English loanwords (e.g., free) as literal text in the Tamil output instead of spelling them out in Tamil words.
