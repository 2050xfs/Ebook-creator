
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { AspectRatio, BookStructure, MarketResearch, SalesAssets, ValueStack } from "../types";

// Lazy client init: constructing GoogleGenAI without a key throws, which would
// crash the whole app at module load. Deferring lets the UI render and show
// a "configure your API key" state instead.
let client: GoogleGenAI | null = null;
const ai = {
  get models() {
    if (!client) client = new GoogleGenAI({ apiKey: process.env.API_KEY });
    return client.models;
  }
};

export const isApiKeyConfigured = () => Boolean(process.env.API_KEY);

/** Shared writing style rules injected into every prose prompt. */
const STYLE_RULES = `
Writing style rules (follow strictly):
- Write in second person ("you"), direct and conversational, like a sharp coach who respects the reader's time.
- Grade 7-8 reading level. Short paragraphs (2-4 sentences). Short sentences beat long ones.
- Be specific: use concrete numbers, timeframes, and named examples instead of vague claims.
- BANNED phrases and patterns: "in today's fast-paced world", "unlock", "unleash", "delve", "dive into", "game-changer", "elevate", "embark", "journey", "revolutionize", "it's important to note", "at the end of the day", rhetorical filler questions.
- Never mention that you are an AI or that this content was generated.`;

/** Retry helper: transient API failures get 2 retries with backoff. */
const withRetry = async <T>(fn: () => Promise<T>, label: string, retries = 2): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      console.warn(`${label} failed (attempt ${attempt + 1}/${retries + 1})`, error);
      if (attempt < retries) await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed`);
};

/** Parse model JSON output defensively (handles stray code fences / prose around the object). */
const parseJson = <T>(text: string | undefined, label: string): T => {
  if (!text) throw new Error(`${label}: empty model response`);
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error(`${label}: model returned invalid JSON`);
  }
};

/**
 * STEP 1 & 2: Market Research & Hormozi Offer
 * Uses Gemini 3 Pro with a thinking budget for deep analysis.
 */
export const performMarketResearch = async (keyword: string): Promise<MarketResearch> =>
  withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: `
        You are a direct-response market researcher preparing a paid digital product for the niche: "${keyword}".

        Step 1 — Audience Profile
        Define the single most profitable buyer segment for this niche:
        - who: one sentence describing exactly who they are (role, situation, budget reality)
        - currentState: the frustrating day-to-day reality they live in now
        - desiredState: the specific measurable outcome they would pay to reach
        - objections: the 4 biggest reasons they hesitate before buying an info product in this niche

        Step 2 — Pain Point Analysis
        List 8 specific, visceral pain points this audience has with "${keyword}".
        Each pain point must name the pain AND what it costs them (time, money, status, or peace of mind).
        Bad: "It's hard to get clients." Good: "They quote jobs by gut feel and lose $500+ per project underpricing, then resent every hour they work."

        Step 3 — Solutions
        For each pain point, one concise, tactical solution (the mechanism, not a platitude).

        Step 4 — Market Angle
        One sentence: the unique positioning angle that makes this product different from the free content already on YouTube.

        Step 5 — $100M Offer (Alex Hormozi's Value Equation)
        - dreamOutcome: the specific result, stated with a number or timeframe
        - perceivedLikelihood: the proof mechanism that makes success feel inevitable
        - timeDelay: how fast they see the first win
        - effortSacrifice: why this takes less effort than what they're doing now

        Return the output as JSON.
      `,
      config: {
        // Reduce thinking budget to reserve tokens for the large JSON output
        thinkingConfig: { thinkingBudget: 2048 },
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            audienceProfile: {
              type: Type.OBJECT,
              properties: {
                who: { type: Type.STRING },
                currentState: { type: Type.STRING },
                desiredState: { type: Type.STRING },
                objections: { type: Type.ARRAY, items: { type: Type.STRING } }
              }
            },
            painPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            solutions: { type: Type.ARRAY, items: { type: Type.STRING } },
            marketAngle: { type: Type.STRING },
            hormoziOffer: {
              type: Type.OBJECT,
              properties: {
                dreamOutcome: { type: Type.STRING },
                perceivedLikelihood: { type: Type.STRING },
                timeDelay: { type: Type.STRING },
                effortSacrifice: { type: Type.STRING }
              }
            }
          }
        }
      }
    });
    return parseJson<MarketResearch>(response.text, "Market Research");
  }, "Market Research");

/**
 * STEP 3: Title & Outline
 * Uses the research context to build the structure.
 */
export const generateTitleAndOutline = async (keyword: string, researchData: MarketResearch): Promise<BookStructure> =>
  withRetry(async () => {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: `
        Market research context:
        ${JSON.stringify(researchData)}

        You are structuring a paid ebook for the niche "${keyword}" that this audience would happily pay $27+ for.

        Step 1 — Title
        Draft 3 titles, then select the strongest. A strong title states a specific outcome, implies a timeframe or mechanism, and pre-handles the audience's biggest objection.
        Formula examples: "The [Mechanism] Method: [Outcome] in [Timeframe] Without [Objection]".
        Avoid generic words like "Ultimate Guide", "Mastery", "Secrets".
        Also write a subtitle that names the audience and the promise, and a one-sentence rationale for the pick.

        Step 2 — Outline
        Create an 8-section outline for the selected title:
        - Section 1: an introduction that agitates the pain and sells the reader on finishing the book.
        - Sections 2-7: one core step or pillar each, sequenced so each builds on the last toward the dream outcome ("${researchData.hormoziOffer?.dreamOutcome || keyword}").
        - Section 8: a conclusion with a concrete 3-step, 7-day action plan.
        For every section provide:
        - title: benefit-driven, specific (not "Chapter 2: Basics")
        - purpose: one sentence on what the reader can DO after this section that they couldn't before
        - bullets: 4-5 specific talking points (each a claim, tactic, or example — not a vague topic)

        Step 3 — Cover Art Direction
        Write a cover image prompt for an AI image model: describe the central visual metaphor, color palette (2-3 colors), composition, and mood. Do NOT include any text or words in the image description.

        Return JSON.
      `,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            selectedTitle: { type: Type.STRING },
            subtitle: { type: Type.STRING },
            rationale: { type: Type.STRING },
            outline: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  purpose: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
              }
            },
            coverImagePrompt: { type: Type.STRING }
          }
        }
      }
    });
    return parseJson<BookStructure>(response.text, "Outline Generation");
  }, "Outline Generation");

export interface ChapterContext {
  chapterTitle: string;
  purpose: string;
  bullets: string[];
  chapterIndex: number; // 0-based
  totalChapters: number;
  bookTitle: string;
  audience: string;
  dreamOutcome: string;
  outlineTitles: string[];
}

/**
 * STEP 5: Chapter Writing
 * Writes one chapter with full book context so chapters read as one coherent product.
 */
export const writeChapter = async (ctx: ChapterContext): Promise<string> =>
  withRetry(async () => {
    const position =
      ctx.chapterIndex === 0 ? "This is the INTRODUCTION. Hook hard, agitate the pain, promise the outcome, and preview the path. Do not teach tactics yet."
      : ctx.chapterIndex === ctx.totalChapters - 1 ? "This is the CONCLUSION. Recap the core framework in 3 sentences, then lay out the concrete 3-step, 7-day action plan, and end with a direct challenge to start today."
      : `This is chapter ${ctx.chapterIndex + 1} of ${ctx.totalChapters}. The reader has already read the previous chapters — do not re-introduce the book or repeat earlier material.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash', // Flash is excellent for pure prose generation
      contents: `
        Write one chapter of the ebook "${ctx.bookTitle}".

        Reader: ${ctx.audience}
        The book's promise: ${ctx.dreamOutcome}
        Full table of contents (for continuity, do not restate it): ${ctx.outlineTitles.join(' | ')}

        Chapter title: ${ctx.chapterTitle}
        Chapter goal: ${ctx.purpose}
        Points to cover: ${ctx.bullets.join('; ')}
        ${position}

        Structure requirements:
        - 700-900 words.
        - Open with a hook: a 2-3 sentence mini-story, a surprising number, or a sharp question. Never open with "In this chapter".
        - Do NOT repeat the chapter title as a heading — start directly with prose. Use "### " subheadings to break the chapter into 2-4 scannable sections.
        - Include at least one concrete worked example, mini case study, or realistic scenario with numbers.
        - Where you give steps, use a numbered list. Bold the key phrase of each critical idea using **double asterisks**.
        - End with a "### Key Takeaways" section: 3 bullets, then one line starting with "**Do this now:**" giving a single 10-minute action.
        - Format in clean Markdown. Use only ### headings, bold, numbered and bulleted lists — no tables, no images, no horizontal rules.
        ${STYLE_RULES}
      `,
      config: {
        maxOutputTokens: 8192
      }
    });
    const text = response.text?.trim();
    if (!text) throw new Error(`Chapter "${ctx.chapterTitle}": empty response`);
    return text;
  }, `Chapter "${ctx.chapterTitle}"`);

/**
 * STEP 6: Value-Stacking Package
 * Generates the OTO, Workbook, and Bonuses, each tied to a real objection.
 */
export const generateValueStack = async (title: string, keyword: string, researchData?: MarketResearch): Promise<ValueStack> => {
  try {
    return await withRetry(async () => {
      const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: `
          Build the commercial value stack for the ebook "${title}" (niche: "${keyword}").
          ${researchData ? `Audience objections to neutralize: ${JSON.stringify(researchData.audienceProfile?.objections || [])}
          Pain points: ${JSON.stringify(researchData.painPoints?.slice(0, 5) || [])}` : ''}

          Rules for a stack that actually sells:
          - Every bonus must neutralize ONE specific objection or remove ONE specific unit of work for the buyer. Name bonuses as [Format]: [Specific Outcome] — e.g. "Swipe File: 12 Cold Emails That Booked $4k Projects", never "Bonus Guide".
          - Bonus formats to draw from: checklist, template pack, swipe file, calculator/spreadsheet, script, cheat sheet, 5-day email course.
          - Assign realistic perceived values ($17-$97 per bonus). The math must be credible, not comical.
          - The workbook turns the ebook's chapters into fill-in-the-blank action steps (one section per major chapter).
          - The OTO is the natural NEXT problem the buyer has after finishing the ebook (done-for-you assets, advanced system, or templates at scale) with a clear ROI statement: price should feel trivial next to the outcome.
          - suggestedPrice: the front-end price for the ebook alone ($17-$47 range, ending in 7).
          - totalValue: the honest sum of all perceived values, formatted like "$391".

          Use lucide-react icon names only: "Gift", "FileText", "Target", "CheckCircle", "Star", "Zap", "Trophy", "Sparkles", "Crown", "Rocket", "Shield", "Award".

          Deliver: 5 bonuses, 1 workbook, 1 OTO, suggestedPrice, totalValue. Return JSON.
        `,
        config: {
          thinkingConfig: { thinkingBudget: 2048 }, // Reduced budget to ensure space for output
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bonuses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    icon: { type: Type.STRING },
                    value: { type: Type.STRING }
                  }
                }
              },
              workbook: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  icon: { type: Type.STRING },
                  value: { type: Type.STRING },
                  sections: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
              },
              oto: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  icon: { type: Type.STRING },
                  price: { type: Type.STRING },
                  originalPrice: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
              },
              suggestedPrice: { type: Type.STRING },
              totalValue: { type: Type.STRING }
            }
          }
        }
      });
      return parseJson<ValueStack>(response.text, "Value Stack");
    }, "Value Stack");
  } catch (error) {
    console.error("Value Stack Error:", error);
    // Fallback keeps the pipeline alive; the user can still sell the core ebook.
    return {
      bonuses: [],
      workbook: { title: "Companion Workbook", description: "Fill-in-the-blank action steps for every chapter.", icon: "FileText", value: "$47", sections: [] },
      oto: { title: "VIP Upgrade", description: "Done-for-you templates and advanced training.", icon: "Crown", price: "$97", originalPrice: "$197", bullets: [] },
      suggestedPrice: "$27",
      totalValue: "$144"
    };
  }
};

/**
 * STEP 7: Sales & Launch Kit
 * Generates the sales page, launch emails, social posts, and pricing ladder —
 * the assets that turn the ebook into a product with scalable upsells.
 */
export const generateSalesAssets = async (input: {
  title: string;
  subtitle: string;
  keyword: string;
  research: MarketResearch;
  valueStack: ValueStack;
}): Promise<SalesAssets> =>
  withRetry(async () => {
    const { title, subtitle, keyword, research, valueStack } = input;
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: `
        You are a direct-response copywriter. Create the complete launch kit for the ebook "${title}" — ${subtitle} (niche: "${keyword}").

        Offer context:
        ${JSON.stringify({
          dreamOutcome: research.hormoziOffer?.dreamOutcome,
          audience: research.audienceProfile,
          topPainPoints: research.painPoints?.slice(0, 5),
          marketAngle: research.marketAngle,
          stack: {
            suggestedPrice: valueStack.suggestedPrice,
            totalValue: valueStack.totalValue,
            bonuses: valueStack.bonuses?.map(b => `${b.title} (${b.value})`),
            workbook: `${valueStack.workbook?.title} (${valueStack.workbook?.value})`,
            oto: `${valueStack.oto?.title} at ${valueStack.oto?.price}`
          }
        })}

        Deliverable 1 — salesPage (Markdown, 600-900 words):
        # headline (outcome + timeframe + objection handled), then a one-line subhead.
        Then in order: pain agitation (speak to their current state), the turn (introduce the book as the mechanism), "What's Inside" (6 benefit bullets — each states an outcome and hints at the method, curiosity-driven), the full value stack recap with per-item values and total, price reveal anchored against totalValue, a 30-day no-questions guarantee block, an FAQ (4 real objections answered honestly), final CTA. Use ## for section headings and **bold** for emphasis.

        Deliverable 2 — emails (5-email launch sequence):
        Day 1 problem/story, Day 2 mechanism/proof, Day 3 open cart + full offer, Day 4 FAQ/objections, Day 5 close with deadline. Each: day label, a subject line under 50 characters that creates curiosity without clickbait lies, and a 120-180 word body ending with a single CTA line. Plain text, no markdown in bodies.

        Deliverable 3 — socialPosts (3 posts):
        One contrarian take, one mini value thread-starter, one direct offer post. Each under 500 characters, no hashtags spam (max 2).

        Deliverable 4 — pricingTiers (the upsell ladder, 3 tiers):
        - Tier 1 "Ebook Only" at the suggested front-end price
        - Tier 2 "Complete System" (ebook + workbook + all bonuses) at 2-2.5x tier 1 — mark highlighted: true
        - Tier 3 "VIP" (everything + the OTO) priced consistently with the OTO
        Each tier: name, price, one-line tagline, includes list.
        ${STYLE_RULES}

        Return JSON.
      `,
      config: {
        thinkingConfig: { thinkingBudget: 2048 },
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            salesPage: { type: Type.STRING },
            emails: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  body: { type: Type.STRING }
                }
              }
            },
            socialPosts: { type: Type.ARRAY, items: { type: Type.STRING } },
            pricingTiers: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  price: { type: Type.STRING },
                  tagline: { type: Type.STRING },
                  includes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  highlighted: { type: Type.BOOLEAN }
                }
              }
            }
          }
        }
      }
    });
    return parseJson<SalesAssets>(response.text, "Sales Assets");
  }, "Sales Assets");

/**
 * STEP 4: Cover Image Generation
 */
export const generateCoverImage = async (prompt: string, aspectRatio: AspectRatio = '3:4') =>
  withRetry(async () => {
    const response = await ai.models.generateImages({
      model: 'imagen-4.0-generate-001',
      prompt: `Professional ebook cover background art, portrait orientation. ${prompt}. High contrast color palette, strong central focal point, clean negative space at the top third for title placement. Modern, premium, minimalist aesthetic. Absolutely no text, no letters, no words, no people.`,
      config: {
        numberOfImages: 1,
        aspectRatio: aspectRatio,
        outputMimeType: 'image/jpeg'
      }
    });

    const base64 = response.generatedImages?.[0]?.image?.imageBytes;
    if (!base64) throw new Error("Image generation returned no image");
    return `data:image/jpeg;base64,${base64}`;
  }, "Cover Image");

export const editImageWithPrompt = async (imageBase64: string, prompt: string) =>
  withRetry(async () => {
    const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, "");
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
          { text: `Edit this image: ${prompt}. Maintain the aspect ratio and main subject but apply the requested changes.` }
        ]
      },
      config: { responseModalities: [Modality.IMAGE] }
    });
    const part = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
    if (part?.inlineData?.data) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
    throw new Error("Image edit returned no image");
  }, "Image Edit");

export const quickTitleBrainstorm = async (currentTitle: string, keyword?: string) => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-lite-latest',
      contents: `Rewrite this ebook title to be punchier and more specific${keyword ? ` for the "${keyword}" niche` : ''}: "${currentTitle}".
It must promise a concrete outcome and avoid the words "ultimate", "secrets", "mastery". Return ONLY the new title text, no quotes.`,
    });
    return response.text?.trim().replace(/^["']|["']$/g, '');
  } catch (error) {
    console.error("Title brainstorm error:", error);
    return currentTitle;
  }
};
