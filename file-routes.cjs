const express = require('express');
const crypto = require('crypto');
const { createFile } = require('./file-generator.cjs');

const router = express.Router();
const downloads = new Map();

const formats = {
  pdf: { mime: 'application/pdf', extension: 'pdf' },
  word: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: 'docx' },
  ppt: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', extension: 'pptx' },
  excel: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' }
};

router.post('/create-file', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) return res.status(401).json({ error: 'Please sign in first.' });

    const { data, error } = await req.supabase.auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ error: 'Please sign in again.' });

    const { message, type } = req.body || {};
    const format = formats[type];

    if (!format || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Invalid file request.' });
    }

    if (message.length > 10000) {
      return res.status(400).json({ error: 'Request is too long.' });
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      config: {
        systemInstruction: `You are Nova AI's document writer. Create complete, organized content for the requested document. Use clear headings. For PowerPoint, start each slide with ## Slide title. For Excel, separate columns with |. Return only document content, without code fences.`
      },
      contents: message.trim()
    });

    const content = response.text;
    if (!content || !content.trim()) throw new Error('No document content generated.');

    const title = message.replace(/[^\w\s-]/g, '').trim().split(/\s+/).slice(0, 5).join('-').slice(0, 45) || 'nova-document';
    const buffer = await createFile(type, title, content);
    const id = crypto.randomUUID();
    const filename = `nova-${title}.${format.extension}`;

    downloads.set(id, {
      buffer,
      mime: format.mime,
      filename,
      expires: Date.now() + 60 * 60 * 1000
    });

    res.json({
      reply: 'Your file is ready!',
      file: {
        name: filename,
        url: `/api/download/${id}`
      }
    });
  } catch (error) {
    console.error('File generation error:', error);
    res.status(500).json({ error: 'File generation failed. Please try again.' });
  }
});

router.get('/download/:id', (req, res) => {
  const file = downloads.get(req.params.id);

  if (!file || file.expires < Date.now()) {
    downloads.delete(req.params.id);
    return res.status(404).send('This download link has expired.');
  }

  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file.buffer);
});

module.exports = router;
