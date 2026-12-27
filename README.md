# SpinSpeak

Spin a topic, speak for one minute, get AI feedback.

## 1. Get a free AI key (about 2 minutes)
1. Open https://aistudio.google.com/apikey and sign in with Google.
2. Click **Create API key** and copy it. Do not add a billing account, so you can't be charged.

Never paste the key into the code or push it to GitHub.

## 2. Put the code on GitHub
1. On github.com create a new repository called `spinspeak`.
2. Choose **uploading an existing file**.
3. Unzip the download and drag the *contents* of the `spinspeak` folder into the page
   (`api`, `public`, `package.json`, `vercel.json`, `README.md`). Commit.

## 3. Deploy on Vercel
1. Sign in at https://vercel.com with GitHub.
2. **Add New → Project**, import `spinspeak`.
3. Framework Preset: **Other**. Leave build settings as they are.
4. Under **Environment Variables** add `GEMINI_API_KEY` = your key.
5. Click **Deploy**. Open the link and allow the microphone.

## Test on your own computer (optional)
    npm i -g vercel
    vercel dev
Put `GEMINI_API_KEY=your_key` in a file named `.env.local` first.

## Change things
- Topics: `public/topics.js`
- Colours: first line of `public/style.css`
- Timers: `SPEAK` and `RESEARCH` at the top of `public/app.js` (seconds)
- AI model: set `GEMINI_MODEL` in Vercel if Google renames models

## Good to know
- Free limits are small and change; if you see "limit reached", wait and retry.
- Anyone with your link uses your free quota, so share it with friends only.
- Progress is saved only in your browser.
