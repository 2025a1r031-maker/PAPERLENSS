import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const PROMPTS = {
  summary: `Summarize this document clearly for a student. Return JSON:
  {
    "executiveOverview": "3-4 clear sentences summarizing the whole document.",
    "sections": [{ "title": "Topic title", "summary": "Concise 2-3 sentence summary" }],
    "topConcepts": ["Concept 1", "Concept 2", "Concept 3", "Concept 4", "Concept 5", "Concept 6", "Concept 7", "Concept 8"]
  }
  Create 4-8 logical topic sections.`,

  concepts: `Extract 12-16 key technical concepts from this document (no filler words). Return JSON:
  { "concepts": [{ "word": "Concept name", "category": "Topic area", "context": "1-2 sentence clear explanation" }] }`,

  mindmap: `Create an interactive topic map from this document. Return JSON:
  {
    "branches": [{
      "title": "Main topic",
      "summary": "1-2 sentence overview of this branch",
      "children": [{ "name": "Subtopic", "detail": "2-3 sentence clear explanation from the PDF" }]
    }]
  }
  Include 4-6 main topics with 3-4 subtopics each.`,

  flashcards: `Create 12-15 crisp, exam-ready active-recall flashcards from this document. Keep fronts short (under 15 words) and backs clear and concise (1-2 sentences). Return JSON:
  { "cards": [{ "topic": "Short topic tag", "front": "Clear question or term", "hint": "3-6 word memory cue", "back": "Concise, accurate answer" }] }`,

  quiz: `Create 8-10 multiple-choice questions from this document. Return JSON:
  {
    "questions": [{
      "question": "Question text",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": "Exact text of the correct option"
    }]
  }`,

  notes: `Create condensed exam revision notes from this document. Return JSON:
  { "sections": [{ "title": "Topic heading", "bullets": ["Key point 1", "Key point 2", "Key point 3", "Key point 4"] }] }
  Include 4-7 sections.`
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { tool, documentText, question } = req.body;
    if (!documentText) return res.status(400).json({ error: "Missing documentText" });

    const clippedText = documentText.slice(0, 60000);
    const prompt =
      tool === "ask"
        ? `Answer the user's question clearly and concisely using ONLY the document below.\n\nQuestion: ${question}\n\nDocument:\n${clippedText}`
        : `${PROMPTS[tool]}\n\nDocument:\n${clippedText}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: tool === "ask" ? undefined : { responseMimeType: "application/json" }
    });

    const data = tool === "ask" ? { answer: response.text } : JSON.parse(response.text);
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || "AI generation failed" });
  }
}
