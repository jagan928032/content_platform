// ============================================================
//  Chronicle CMS — Local Demo Jenkinsfile
//  Works with: Local Jenkins (Docker) + SonarQube + Trivy
//  GitHub repo: https://github.com/jagan928032/content_platform
// ============================================================

pipeline {
  agent any

  environment {
    APP_NAME    = "chronicle-app"
    IMAGE_NAME  = "chronicle"
    IMAGE_TAG   = "${env.BUILD_NUMBER}"
    HOST_PORT   = "3000"
    HEALTH_URL  = "http://host.docker.internal:${HOST_PORT}/api/posts"
    SONAR_URL   = "http://sonarqube:9000"
    GIT_REPO    = "https://github.com/jagan928032/content_platform.git"
  }

  options {
    buildDiscarder(logRotator(numToKeepStr: '5'))
    timestamps()
    timeout(time: 20, unit: 'MINUTES')
    disableConcurrentBuilds()
  }

  stages {

    // ── Stage 1: Checkout ──────────────────────────────────
    stage('📥 Checkout') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 1 — Pulling code from GitHub   "
        echo "═══════════════════════════════════════"
        checkout([
          $class: 'GitSCM',
          branches: [[name: '*/main']],
          userRemoteConfigs: [[url: "${GIT_REPO}"]]
        ])
        sh '''
          echo "── Repo info ──────────────────────────"
          git log --oneline -5
          echo "── Changed files ──────────────────────"
          git diff --name-only HEAD~1 HEAD 2>/dev/null || echo "(first commit)"
          echo "── Directory structure ────────────────"
          ls -la
        '''
      }
    }

    // ── Stage 2: Build & Validate ──────────────────────────
    stage('⚙️  Build') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 2 — Install deps & validate    "
        echo "═══════════════════════════════════════"
        sh '''
          echo "Node version: $(node --version 2>/dev/null || echo NOT_INSTALLED)"
          echo "NPM  version: $(npm --version 2>/dev/null || echo NOT_INSTALLED)"

          # Validate required files
          echo "── Checking required files ──"
          for f in index.js index.html style.css script.js package.json Dockerfile; do
            if [ -f "$f" ]; then
              echo "  ✅  $f"
            else
              echo "  ❌  MISSING: $f"
              exit 1
            fi
          done

          # Install dependencies
          echo "── Installing dependencies ──"
          npm ci --omit=dev 2>&1
          echo "✅ Build complete — $(ls node_modules | wc -l | tr -d ' ') packages installed"
        '''
      }
    }

    // ── Stage 3: SonarQube Scan ───────────────────────────
    stage('🔍 SonarQube Scan') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 3 — SonarQube Code Analysis    "
        echo "═══════════════════════════════════════"
        withSonarQubeEnv('SonarQube') {
          sh '''
            # Install sonar-scanner if not present
            if ! command -v sonar-scanner &>/dev/null; then
              echo "Installing sonar-scanner via npm…"
              npm install -g sonar-scanner --silent
            fi

            sonar-scanner \
              -Dsonar.projectKey=chronicle-cms \
              -Dsonar.projectName="Chronicle CMS" \
              -Dsonar.projectVersion=1.${BUILD_NUMBER} \
              -Dsonar.sources=. \
              -Dsonar.exclusions="node_modules/**,uploads/**,devops/**" \
              -Dsonar.host.url=${SONAR_URL} \
              -Dsonar.token=${SONAR_AUTH_TOKEN}
          '''
        }
      }
    }

    // ── Quality Gate ──────────────────────────────────────
    stage('🚦 Quality Gate') {
      steps {
        echo "Waiting for SonarQube Quality Gate…"
        timeout(time: 3, unit: 'MINUTES') {
          waitForQualityGate abortPipeline: true
        }
        echo "✅ Quality Gate PASSED"
      }
    }

    // ── Stage 4: Docker Build ─────────────────────────────
    stage('🐳 Docker Build') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 4 — Building Docker Image      "
        echo "═══════════════════════════════════════"
        sh '''
          echo "── Building image: ${IMAGE_NAME}:${IMAGE_TAG} ──"
          docker build \
            --build-arg BUILD_NUMBER="${IMAGE_TAG}" \
            --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            -t ${IMAGE_NAME}:${IMAGE_TAG} \
            -t ${IMAGE_NAME}:latest \
            --progress=plain \
            . 2>&1

          echo ""
          echo "── Image details ──────────────────────"
          docker images ${IMAGE_NAME}
          echo ""
          echo "── Image layers ───────────────────────"
          docker history ${IMAGE_NAME}:${IMAGE_TAG} --no-trunc=false --format "{{.CreatedBy}}\t{{.Size}}"
        '''
      }
    }

    // ── Stage 5: Trivy Security Scan ─────────────────────
    stage('🔒 Trivy Scan') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 5 — Trivy Vulnerability Scan   "
        echo "═══════════════════════════════════════"
        sh '''
          # Install Trivy if missing
          if ! command -v trivy &>/dev/null; then
            echo "Installing Trivy…"
            curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh \
              | sh -s -- -b /usr/local/bin
          fi

          echo "Trivy version: $(trivy --version | head -1)"
          echo ""
          echo "── Scanning image: ${IMAGE_NAME}:${IMAGE_TAG} ──"

          # Full vulnerability scan (only fail on HIGH/CRITICAL)
          trivy image \
            --severity HIGH,CRITICAL \
            --exit-code 1 \
            --no-progress \
            --format table \
            ${IMAGE_NAME}:${IMAGE_TAG} 2>&1 | tee trivy-result.txt || TRIVY_EXIT=$?

          echo ""
          echo "── OS packages in image ───────────────"
          trivy image \
            --list-all-pkgs \
            --format table \
            --no-progress \
            ${IMAGE_NAME}:${IMAGE_TAG} 2>/dev/null | head -40 || true

          if [ "${TRIVY_EXIT:-0}" -ne 0 ]; then
            echo "❌ HIGH/CRITICAL vulnerabilities found — aborting."
            exit 1
          fi
          echo "✅ No HIGH/CRITICAL vulnerabilities found."
        '''
      }
      post {
        always { archiveArtifacts artifacts: 'trivy-result.txt', allowEmptyArchive: true }
      }
    }

    // ── Stage 6: Deploy ────────────────────────────────────
    stage('🚀 Deploy') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 6 — Deploying Container        "
        echo "═══════════════════════════════════════"
        sh '''
          # Save rollback reference
          PREV=$(docker ps --filter name=${APP_NAME} --format "{{.Image}}" 2>/dev/null || echo "none")
          echo "Previous image: ${PREV}" > .rollback-info
          echo "Rollback info saved: ${PREV}"

          # Stop existing container
          if docker ps -q --filter name=${APP_NAME} | grep -q .; then
            echo "Stopping existing ${APP_NAME}…"
            docker stop ${APP_NAME}
            docker rm   ${APP_NAME}
          else
            echo "No existing container to stop."
          fi

          # Run new container
          docker run -d \
            --name ${APP_NAME} \
            --restart unless-stopped \
            -p ${HOST_PORT}:3000 \
            --health-cmd "wget -qO- http://localhost:3000/api/posts || exit 1" \
            --health-interval 30s \
            --health-timeout  5s \
            --health-retries  3 \
            --health-start-period 15s \
            ${IMAGE_NAME}:${IMAGE_TAG}

          echo ""
          echo "── Running containers ─────────────────"
          docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
        '''
      }
      post {
        failure {
          sh 'bash devops/scripts/rollback.sh || true'
        }
      }
    }

    // ── Stage 7: Health Check ─────────────────────────────
    stage('❤️  Health Check') {
      steps {
        echo "═══════════════════════════════════════"
        echo " STAGE 7 — Post-deploy Health Check   "
        echo "═══════════════════════════════════════"
        sh '''
          APP_NAME=${APP_NAME} HOST_PORT=${HOST_PORT} bash devops/scripts/health-check.sh
        '''
      }
      post {
        failure {
          sh 'bash devops/scripts/rollback.sh || true'
        }
      }
    }

  } // end stages

  post {
    success {
      echo """
      ╔═══════════════════════════════════════╗
      ║  ✅  PIPELINE SUCCEEDED               ║
      ║  Build #${env.BUILD_NUMBER}           ║
      ║  Image: chronicle:${env.BUILD_NUMBER} ║
      ║  URL:   http://localhost:3000         ║
      ╚═══════════════════════════════════════╝
      """
    }
    failure {
      echo "❌ PIPELINE FAILED — check stage logs above."
    }
    always {
      sh 'docker image prune -f || true'
      cleanWs()
    }
  }

}
