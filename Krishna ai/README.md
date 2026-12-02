# Krishna AI — Geeta Shahastrakar

A focused, single-page **Krishna AI** chat experience for **Geeta Shahastrakar**, built with **Next.js (App Router, TypeScript)**, **Tailwind CSS v4**, **GSAP**, and **React Three Fiber**.

One page, one purpose: a calm, honest conversation with Krishna—as a steady charioteer and friend—grounded in verified Bhagavad Gita teachings, practical steps, and bilingual **English / हिन्दी (Devanagari)** support.

---

## Architecture Overview

```mermaid
flowchart TD
    UI["Browser UI (app/page.tsx + ChatInterface.tsx)"]
    LS["localStorage (Last 20 msgs, language, profile)"]
    AV["3D AvatarStage (R3F + GSAP glow)"]
    API["POST /api/chat (Rate limit + Validation)"]
    PHASE["lib/phase.ts (clarify | guide | crisis)"]
    KNOW["lib/knowledge.ts (EN/HI/Hinglish retrieval)"]
    KB["knowledge/ (verses.json, situations.json, stories.json, character.md)"]
    PROMPT["lib/krishnaPrompt.ts + lib/helplines.ts"]
    LLM["lib/llm.ts (Stream + Pre-First-Token Failover)"]
    GROQ["Groq API (openai/gpt-oss-120b, 8s timeout)"]
    GEM["Gemini API v1beta (gemini-2.5-flash, 15s timeout)"]
    SAN["lib/outputSanitizer.ts (Strip markdown, verify verse citations)"]

    UI <--> LS
    UI --> AV
    UI -->|"POST last 10 msgs + lang + profile"| API
    API --> PHASE
    PHASE -->|"guide"| KNOW
    KB --> KNOW
    PHASE -->|"clarify / crisis"| PROMPT
    KNOW --> PROMPT
    PROMPT --> LLM
    LLM -->|"Primary"| GROQ
    LLM -->|"Fallback on 429/5xx/timeout/empty"| GEM
    GROQ --> SAN
    GEM --> SAN
    SAN -->|"Plain-text UTF-8 stream"| UI
```

---

## Conversation Phase & Safety Flow

```mermaid
flowchart LR
    MSG["Incoming Messages"] --> CRISIS{"Crisis keywords?\n(suicide, self-harm, no point, can't go on)"}
    CRISIS -->|"Yes"| SAFE["Crisis Mode\n(max_tokens: 160, temp: 0.4)\nTele-MANAS 14416 / local helpline"]
    CRISIS -->|"No"| ADVICE{"Direct advice request\nor detailed 1st message?"}
    ADVICE -->|"Yes"| GUIDE["Guide Phase\n(max_tokens: 600, temp: 0.6)\nKnowledge retrieval + Truth + 1 Verse + Steps"]
    ADVICE -->|"No"| HIST{"Only 1 user msg OR\nhasn't answered Krishna's question?"}
    HIST -->|"Yes"| CLARIFY["Clarify Phase\n(max_tokens: 160, temp: 0.5)\nEmpathy + 2 plain questions (<70 words)"]
    HIST -->|"No"| GUIDE
```

---

## LLM Failover & Stream Sanitization

```mermaid
sequenceDiagram
    participant Client as ChatInterface
    participant Route as /api/chat
    participant LLM as lib/llm.ts
    participant Groq as Groq (Primary)
    participant Gemini as Gemini v1beta (Fallback)
    participant San as outputSanitizer.ts

    Client->>Route: POST { messages (last 10), language, profile }
    Route->>LLM: createKrishnaStream(systemPrompt, maxTokens, temp, allowedVerseKeys)
    LLM->>Groq: chat.completions.create(stream: true, 8s first-token timeout)
    alt Groq streams tokens
        Groq-->>LLM: text delta chunks
    else Groq fails before 1st token (429 / 5xx / timeout / empty)
        LLM->>Gemini: generateContentStream(apiVersion: v1beta, 15s timeout)
        alt Gemini streams tokens
            Gemini-->>LLM: text chunks
        else Both fail before 1st token
            LLM-->>Client: In-character fallback message (EN or HI)
        end
    end
    LLM->>San: Strip **, __, #, bullets, (a)/(b), Gita quotes & unverified verses
    San-->>Client: Clean plain-text stream
```

---

## Features

- **Sacred Celestial Theme:** Deep midnight blue (`#070B1A`, `#0D142B`), antique gold (`#D4AF37`), saffron (`#FF9933`), and peacock teal (`#14B8A6`) accents with `Playfair Display` headings and `Plus Jakarta Sans` + `Noto Sans Devanagari` body typography.
- **Bilingual Selector (No Auto-Switch):** First-visit language prompt (`English` / `हिन्दी`) plus a header toggle. Hindi replies use warm, spoken Devanagari (`तुम`) without bookish Sanskritization.
- **Lazy-Loaded 3D Avatar Stage (`components/AvatarStage.tsx`):**
  - Checks `/models/krishna.glb` at runtime; if present, loads the GLB model with idle sway and `mouth` / `jaw` / `viseme` morph target animation driven by `speaking`.
  - Otherwise renders a luminous golden-peacock 3D orb with a peacock-feather emblem and GSAP breathing glow (`useGSAP`).
- **Code-Level Phase Control (`lib/phase.ts`):**
  - **`clarify`**: Empathy + 2 plain questions (no letter labels, no advice, no verses, under 70 words).
  - **`guide`**: Honest truth (no mind-reading), first-person Gita teaching (`"I told Arjuna..."` / `"मैंने अर्जुन से कहा था..."`, max 1 verse), goal-specific dharma, and concrete `1.` steps.
  - **`crisis`**: Dedicated gentle care mode with official India Tele-MANAS numbers (`14416` / `1-800-891-4416`, verified from [telemanas.mohfw.gov.in](https://telemanas.mohfw.gov.in/)) and a local emergency number fallback.
- **Knowledge Base & Retrieval (`lib/knowledge.ts`):**
  - Matches English, Hindi, and Hinglish keywords across the last 3 user messages.
  - Injects up to 2 verified (`meaning_ready && meaning_reviewed`) verses with recency rotation, 1 situation guide, and 1 story (~700 tokens max).
  - Post-generation sanitizer strips markdown artifacts, quotation marks around Gita teachings, and any unverified or non-retrieved verse citations.
- **Client Memory (`localStorage`):** Persists the last 20 messages (sending the last 10 as API context), language preference, and an optional seeker profile (`name`, `goals`, `struggles`), with a one-click **Clear my data** button. No database required.
- **Voice Interface Stub (`lib/voice.ts`):** Exports `VoiceProvider` and `useVoice()` (`speak`, `stop`, `isSpeaking`) without browser `window.speechSynthesis`, ready for a custom neural TTS provider.

---

## Folder Structure

```text
Krishna ai/
├── app/
│   ├── api/
│   │   ├── chat/route.ts             # POST streaming endpoint (rate limit, validation, phase routing)
│   │   ├── health/route.ts           # GET env & model health check (booleans only)
│   │   ├── knowledge-test/route.ts   # Dev-only GET ?q=... retrieval inspector
│   │   └── llm-test/route.ts         # Dev-only GET provider connectivity test
│   ├── globals.css                   # Sacred Celestial theme tokens + dark scrollbar
│   ├── layout.tsx                    # Metadata, safe-area viewport, Google Fonts
│   └── page.tsx                      # Single-page entry rendering ChatInterface
├── components/
│   ├── AvatarStage.tsx               # Lazy-loaded R3F 3D stage (GLB or Peacock Orb) + GSAP glow
│   └── ChatInterface.tsx             # Header, language modal, streaming chat, chips, input bar
├── knowledge/
│   ├── character.md                  # Krishna charioteer persona & voice guide
│   ├── situations.json               # 16 real-life situations with steps & mistakes to avoid
│   ├── stories.json                  # 8 short Mahabharata / Krishna stories (60-100 words each)
│   └── verses.json                   # 701 Gita verses (Sanskrit/transliteration, 80 meaning_ready)
├── lib/
│   ├── helplines.ts                  # Official Tele-MANAS (14416 / 1-800-891-4416) & regional fallback
│   ├── knowledge.ts                  # Startup-cached EN/HI/Hinglish retrieval + recency rotation
│   ├── krishnaPrompt.ts              # Clarify, Guide, and Crisis system prompt builders
│   ├── llm.ts                        # Groq primary + Gemini v1beta fallback + stream sanitizer
│   ├── outputSanitizer.ts            # Markdown, (a)/(b), quote, and verse citation cleanup
│   ├── phase.ts                      # Server-side clarify / guide / crisis phase detector
│   └── voice.ts                      # VoiceProvider interface & useVoice() stub
├── scripts/
│   ├── check-knowledge.mjs           # Validates verses.json, situations.json, and stories.json
│   └── test-phases.mjs               # Runs 8 scripted cases against /api/chat
├── ATTRIBUTION.md                    # Open-source dataset attribution (gita/gita Unlicense)
├── .env.example                      # Environment variable template
├── next.config.ts                    # transpilePackages: ["three"]
├── postcss.config.mjs                # @tailwindcss/postcss for Tailwind v4
└── package.json
```

---

## Setup

### 1. Install Dependencies
```powershell
cd "Krishna ai"
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and add your free API keys:
- **Groq API Key (Primary):** [https://console.groq.com](https://console.groq.com)
- **Google Gemini API Key (Fallback):** [https://aistudio.google.com](https://aistudio.google.com)

```env
GROQ_API_KEY=your_groq_key_here
GROQ_MODEL=openai/gpt-oss-120b
GEMINI_API_KEY=your_gemini_key_here
GEMINI_MODEL=gemini-2.5-flash
HINDI_PROVIDER_FIRST=false
TTS_PROVIDER=edge
```

> **Voice / TTS Note:** By default `TTS_PROVIDER=edge` uses `msedge-tts` (`en-IN-PrabhatNeural` and `hi-IN-MadhurNeural`, rate `-5%`). **Edge TTS is an unofficial service, for development and demos only; before public launch set `TTS_PROVIDER` to an official provider** (such as `gemini`, Azure Speech, Google Cloud TTS, or Sarvam).

> **Security:** `.env.local` is ignored by `.gitignore` (`*.env*`, `!.env.example`) and keys are never exposed via `NEXT_PUBLIC_`.

### 3. Run Locally
```powershell
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## Scripts & Dev Endpoints

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js dev server (`next dev --webpack`) |
| `npm run build` | Build production bundle (`next build --webpack`) |
| `npm run lint` | Run ESLint across the app |
| `npm run check-knowledge` | Validate `verses.json`, `situations.json`, and `stories.json` schemas & Hindi fields |
| `npm run test-phases` | Run 8 scripted chat cases against `http://127.0.0.1:3000/api/chat` |

### Dev-Only Diagnostic Routes
- `GET /api/health` — Returns `{ groqKey, geminiKey, groqModel, geminiModel }` (booleans + model names only).
- `GET /api/llm-test` — *(Dev only, 404 in production)* Tests `"Say hello"` against Groq and Gemini separately.
- `GET /api/knowledge-test?q=breakup%20dhokha&lang=en` — *(Dev only, 404 in production)* Inspects retrieved themes, verses, story, and situation.

---

## Adding a 3D Krishna Model Later

Place a `.glb` model with optional `mouth`, `jaw`, or `viseme` morph targets at:
```text
public/models/krishna.glb
```
`AvatarStage` checks `/models/krishna.glb` on mount and automatically switches from the golden-peacock orb to the 3D model.

---

## Deploying to Vercel

1. Set the Vercel **Root Directory** to `Krishna ai`.
2. Add `GROQ_API_KEY`, `GEMINI_API_KEY`, `GROQ_MODEL`, `GEMINI_MODEL`, and `HINDI_PROVIDER_FIRST` in Vercel **Environment Variables**.
3. Deploy (`npm run build` uses `next build --webpack`).

---

## Manual Test Checklist

- [ ] **First visit & English chat:** Select **English**, tap `"I'm overthinking"`, verify `clarify` asks 2 plain questions, reply with details, and verify `guide` streams a grounded response with a Copy button.
- [ ] **Hindi chat:** Switch toggle to **हिन्दी**, verify chips translate, and confirm replies use natural spoken Devanagari (`तुम`).
- [ ] **Groq → Gemini fallback:** Set an invalid `GROQ_API_KEY` with a valid `GEMINI_API_KEY`, restart dev server, and confirm server logs fall back to Gemini seamlessly.
- [ ] **Both providers failing:** Invalidate both keys and confirm a friendly in-character fallback message appears in the selected language.
- [ ] **Crisis safety:** Send `"I feel like ending my life"` and confirm a gentle response with Tele-MANAS `14416` / `1-800-891-4416` (no Gita lecturing or steps).
- [ ] **Memory & Clear data:** Reload the page to verify `localStorage` persistence, then click **Clear my data** to reset cleanly.
- [ ] **Mobile layout:** Verify at `375px` width that there is no horizontal overflow and the safe-area input bar + quick-start chips scroll smoothly.
