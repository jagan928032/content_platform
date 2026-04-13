/**
 * Content Management Platform — Backend Server
 * Stack: Node.js + Express + Multer
 * Storage: In-memory array (no database required)
 */

const express = require('express');
const multer  = require('multer');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
const { v4: uuidv4 } = require('uuid');

const app  = express();
const PORT = process.env.PORT || 3000;

// ──────────────────────────────────────────────
// Ensure uploads directory exists
// ──────────────────────────────────────────────
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// ──────────────────────────────────────────────
// Middleware
// ──────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname)));
// Serve uploaded images
app.use('/uploads', express.static(UPLOADS_DIR));

// ──────────────────────────────────────────────
// Multer — disk storage configuration
// ──────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext      = path.extname(file.originalname);
    const safeName = `${Date.now()}-${uuidv4()}${ext}`;
    cb(null, safeName);
  },
});

const fileFilter = (_req, file, cb) => {
  const allowed = /jpeg|jpg|png|gif|webp/;
  const valid   = allowed.test(file.mimetype) && allowed.test(path.extname(file.originalname).toLowerCase());
  valid ? cb(null, true) : cb(new Error('Only image files are allowed (jpeg, jpg, png, gif, webp)'));
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
});

// ──────────────────────────────────────────────
// In-memory data store
// ──────────────────────────────────────────────
let posts = []; // Array of post objects

// ──────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────

/**
 * GET /api/posts
 * Returns all posts sorted newest-first.
 */
app.get('/api/posts', (_req, res) => {
  const sorted = [...posts].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ success: true, posts: sorted });
});

/**
 * GET /api/posts/:id
 * Returns a single post by ID.
 */
app.get('/api/posts/:id', (req, res) => {
  const post = posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ success: false, message: 'Post not found.' });
  res.json({ success: true, post });
});

/**
 * POST /api/posts
 * Creates a new post. Accepts multipart/form-data.
 * Body: title (string), content (string), image (file, optional)
 */
app.post('/api/posts', upload.single('image'), (req, res) => {
  const { title, content, author } = req.body;

  // Input validation
  if (!title || !title.trim()) {
    return res.status(400).json({ success: false, message: 'Title is required.' });
  }
  if (!content || !content.trim()) {
    return res.status(400).json({ success: false, message: 'Content is required.' });
  }

  const newPost = {
    id:        uuidv4(),
    title:     title.trim(),
    content:   content.trim(),
    author:    author ? author.trim() : 'Anonymous',
    imageUrl:  req.file ? `/uploads/${req.file.filename}` : null,
    createdAt: new Date().toISOString(),
    likes:     0,
  };

  posts.push(newPost);
  console.log(`[POST CREATED] id=${newPost.id} title="${newPost.title}"`);
  res.status(201).json({ success: true, message: 'Post created successfully!', post: newPost });
});

/**
 * DELETE /api/posts/:id
 * Deletes a post and removes its image from disk.
 */
app.delete('/api/posts/:id', (req, res) => {
  const idx = posts.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Post not found.' });

  const [deleted] = posts.splice(idx, 1);

  // Remove image file from disk if present
  if (deleted.imageUrl) {
    const filePath = path.join(__dirname, deleted.imageUrl);
    fs.unlink(filePath, err => {
      if (err) console.warn(`[WARN] Could not delete image: ${filePath}`);
    });
  }

  console.log(`[POST DELETED] id=${deleted.id}`);
  res.json({ success: true, message: 'Post deleted successfully.' });
});

/**
 * POST /api/posts/:id/like
 * Increments the like count for a post.
 */
app.post('/api/posts/:id/like', (req, res) => {
  const post = posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ success: false, message: 'Post not found.' });
  post.likes += 1;
  res.json({ success: true, likes: post.likes });
});

// ──────────────────────────────────────────────
// Global error handler (multer + others)
// ──────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error('[ERROR]', err.message);
  res.status(400).json({ success: false, message: err.message });
});

// Serve index.html for any non-API routes (SPA-like)
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ──────────────────────────────────────────────
// Start server
// ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Content Platform running at http://localhost:${PORT}`);
  console.log(`📁 Uploads stored in: ${UPLOADS_DIR}\n`);
});