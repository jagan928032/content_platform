#!/bin/bash
# ============================================================
#  health-check.sh — Post-deployment application health check
#  Used by: Jenkins pipeline (Stage 7) + cron / systemd timer
#  Returns: exit 0 on success, exit 1 on failure (triggers rollback)
# ============================================================
set -euo pipefail

# ── Config ──────────────────────────────────────────────────
APP_NAME="${APP_NAME:-chronicle-app}"
APP_PORT="${HOST_PORT:-3000}"
HEALTH_URL="http://localhost:${APP_PORT}/api/posts"
MAX_RETRIES=10          # attempts before giving up
RETRY_INTERVAL=6        # seconds between retries
TIMEOUT=5               # curl timeout per request

# ── Colours for readability ──────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

log()  { echo -e "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
pass() { echo -e "  ${GREEN}✅ $*${NC}"; }
warn() { echo -e "  ${YELLOW}⚠️  $*${NC}"; }
fail() { echo -e "  ${RED}❌ $*${NC}"; }

# ── 1. Check Docker container is running ────────────────────
log "Checking container status for '${APP_NAME}'…"
if ! docker inspect --format '{{.State.Running}}' "${APP_NAME}" 2>/dev/null | grep -q '^true$'; then
  fail "Container '${APP_NAME}' is NOT running."
  exit 1
fi
pass "Container is running."

# ── 2. Check container healthcheck state ────────────────────
HEALTH_STATE=$(docker inspect --format '{{.State.Health.Status}}' "${APP_NAME}" 2>/dev/null || echo "unknown")
log "Docker healthcheck state: ${HEALTH_STATE}"
if [[ "${HEALTH_STATE}" == "unhealthy" ]]; then
  warn "Container is marked unhealthy — proceeding with HTTP check."
fi

# ── 3. HTTP endpoint check with retries ─────────────────────
log "Checking HTTP endpoint: ${HEALTH_URL}"
ATTEMPT=0
HTTP_STATUS=0
while [ $ATTEMPT -lt $MAX_RETRIES ]; do
  ATTEMPT=$((ATTEMPT + 1))
  log "  Attempt ${ATTEMPT}/${MAX_RETRIES}…"

  HTTP_STATUS=$(curl --silent --output /dev/null --write-out "%{http_code}" \
    --connect-timeout "${TIMEOUT}" --max-time "${TIMEOUT}" \
    "${HEALTH_URL}" 2>/dev/null || echo "000")

  if [[ "${HTTP_STATUS}" == "200" ]]; then
    pass "HTTP 200 received — app is healthy! ✨"
    break
  fi

  warn "Got HTTP ${HTTP_STATUS} — waiting ${RETRY_INTERVAL}s before retry…"
  sleep "${RETRY_INTERVAL}"
done

if [[ "${HTTP_STATUS}" != "200" ]]; then
  fail "Health check FAILED after ${MAX_RETRIES} attempts (last status: ${HTTP_STATUS})."
  log "Container logs (last 30 lines):"
  docker logs --tail 30 "${APP_NAME}" 2>&1 || true
  exit 1
fi

# ── 4. Validate JSON response ────────────────────────────────
log "Validating API response payload…"
RESPONSE=$(curl --silent --max-time "${TIMEOUT}" "${HEALTH_URL}" 2>/dev/null || echo "")
if echo "${RESPONSE}" | grep -q '"success":true'; then
  pass "API response contains expected 'success:true' field."
else
  warn "Response did not contain expected field. Raw: ${RESPONSE:0:200}"
fi

# ── 5. Resource sanity check ─────────────────────────────────
log "Checking container resource usage…"
docker stats "${APP_NAME}" --no-stream --format \
  "  CPU: {{.CPUPerc}} | MEM: {{.MemUsage}} | NET: {{.NetIO}}"

# ── Summary ──────────────────────────────────────────────────
echo ""
pass "=== Health check PASSED — Chronicle CMS is operational! ==="
exit 0
