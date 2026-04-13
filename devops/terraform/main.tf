# ============================================================
#  Chronicle CMS — Terraform Infrastructure (AWS)
#  Provisions: EC2 instance + Security Group + Key Pair
# ============================================================

terraform {
  required_version = ">= 1.3.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Optional: Store state remotely in S3 (uncomment for team use)
  # backend "s3" {
  #   bucket = "your-terraform-state-bucket"
  #   key    = "chronicle/terraform.tfstate"
  #   region = "us-east-1"
  # }
}

# ── AWS Provider ────────────────────────────────────────────
provider "aws" {
  region = var.aws_region
}

# ── Data: Latest Amazon Linux 2023 AMI ─────────────────────
data "aws_ami" "amazon_linux" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# ── Security Group ──────────────────────────────────────────
resource "aws_security_group" "chronicle_sg" {
  name        = "${var.app_name}-sg"
  description = "Security group for Chronicle CMS"

  tags = {
    Name    = "${var.app_name}-sg"
    Project = var.app_name
    Env     = var.environment
  }

  # SSH access
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_allowed_cidr]
  }

  # HTTP access
  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # App port (Node.js / Docker)
  ingress {
    description = "App Port"
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Jenkins (optional — restrict to your IP in production)
  ingress {
    description = "Jenkins"
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # All outbound traffic allowed
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ── Key Pair (uses your local public key) ───────────────────
resource "aws_key_pair" "chronicle_key" {
  key_name   = "${var.app_name}-key"
  public_key = file(var.public_key_path)

  tags = {
    Name    = "${var.app_name}-key"
    Project = var.app_name
  }
}

# ── EC2 Instance ─────────────────────────────────────────────
resource "aws_instance" "chronicle_server" {
  ami                    = data.aws_ami.amazon_linux.id
  instance_type          = var.instance_type
  key_name               = aws_key_pair.chronicle_key.key_name
  vpc_security_group_ids = [aws_security_group.chronicle_sg.id]

  # Root volume — enough for Docker + images
  root_block_device {
    volume_size           = 20
    volume_type           = "gp3"
    delete_on_termination = true
    encrypted             = true

    tags = {
      Name = "${var.app_name}-root-volume"
    }
  }

  # User data — bootstrap script run on first boot
  user_data = base64encode(templatefile("${path.module}/user_data.sh.tpl", {
    app_name = var.app_name
  }))

  tags = {
    Name    = var.app_name
    Project = var.app_name
    Env     = var.environment
  }
}

# ── Elastic IP (optional but recommended for stable DNS) ────
resource "aws_eip" "chronicle_eip" {
  instance = aws_instance.chronicle_server.id
  domain   = "vpc"

  tags = {
    Name    = "${var.app_name}-eip"
    Project = var.app_name
  }
}
