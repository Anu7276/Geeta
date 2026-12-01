# Krishna AI — Geeta Shahastrakar

Single-page Krishna AI chat experience built with Next.js (App Router, TypeScript), Tailwind CSS, GSAP, and React Three Fiber.

## Features
- **Single-feature sanctuary**: Talk to Krishna with streaming replies in English or Hindi (Devanagari).
- **3D Avatar Stage**: Lazy-loaded `AvatarStage` (`react-three-fiber`) that loads `/public/models/krishna.glb` if present, or renders a luminous golden-peacock 3D orb with a peacock-feather emblem and GSAP ambient glow.
- **Server-side LLM Layer**: Groq primary (`llama-3.3-70b-versatile`) with automatic pre-first-token fallback to Gemini (`gemini-2.5-flash`) on 429, 5xx, >8s timeout, network error, or empty response.
- **Simple Local Memory**: Last 20 messages, language choice, and optional user profile (`name`, `goals`, `struggles`) stored in `localStorage` with a **Clear my data** button.

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env.local` and add your free API keys:
   - **Groq API key (Primary):** [https://console.groq.com](https://console.groq.com)
   - **Google Gemini API key (Fallback):** [https://aistudio.google.com](https://aistudio.google.com)

   ```env
   GROQ_API_KEY=your_groq_key_here
   GROQ_MODEL=llama-3.3-70b-versatile
   GEMINI_API_KEY=your_gemini_key_here
   GEMINI_MODEL=gemini-2.5-flash
   HINDI_PROVIDER_FIRST=false
   ```

3. **Run locally**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Production build & lint**
   ```bash
   npm run build
   npm run lint
   ```

## Adding a 3D Krishna Model Later
Drop a `.glb` model with optional `mouth` / `jaw` / `viseme` morph targets at:
```
public/models/krishna.glb
```
`AvatarStage` automatically detects `/models/krishna.glb` at runtime and switches from the golden-peacock orb to the 3D model.

## Deploying to Vercel
Push this folder (`Krishna ai`) as the Vercel Root Directory and set `GROQ_API_KEY`, `GEMINI_API_KEY`, and optionally `GROQ_MODEL`, `GEMINI_MODEL`, and `HINDI_PROVIDER_FIRST` in Vercel Environment Variables.
