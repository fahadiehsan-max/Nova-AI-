require('dotenv').config();

const express = require('express');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);


const fileRoutes = require('./file-routes.cjs');
app.use('/api', (req, res, next) => {
  req.supabase = supabase;
  next();
}, fileRoutes);

app.get('/api/status', (req, res) => {
  res.json({
    app: 'Nova AI',
    status: 'Running'
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7)
      : null;

    if (!token) {
      return res.status(401).json({
        error: 'Please sign in first.'
      });
    }

    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({
        error: 'Invalid login. Please sign in again.'
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const message = req.body.message;

    if (!apiKey) {
      return res.status(500).json({
        error: 'Gemini API key is missing.'
      });
    }

    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Please enter a message.'
      });
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    let response;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          config: {
            systemInstruction: `
You are Nova AI.
You must identify yourself as Nova AI.
If someone asks "Who are you?", answer:
"I am Nova AI, your personal AI assistant."
Never introduce yourself as Gemini.
Do not mention Google's identity unless directly asked about your developer.
`
          },
          contents: message
        });
        break;
      } catch (error) {
        const details = [
          error?.status,
          error?.code,
          error?.cause?.code,
          error?.message
        ].join(' ');

        const retryable = /503|429|UNAVAILABLE|ECONNABORTED|ETIMEDOUT|fetch failed/i.test(details);

        if (!retryable || attempt === 2) throw error;

        console.log(`Gemini temporary error. Retry ${attempt + 1}/2...`);
        await wait(1000 * (2 ** attempt));
      }
    }

    res.json({
      reply: response.text || 'No response received.'
    });

  } catch (error) {
    console.error('AI Error:', error);
    res.status(500).json({
      error: 'AI response failed. Please try again.'
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Nova AI running on port ${PORT}`);
});
