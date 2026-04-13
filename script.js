/**
 * Chronicle — script.js
 * Frontend logic: API calls, DOM manipulation, form handling
 */

'use strict';

// ─────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────
const API_BASE = '/api';

// ─────────────────────────────────────────────────────────────
// DOM Element References
// ─────────────────────────────────────────────────────────────
const feedArea       = document.getElementById('feedArea');
const postForm       = document.getElementById('postForm');
const titleInput     = document.getElementById('titleInput');
const contentInput   = document.getElementById('contentInput');
const authorInput    = document.getElementById('authorInput');
const imageInput     = document.getElementById('imageInput');
const uploadZone     = document.getElementById('uploadZone');
const uploadPreview  = document.getElementById('uploadPreview');
const previewImg     = document.getElementById('previewImg');
const removeImgBtn   = document.getElementById('removeImgBtn');
const submitBtn      = document.getElementById('submitBtn');
const submitLabel    = document.getElementById('submitLabel');
const submitSpinner  = document.getElementById('submitSpinner');
const charCount      = document.getElementById('charCount');
const searchInput    = document.getElementById('searchInput');
const postCountBadge = document.getElementById('postCountBadge');
const statPosts      = document.getElementById('statPosts');
const statLikes      = document.getElementById('statLikes');
const toastContainer = document.getElementById('toastContainer');
const navCreateBtn   = document.getElementById('navCreateBtn');
const navHomeBtn     = document.getElementById('navHomeBtn');
const heroCreateBtn  = document.getElementById('heroCreateBtn');
const modalOverlay   = document.getElementById('modalOverlay');
const modalClose     = document.getElementById('modalClose');
const modalTitle     = document.getElementById('modalTitle');
const modalAuthor    = document.getElementById('modalAuthor');
const modalDate      = document.getElementById('modalDate');
const modalAvatar    = document.getElementById('modalAvatar');
const modalContent   = document.getElementById('modalContent');
const modalImage     = document.getElementById('modalImage');

// ─────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────
let allPosts = []; // local cache of all posts for search filtering

// ─────────────────────────────────────────────────────────────
// Utility — Toast Notifications
// ─────────────────────────────────────────────────────────────
/**
 * Shows a toast notification.
 * @param {string} message
 * @param {'success'|'error'} type
 */
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${type === 'success' ? '✅' : '❌'}</span><span>${message}</span>`;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => toast.remove());
  }, 3500);
}

// ─────────────────────────────────────────────────────────────
// Utility — Date Formatting
// ─────────────────────────────────────────────────────────────
/**
 * Formats an ISO date string to a readable relative/absolute form.
 * @param {string} isoString
 * @returns {string}
 */
function formatDate(isoString) {
  const date  = new Date(isoString);
  const now   = new Date();
  const diffMs = now - date;
  const diffMin  = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);
  const diffDay  = Math.floor(diffMs / 86400000);

  if (diffMin  < 1)  return 'Just now';
  if (diffMin  < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay  < 7)  return `${diffDay}d ago`;

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Returns initials from a name string for avatar display.
 * @param {string} name
 * @returns {string}
 */
function getInitials(name) {
  return name
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() || '')
    .join('');
}

// ─────────────────────────────────────────────────────────────
// API Helpers
// ─────────────────────────────────────────────────────────────
/**
 * Fetches all posts from the backend.
 * @returns {Promise<Array>}
 */
async function fetchPosts() {
  const res = await fetch(`${API_BASE}/posts`);
  if (!res.ok) throw new Error('Failed to load posts.');
  const data = await res.json();
  return data.posts;
}

/**
 * Creates a new post via FormData POST request.
 * @param {FormData} formData
 * @returns {Promise<Object>}
 */
async function createPost(formData) {
  const res = await fetch(`${API_BASE}/posts`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to create post.');
  return data.post;
}

/**
 * Deletes a post by ID.
 * @param {string} id
 */
async function deletePost(id) {
  const res = await fetch(`${API_BASE}/posts/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to delete post.');
}

/**
 * Likes a post by ID.
 * @param {string} id
 * @returns {Promise<number>} updated like count
 */
async function likePost(id) {
  const res = await fetch(`${API_BASE}/posts/${id}/like`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Failed to like post.');
  return data.likes;
}

// ─────────────────────────────────────────────────────────────
// Render — Single Post Card
// ─────────────────────────────────────────────────────────────
/**
 * Creates and returns a DOM element for a single post card.
 * @param {Object} post
 * @returns {HTMLElement}
 */
function createPostCard(post) {
  const article = document.createElement('article');
  article.className = 'post-card';
  article.setAttribute('role', 'listitem');
  article.dataset.postId = post.id;

  const initials    = getInitials(post.author || 'Anon');
  const dateStr     = formatDate(post.createdAt);
  const shortContent = post.content.length > 180
    ? post.content.slice(0, 180) + '…'
    : post.content;

  const imageHTML = post.imageUrl
    ? `<div class="post-image-wrap">
         <img src="${post.imageUrl}" alt="${escapeHtml(post.title)}" loading="lazy" />
         <div class="img-overlay"></div>
       </div>`
    : '';

  article.innerHTML = `
    ${imageHTML}
    <div class="post-body">
      <div class="post-meta">
        <div class="post-avatar" aria-hidden="true">${initials}</div>
        <div class="post-meta-info">
          <div class="post-author">${escapeHtml(post.author)}</div>
          <div class="post-date" title="${new Date(post.createdAt).toLocaleString()}">${dateStr}</div>
        </div>
      </div>

      <h3 class="post-title">${escapeHtml(post.title)}</h3>
      <p class="post-content">${escapeHtml(shortContent)}</p>

      <div class="post-footer">
        <div class="post-actions">
          <button
            class="action-btn like-btn"
            data-post-id="${post.id}"
            aria-label="Like post"
          >
            ♥ <span class="like-count">${post.likes}</span>
          </button>
          <button
            class="action-btn delete-btn"
            data-post-id="${post.id}"
            aria-label="Delete post"
          >
            🗑 Delete
          </button>
        </div>
        <button
          class="read-more-btn"
          data-post-id="${post.id}"
          aria-label="Read full post"
        >
          Read more →
        </button>
      </div>
    </div>
  `;

  // ── Event: Like ──
  article.querySelector('.like-btn').addEventListener('click', async (e) => {
    const btn   = e.currentTarget;
    const count = btn.querySelector('.like-count');
    btn.disabled  = true;
    try {
      const likes = await likePost(post.id);
      post.likes  = likes;
      count.textContent = likes;
      btn.classList.add('liked');
      updateStats();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // ── Event: Delete ──
  article.querySelector('.delete-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!confirm(`Delete "${post.title}"? This action cannot be undone.`)) return;
    btn.disabled = true;
    btn.textContent = 'Deleting…';
    try {
      await deletePost(post.id);
      allPosts = allPosts.filter(p => p.id !== post.id);
      article.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      article.style.opacity    = '0';
      article.style.transform  = 'translateY(-10px)';
      setTimeout(() => article.remove(), 320);
      renderFeedFromCache();
      updateStats();
      showToast('Post deleted successfully.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.innerHTML = '🗑 Delete';
    }
  });

  // ── Event: Read More ──
  article.querySelector('.read-more-btn').addEventListener('click', () => openModal(post));

  return article;
}

// ─────────────────────────────────────────────────────────────
// Render — Feed
// ─────────────────────────────────────────────────────────────
function removeSkeleton() {
  document.getElementById('skel1')?.remove();
  document.getElementById('skel2')?.remove();
}

/**
 * Renders posts from the allPosts cache, applying search filter.
 */
function renderFeedFromCache() {
  const query = (searchInput.value || '').toLowerCase().trim();
  const filtered = query
    ? allPosts.filter(p =>
        p.title.toLowerCase().includes(query) ||
        p.author.toLowerCase().includes(query) ||
        p.content.toLowerCase().includes(query)
      )
    : allPosts;

  // Clear existing post cards (but keep skeletons if still loading)
  feedArea.querySelectorAll('.post-card').forEach(el => el.remove());

  if (filtered.length === 0) {
    const empty = document.getElementById('emptyState') || (() => {
      const el = document.createElement('div');
      el.id = 'emptyState';
      el.className = 'empty-state';
      el.innerHTML = `
        <div class="empty-icon">📭</div>
        <h3>${query ? 'No results found' : 'No posts yet'}</h3>
        <p>${query ? `Nothing matched "${query}". Try a different search.` : 'Be the first to publish a story!'}</p>
      `;
      return el;
    })();
    feedArea.appendChild(empty);
  } else {
    document.getElementById('emptyState')?.remove();
    filtered.forEach(post => feedArea.appendChild(createPostCard(post)));
  }

  postCountBadge.textContent = `${filtered.length} post${filtered.length !== 1 ? 's' : ''}`;
}

/**
 * Loads all posts from the API and renders the feed.
 */
async function loadFeed() {
  try {
    allPosts = await fetchPosts();
    removeSkeleton();
    renderFeedFromCache();
    updateStats();
  } catch (err) {
    removeSkeleton();
    feedArea.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <h3>Could not load posts</h3>
        <p>${err.message}</p>
      </div>`;
  }
}

// ─────────────────────────────────────────────────────────────
// Stats Update
// ─────────────────────────────────────────────────────────────
function updateStats() {
  statPosts.textContent = allPosts.length;
  statLikes.textContent = allPosts.reduce((sum, p) => sum + (p.likes || 0), 0);
}

// ─────────────────────────────────────────────────────────────
// Modal
// ─────────────────────────────────────────────────────────────
function openModal(post) {
  modalTitle.textContent  = post.title;
  modalAuthor.textContent = post.author;
  modalDate.textContent   = new Date(post.createdAt).toLocaleString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
  modalAvatar.textContent = getInitials(post.author);
  modalContent.textContent = post.content;

  if (post.imageUrl) {
    modalImage.src = post.imageUrl;
    modalImage.alt = post.title;
    modalImage.style.display = 'block';
  } else {
    modalImage.style.display = 'none';
  }

  modalOverlay.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modalOverlay.style.display = 'none';
  document.body.style.overflow = '';
}

modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

// ─────────────────────────────────────────────────────────────
// Form — Image Upload Preview
// ─────────────────────────────────────────────────────────────
imageInput.addEventListener('change', () => {
  const file = imageInput.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  previewImg.src = url;
  uploadPreview.style.display = 'block';
  uploadZone.style.display = 'none';
});

removeImgBtn.addEventListener('click', () => {
  imageInput.value = '';
  previewImg.src   = '';
  uploadPreview.style.display = 'none';
  uploadZone.style.display    = 'block';
});

// Drag and drop support
uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) {
    // Transfer to the input
    const dt = new DataTransfer();
    dt.items.add(file);
    imageInput.files = dt.files;
    imageInput.dispatchEvent(new Event('change'));
  }
});

// Character counter for content
contentInput.addEventListener('input', () => {
  charCount.textContent = contentInput.value.length;
});

// ─────────────────────────────────────────────────────────────
// Form — Submit New Post
// ─────────────────────────────────────────────────────────────
postForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const title   = titleInput.value.trim();
  const content = contentInput.value.trim();
  const author  = authorInput.value.trim() || 'Anonymous';

  // Client-side validation
  if (!title) {
    showToast('Title is required.', 'error');
    titleInput.focus();
    return;
  }
  if (!content) {
    showToast('Content is required.', 'error');
    contentInput.focus();
    return;
  }

  // Show loading state
  submitBtn.disabled         = true;
  submitLabel.textContent    = 'Publishing…';
  submitSpinner.style.display = 'inline-block';

  try {
    const formData = new FormData();
    formData.append('title',   title);
    formData.append('content', content);
    formData.append('author',  author);
    if (imageInput.files[0]) {
      formData.append('image', imageInput.files[0]);
    }

    const newPost = await createPost(formData);

    // Prepend to local cache and re-render
    allPosts.unshift(newPost);
    removeSkeleton();
    renderFeedFromCache();
    updateStats();

    // Reset form
    postForm.reset();
    charCount.textContent = '0';
    uploadPreview.style.display = 'none';
    uploadZone.style.display    = 'block';
    previewImg.src = '';

    showToast('🎉 Post published successfully!', 'success');

    // Scroll to feed
    document.getElementById('feedSection').scrollIntoView({ behavior: 'smooth', block: 'start' });

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    submitBtn.disabled          = false;
    submitLabel.textContent     = '✦ Publish Post';
    submitSpinner.style.display = 'none';
  }
});

// ─────────────────────────────────────────────────────────────
// Search — Live Filter
// ─────────────────────────────────────────────────────────────
searchInput.addEventListener('input', () => renderFeedFromCache());

// ─────────────────────────────────────────────────────────────
// Navbar / Hero Buttons
// ─────────────────────────────────────────────────────────────
function scrollToCreateForm() {
  document.getElementById('createPostCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  titleInput.focus({ preventScroll: true });
}

navCreateBtn.addEventListener('click', scrollToCreateForm);
heroCreateBtn.addEventListener('click', scrollToCreateForm);
navHomeBtn.addEventListener('click', () => {
  document.getElementById('feedSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ─────────────────────────────────────────────────────────────
// Trending Tags — append tag text to search
// ─────────────────────────────────────────────────────────────
document.querySelectorAll('.tag').forEach(tag => {
  tag.addEventListener('click', () => {
    searchInput.value = tag.dataset.tag;
    renderFeedFromCache();
    document.getElementById('feedSection').scrollIntoView({ behavior: 'smooth' });
  });
});

// ─────────────────────────────────────────────────────────────
// Security Utility — Prevent XSS
// ─────────────────────────────────────────────────────────────
/**
 * Escapes HTML special characters to prevent XSS.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return String(str).replace(/[&<>"']/g, m => map[m]);
}

// ─────────────────────────────────────────────────────────────
// Init — Load Feed on Page Ready
// ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', loadFeed);
