// ============================================================
//  Chronicle — Jenkins Declarative Pipeline (DevSecOps)
//  Stages: Checkout → Build → SonarQube → Docker Build →
//          Trivy Scan → Deploy → Health Check
// ============================================================

pipeline {

  // ── Run on any available agent (or label your Jenkins node)
  agent any

  // ── Global environment variables ─────────────────────────
  environment {
    APP_NAME       = "chronicle-app"
    IMAGE_NAME     = "chronicle"
    IMAGE_TAG      = "${env.BUILD_NUMBER}"
    CONTAINER_PORT = "3000"
    HOST_PORT      = "3000"
    SONAR_PROJECT  = "chronicle-cms"
    TRIVY_SEVERITY = "HIGH,CRITICAL"
    HEALTH_URL     = "http://localhost:${HOST_PORT}/api/posts"

    // Jenkins credential IDs (configure in Jenkins → Credentials)
    SONAR_TOKEN    = credentials('sonarqube-token')
    AWS_KEY_ID     = credentials('aws-access-key-id')
    AWS_SECRET     = credentials('aws-secret-access-key')
  }

  // ── Build options ─────────────────────────────────────────
  options {
    buildDiscarder(logRotator(numToKeepStr: '10'))
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    disableConcurrentBuilds()
  }

  // ── Poll SCM or use webhook trigger ──────────────────────
  triggers {
    pollSCM('H/5 * * * *')   // Every 5 min — replace with webhook in prod
  }

  // ─────────────────────────────────────────────────────────
  stages {

    // ── Stage 1: Code Checkout ──────────────────────────────
    stage('Checkout') {
      steps {
        echo '🔄 Checking out source code from GitHub…'
        checkout scm
        sh '''
          echo "=== Repo Info ==="
          git log --oneline -5
          git status
        '''
      }
    }

    // ── Stage 2: Build ────────────────────────────────────
    stage('Build & Validate') {
      steps {
        echo '📦 Installing dependencies and validating project structure…'
        sh '''
          # Verify required files exist
          for f in index.js index.html style.css script.js package.json Dockerfile; do
            [ -f "$f" ] || { echo "❌ Missing required file: $f"; exit 1; }
          done
          echo "✅ Project structure valid"

          # Install Node dependencies
          node --version
          npm --version
          npm ci --omit=dev
          echo "✅ Dependencies installed"
        '''
      }
      post {
        failure { echo '❌ Build stage failed — check package.json and node version.' }
      }
    }

    // ── Stage 3: SonarQube Code Quality Scan ──────────────
    stage('SonarQube Analysis') {
      steps {
        echo '🔍 Running SonarQube static analysis…'
        withSonarQubeEnv('SonarQube') {          // 'SonarQube' = server name in Jenkins config
          sh '''
            npx sonar-scanner \
              -Dsonar.projectKey=${SONAR_PROJECT} \
              -Dsonar.projectName="Chronicle CMS" \
              -Dsonar.sources=. \
              -Dsonar.exclusions="node_modules/**,uploads/**,devops/**,*.test.js" \
              -Dsonar.javascript.lcov.reportPaths=coverage/lcov.info \
              -Dsonar.host.url=${SONAR_HOST_URL} \
              -Dsonar.token=${SONAR_TOKEN}
          '''
        }
      }
    }

    // ── SonarQube Quality Gate (blocks pipeline if failed)
    stage('Quality Gate') {
      steps {
        echo '🚦 Waiting for SonarQube Quality Gate result…'
        timeout(time: 5, unit: 'MINUTES') {
          waitForQualityGate abortPipeline: true
        }
      }
      post {
        failure { echo '❌ Quality Gate FAILED — fix code quality issues before proceeding.' }
      }
    }

    // ── Stage 4: Docker Build ─────────────────────────────
    stage('Docker Build') {
      steps {
        echo "🐳 Building Docker image ${IMAGE_NAME}:${IMAGE_TAG}…"
        sh '''
          docker build \
            --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            --build-arg BUILD_NUMBER="${IMAGE_TAG}" \
            -t ${IMAGE_NAME}:${IMAGE_TAG} \
            -t ${IMAGE_NAME}:latest \
            .
          echo "✅ Docker image built: ${IMAGE_NAME}:${IMAGE_TAG}"
          docker images ${IMAGE_NAME}
        '''
      }
      post {
        failure { echo '❌ Docker build failed — check Dockerfile.' }
      }
    }

    // ── Stage 5: Trivy Image Security Scan ───────────────
    stage('Trivy Security Scan') {
      steps {
        echo '🔒 Scanning Docker image with Trivy…'
        sh '''
          # Ensure Trivy is installed
          if ! command -v trivy &> /dev/null; then
            echo "Installing Trivy…"
            curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sh -s -- -b /usr/local/bin
          fi

          # Run scan — output table to console + JSON report
          trivy image \
            --severity ${TRIVY_SEVERITY} \
            --exit-code 1 \
            --no-progress \
            --format table \
            ${IMAGE_NAME}:${IMAGE_TAG} 2>&1 | tee trivy-report.txt

          EXIT_CODE=${PIPESTATUS[0]}

          # Also output JSON for archiving
          trivy image \
            --severity ${TRIVY_SEVERITY} \
            --format json \
            --output trivy-report.json \
            ${IMAGE_NAME}:${IMAGE_TAG} || true

          if [ $EXIT_CODE -ne 0 ]; then
            echo "❌ Trivy found HIGH/CRITICAL vulnerabilities — pipeline aborted."
            exit 1
          fi
          echo "✅ No HIGH/CRITICAL vulnerabilities found."
        '''
      }
      post {
        always {
          // Archive the Trivy reports
          archiveArtifacts artifacts: 'trivy-report.*', allowEmptyArchive: true
        }
        failure { echo '❌ Image contains critical vulnerabilities — deployment blocked.' }
      }
    }

    // ── Stage 6: Deploy ────────────────────────────────────
    stage('Deploy') {
      steps {
        echo '🚀 Deploying container…'
        sh '''
          # Save image tag for potential rollback
          PREV_TAG=$(docker ps --filter name=${APP_NAME} --format "{{.Image}}" 2>/dev/null || echo "none")
          echo "Previous image: ${PREV_TAG}" > .rollback-info

          # Stop and remove existing container gracefully
          if docker ps -q --filter name=${APP_NAME} | grep -q .; then
            echo "Stopping existing container…"
            docker stop ${APP_NAME} || true
            docker rm   ${APP_NAME} || true
          fi

          # Run new container
          docker run -d \
            --name ${APP_NAME} \
            --restart unless-stopped \
            -p ${HOST_PORT}:${CONTAINER_PORT} \
            -v $(pwd)/uploads:/app/uploads \
            --health-cmd "wget -qO- http://localhost:${CONTAINER_PORT}/api/posts || exit 1" \
            --health-interval 30s \
            --health-timeout  5s \
            --health-retries  3 \
            --health-start-period 15s \
            ${IMAGE_NAME}:${IMAGE_TAG}

          echo "✅ Container ${APP_NAME} started with image ${IMAGE_NAME}:${IMAGE_TAG}"
          docker ps --filter name=${APP_NAME}
        '''
      }
      post {
        failure {
          echo '❌ Deploy failed — triggering rollback…'
          sh './devops/scripts/rollback.sh || true'
        }
      }
    }

    // ── Stage 7: Health Check ──────────────────────────────
    stage('Health Check') {
      steps {
        echo '❤️  Running post-deployment health check…'
        sh '''
          chmod +x devops/scripts/health-check.sh
          ./devops/scripts/health-check.sh
        '''
      }
      post {
        failure {
          echo '❌ Health check failed — rolling back…'
          sh './devops/scripts/rollback.sh || true'
        }
      }
    }

  } // end stages

  // ── Post-Pipeline Actions ──────────────────────────────────
  post {
    success {
      echo """
      ╔══════════════════════════════════════╗
      ║  ✅ Pipeline SUCCEEDED               ║
      ║  Build: #${env.BUILD_NUMBER}         ║
      ║  App:   http://localhost:${HOST_PORT} ║
      ╚══════════════════════════════════════╝
      """
    }
    failure {
      echo '❌ Pipeline FAILED — check stage logs above.'
      // In production: add email/Slack notification here
      // emailext to: 'your-team@example.com', subject: "Build #${BUILD_NUMBER} FAILED", body: "Check Jenkins."
    }
    always {
      // Prune dangling Docker images to save disk space
      sh 'docker image prune -f || true'
      cleanWs()
    }
  }

} // end pipeline
