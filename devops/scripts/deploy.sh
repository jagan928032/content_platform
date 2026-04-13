#!/bin/bash
# ============================================================
#  deploy.sh — SSH-based remote deployment to AWS EC2
#  Usage: ./devops/scripts/deploy.sh [EC2_PUBLIC_IP] [IMAGE_TAG]
#  Example: ./devops/scripts/deploy.sh 54.160.1.23 42
# ============================================================
set -euo pipefail

# ── Args & Config ────────────────────────────────────────────
EC2_IP="${1:-}"
IMAGE_TAG="${2:-latest}"
APP_NAME="chronicle-app"
IMAGE_NAME="chronicle"
HOST_PORT="3000"
SSH_USER="ec2-user"
SSH_KEY="${SSH_KEY_PATH:-~/.ssh/id_rsa}"
REMOTE_DIR="/opt/chronicle-cms"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
log()  { echo -e "[$(date '+%H:%M:%S')] $*"; }
pass() { echo -e "  ${GREEN}✅ $*${NC}"; }
fail() { echo -e "  ${RED}❌ $*${NC}"; exit 1; }

[[ -z "${EC2_IP}" ]] && fail "Usage: $0 <EC2_IP> [IMAGE_TAG]"

log "🚀 Deploying ${IMAGE_NAME}:${IMAGE_TAG} → ${EC2_IP}"

# ── SSH helper ────────────────────────────────────────────────
ssh_cmd() {
  ssh -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${SSH_USER}@${EC2_IP}" "$@"
}

# ── 1. Test SSH connectivity ─────────────────────────────────
log "Testing SSH connectivity…"
ssh_cmd "echo 'SSH OK'" || fail "Cannot reach ${EC2_IP} via SSH."
pass "SSH connection established."

# ── 2. Transfer Docker image ──────────────────────────────────
log "Saving and transferring Docker image…"
docker save "${IMAGE_NAME}:${IMAGE_TAG}" | \
  ssh -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${SSH_USER}@${EC2_IP}" \
  "docker load"
pass "Image transferred and loaded on EC2."

# ── 3. Create uploads dir on EC2 ─────────────────────────────
ssh_cmd "mkdir -p ${REMOTE_DIR}/uploads"

# ── 4. Stop old container (save tag for rollback) ────────────
log "Stopping existing container (if any)…"
ssh_cmd "
  docker ps -q --filter name=${APP_NAME} | grep -q . && {
    docker stop ${APP_NAME} && docker rm ${APP_NAME}
    echo 'Old container removed.'
  } || echo 'No existing container found.'
"

# ── 5. Start new container ────────────────────────────────────
log "Starting new container…"
ssh_cmd "
  docker run -d \
    --name ${APP_NAME} \
    --restart unless-stopped \
    -p ${HOST_PORT}:${HOST_PORT} \
    -v ${REMOTE_DIR}/uploads:/app/uploads \
    --health-cmd 'wget -qO- http://localhost:${HOST_PORT}/api/posts || exit 1' \
    --health-interval 30s \
    --health-timeout 5s \
    --health-retries 3 \
    --health-start-period 15s \
    ${IMAGE_NAME}:${IMAGE_TAG}
"
pass "Container started."

# ── 6. Remote health check ────────────────────────────────────
log "Running remote health check…"
ATTEMPT=0
MAX=10
while [ $ATTEMPT -lt $MAX ]; do
  ATTEMPT=$((ATTEMPT+1))
  STATUS=$(ssh_cmd "curl -so /dev/null -w '%{http_code}' http://localhost:${HOST_PORT}/api/posts" 2>/dev/null || echo "000")
  [[ "${STATUS}" == "200" ]] && { pass "App is live! HTTP 200 received."; break; }
  echo "  Attempt ${ATTEMPT}/${MAX} — got ${STATUS}, waiting 6s…"
  sleep 6
done

[[ "${STATUS}" != "200" ]] && fail "Health check failed on EC2 after ${MAX} attempts."

echo ""
pass "=== Deployment COMPLETE ==="
echo -e "${GREEN}  App URL: http://${EC2_IP}:${HOST_PORT}${NC}"
