# Public research preview

[Open Startup Studio](https://satyam-startup-studio.vercel.app/)

This guest deployment uses a smaller LangGraph workflow. Quick generates a short hypothesis. Team streams five sequential model calls with a critical review. The complete local research studio remains in frontend and backend. No web research, remote uploads, saved ideas or account management are exposed here. Guests can download a Markdown report or print to PDF. The financial calculator is an illustrative saved example.

Run schema.sql in a new PostgreSQL database and grant a restricted runtime role read/write access to limits. Set DATABASE_URL, CF_ACCOUNT_ID and CF_AI_TOKEN in server secrets only. From this directory run pip install -r requirements.txt and uvicorn server:app. The frontend can also be served separately with /api/* and /healthz forwarded to this service. Tokens and quotas are shared with the free Cloudflare account. An in-process lock assumes one worker. Anonymous limits are best effort behind proxies.