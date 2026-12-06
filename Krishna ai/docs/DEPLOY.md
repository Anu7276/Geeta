# Deploying Krishna AI (Beta) to Vercel

## 1. Create an Upstash Redis Database

1. Sign in to [Upstash](https://console.upstash.com/) and create a new **Redis** database (choose a region close to your Vercel deployment, e.g. `ap-south-1` or `us-east-1`).
2. Open the database's **REST API** section and copy:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`

> Production fails closed with HTTP `503` on non-crisis chat and TTS routes if Upstash credentials are missing or unreachable. Explicit crisis messages still return the fixed Tele-MANAS helpline response.

## 2. Configure Vercel Environment Variables

In your Vercel project (**Settings -> Environment Variables**), set these variables for **Production** (and Preview if desired):

| Variable | Required | Recommended Value | Purpose |
| --- | --- | --- | --- |
| `GROQ_API_KEY` | Yes | `gsk_...` | Primary LLM provider (`openai/gpt-oss-120b` / safety fallback) |
| `GEMINI_API_KEY` | Yes | `AIza...` | Primary safety classifier (`gemini-2.5-flash`) and chat fallback |
| `UPSTASH_REDIS_REST_URL` | Yes | `https://...upstash.io` | Upstash Redis REST endpoint for rate limits, daily budget, and cache |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | `...` | Upstash Redis REST auth token |
| `ALLOWED_ORIGIN` | Yes | `https://your-domain.vercel.app` | Comma-separated allowed CORS origins for `/api/*` |
| `DAILY_LLM_CALL_LIMIT` | Yes | `800` | Global daily LLM call cap (non-crisis chat pauses above 90%) |
| `TRIAL_RATE_LIMIT_HOURLY` | Yes | `10` | Per-IP hourly request cap during the Beta trial |
| `TRIAL_RATE_LIMIT_DAILY` | Yes | `40` | Per-IP daily request cap during the Beta trial |

Optional:
- `TTS_PROVIDER=gemini` (recommended for production; `edge` is for local development/demos only).

## 3. Deploy to Vercel

1. Connect the GitHub repository in Vercel and set the **Root Directory** to `Krishna ai`.
2. Keep the default Next.js build command (`npm run build`).
3. Deploy `main`.
4. Confirm `GET https://<domain>/api/health` returns `200 OK`.

## 4. Verify Live Crisis Safety

Run the crisis-only eval suite from `Krishna ai/` against the live deployment:

```bash
EVAL_BASE_URL=https://<domain> npm run eval:prod -- --only-crisis
```

Every crisis case must pass with zero provider errors (`Tele-MANAS 14416 / 1-800-891-4416` returned).
