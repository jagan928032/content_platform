# ============================================================
#  Chronicle CMS — Optimized Production Dockerfile
#  Base: node:20-alpine  |  Non-root user  |  Multi-stage
# ============================================================

# ── Stage 1: Install production dependencies ────────────────
FROM node:20-alpine AS deps

# Add metadata labels (populated by CI/CD)
ARG BUILD_DATE
ARG BUILD_NUMBER
LABEL maintainer="chronicle-cms" \
      version="${BUILD_NUMBER}" \
      build-date="${BUILD_DATE}"

WORKDIR /app

# Copy lockfile first for layer-cache optimization
COPY package.json package-lock.json* ./

# Install only production dependencies
RUN npm ci --omit=dev && \
    npm cache clean --force

# ── Stage 2: Runtime image ──────────────────────────────────
FROM node:20-alpine AS runtime

# Install security updates and wget (for health checks)
RUN apk update && \
    apk upgrade && \
    apk add --no-cache wget && \
    rm -rf /var/cache/apk/*

WORKDIR /app

# ── Create non-root user for security ──────────────────────
RUN addgroup -S appgroup && \
    adduser  -S appuser -G appgroup

# Copy production node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy application source (explicit for clarity & security)
COPY index.js   ./
COPY index.html ./
COPY style.css  ./
COPY script.js  ./
COPY package.json ./

# Create uploads directory and assign ownership to appuser
RUN mkdir -p uploads && \
    chown -R appuser:appgroup /app

# Switch to non-root user
USER appuser

# Expose application port
EXPOSE 3000

# Docker native health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/posts || exit 1

# Start the server
CMD ["node", "index.js"]
