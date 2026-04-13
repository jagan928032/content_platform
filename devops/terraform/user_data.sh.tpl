#!/bin/bash
# ============================================================
#  EC2 Bootstrap Script — Chronicle CMS
#  Installs: Docker, Jenkins, Trivy, Node.js
#  Runs on: Amazon Linux 2023 (first boot via user_data)
# ============================================================
set -euo pipefail
exec > /var/log/user-data.log 2>&1

echo "=== Starting Chronicle CMS bootstrap at $(date) ==="

# ── Update system packages ──────────────────────────────────
dnf update -y

# ── Install Docker ──────────────────────────────────────────
dnf install -y docker git wget curl
systemctl enable --now docker
usermod -aG docker ec2-user

# ── Install Docker Compose ──────────────────────────────────
curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64" \
  -o /usr/local/bin/docker-compose
chmod +x /usr/local/bin/docker-compose

# ── Install Node.js 20 ──────────────────────────────────────
curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
dnf install -y nodejs

# ── Install Jenkins ─────────────────────────────────────────
wget -O /etc/yum.repos.d/jenkins.repo \
  https://pkg.jenkins.io/redhat-stable/jenkins.repo
rpm --import https://pkg.jenkins.io/redhat-stable/jenkins.io-2023.key
dnf install -y java-17-amazon-corretto jenkins
usermod -aG docker jenkins
systemctl enable --now jenkins

# ── Install Trivy ───────────────────────────────────────────
cat > /etc/yum.repos.d/trivy.repo << 'EOF'
[trivy]
name=Trivy repository
baseurl=https://aquasecurity.github.io/trivy-repo/rpm/releases/$basearch/
gpgcheck=1
enabled=1
gpgkey=https://aquasecurity.github.io/trivy-repo/rpm/public.gpg
EOF
dnf install -y trivy

# ── Install SonarScanner CLI ────────────────────────────────
SONAR_VERSION="5.0.1.3006"
curl -sL "https://binaries.sonarsource.com/Distribution/sonar-scanner-cli/sonar-scanner-cli-${SONAR_VERSION}-linux.zip" \
  -o /tmp/sonar-scanner.zip
unzip -q /tmp/sonar-scanner.zip -d /opt/
ln -sf /opt/sonar-scanner-${SONAR_VERSION}-linux/bin/sonar-scanner /usr/local/bin/sonar-scanner

# ── Create app directory ─────────────────────────────────────
mkdir -p /opt/${app_name}/uploads
chown -R ec2-user:ec2-user /opt/${app_name}

echo "=== Bootstrap complete at $(date) ==="
echo "Jenkins initial password:"
cat /var/lib/jenkins/secrets/initialAdminPassword || echo "(not yet generated)"
