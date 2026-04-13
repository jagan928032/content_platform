#!/bin/bash
# ============================================================
#  rollback.sh — Automatic rollback to previous Docker image
#  Triggered by Jenkins on deploy/health-check failure
# ============================================================
set -euo pipefail

APP_NAME="${APP_NAME:-chronicle-app}"
ROLLBACK_FILE=".rollback-info"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
log()  { echo -e "[$(date '+%H:%M:%S')] $*"; }
warn() { echo -e "  ${YELLOW}⚠️  $*${NC}"; }
pass() { echo -e "  ${GREEN}✅ $*${NC}"; }
fail() { echo -e "  ${RED}❌ $*${NC}"; }

log "🔄 ROLLBACK initiated for '${APP_NAME}'…"

# ── Read previous image tag ──────────────────────────────────
if [[ ! -f "${ROLLBACK_FILE}" ]]; then
  warn "No rollback info file found (${ROLLBACK_FILE}) — cannot auto-rollback."
  exit 1
fi

PREV_IMAGE=$(cat "${ROLLBACK_FILE}" | grep -oP '(?<=Previous image: ).*' || echo "")

if [[ -z "${PREV_IMAGE}" || "${PREV_IMAGE}" == "none" ]]; then
  warn "No previous image recorded — skipping rollback."
  exit 1
fi

log "Rolling back to image: ${PREV_IMAGE}"

# ── Stop current (broken) container ──────────────────────────
docker stop "${APP_NAME}" 2>/dev/null && docker rm "${APP_NAME}" 2>/dev/null || true

# ── Start previous image ──────────────────────────────────────
docker run -d \
  --name "${APP_NAME}" \
  --restart unless-stopped \
  -p 3000:3000 \
  -v "$(pwd)/uploads:/app/uploads" \
  "${PREV_IMAGE}"

# ── Verify rollback worked ───────────────────────────────────
sleep 8
STATUS=$(curl -so /dev/null -w "%{http_code}" http://localhost:3000/api/posts 2>/dev/null || echo "000")
if [[ "${STATUS}" == "200" ]]; then
  pass "Rollback successful! App running on ${PREV_IMAGE}"
else
  fail "Rollback ALSO failed (HTTP ${STATUS}). Manual intervention required!"
  docker logs --tail 20 "${APP_NAME}" || true
  exit 1
fi
