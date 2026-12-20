exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  try {
    const { text, tool = "humanize", tone = "natural", language = "Auto" } = JSON.parse(event.body || "{}");

    if (!text || text.trim().length === 0) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "Please paste some text first." }) };
    }

    // প্রতি চ্যাঙ্কে সর্বোচ্চ ১৫০০ শব্দের সেফটি লিমিট (বড় লেখা ফ্রন্টএন্ড নিজেই ভাগ করে পাঠাবে)
    const wordCount = text.trim().split(/\s+/).length;
    if (wordCount > 1500) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "Single chunk exceeds 1500 words limit." }) };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Server API key is not configured yet." }) };
    }

    const langRule =
      !language || language === "Auto"
        ? "STRICT LANGUAGE RULE: Output strictly in the EXACT SAME language as the input text. Never switch languages."
        : `STRICT LANGUAGE RULE: Write the final output strictly in ${language}.`;

    let prompt = "";
    let isJson = false;

    if (tool === "detector") {
      isJson = true;
      prompt = `Analyze the following text for AI-generated patterns (robotic phrasing, overused AI clichés, repetitive rhythm, generic transitions).
Return ONLY valid JSON with this exact structure:
{
  "aiScore": number (0 to 100),
  "humanScore": number (0 to 100, where aiScore + humanScore = 100),
  "verdict": "Likely Human" | "Mixed / AI-Assisted" | "Likely AI-Generated",
  "signals": ["short point 1", "short point 2", "short point 3"],
  "suggestions": ["actionable fix 1", "actionable fix 2"]
}
Keep signals and suggestions concise in clear English.

Text:
${text}`;
    } else if (tool === "simple") {
      prompt = `Rewrite the following text in very simple, crystal-clear, easy-to-understand everyday language. Break down complex words and long sentences so even a beginner can grasp it effortlessly without losing key facts. ${langRule} Output ONLY the simplified text with no intro or notes.

Text:
${text}`;
    } else if (tool === "notes") {
      prompt = `Turn the following text into clean, well-structured, easy-to-revise smart study notes with clear headings, concise bullet points, and key takeaways. ${langRule} Output ONLY the formatted notes with no intro.

Text:
${text}`;
    } else if (tool === "grammar") {
      prompt = `Proofread and polish the following text. Fix all grammar, spelling, punctuation, and awkward phrasing while keeping the writer's original voice and meaning intact. ${langRule} Output ONLY the polished text with no intro.

Text:
${text}`;
    } else {
      const toneMap = {
        academic: "clear, authentic academic prose suitable for university assignments—natural flow, zero AI buzzwords",
        natural: "smooth, genuine everyday human writing with varied sentence length and natural rhythm",
        script: "punchy, conversational spoken short-video script—hook-first, no essay transitions",
        letter: "polite, clear, and genuine official letter—formal yet human, not stiff or dramatic"
      };
      const chosenTone = toneMap[tone] || toneMap.natural;
      prompt = `Rewrite the following text in ${chosenTone}. Strip out robotic AI clichés, repetitive structures, and stiff transitions while keeping all original meaning and paragraph structure intact. ${langRule} Output ONLY the rewritten text with no intro or explanation.

Text:
${text}`;
    }

    const generationConfig = isJson
      ? { temperature: 0.2, responseMimeType: "application/json" }
      : { temperature: 0.75 };

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ error: data.error?.message || "AI service returned an error." })
      };
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

    if (isJson) {
      const parsed = JSON.parse(rawText);
      return { statusCode: 200, headers, body: JSON.stringify({ result: parsed }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ result: rawText.trim() }) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Temporary server issue. Please try again in a moment." })
    };
  }
};
