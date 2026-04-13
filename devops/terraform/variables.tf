# ============================================================
#  Chronicle CMS — Terraform Variables
# ============================================================

variable "aws_region" {
  description = "AWS region to deploy resources in"
  type        = string
  default     = "us-east-1"
}

variable "app_name" {
  description = "Application name used for resource naming"
  type        = string
  default     = "chronicle-cms"
}

variable "environment" {
  description = "Deployment environment (dev / staging / prod)"
  type        = string
  default     = "prod"
}

variable "instance_type" {
  description = "EC2 instance type"
  type        = string
  default     = "t3.micro"   # Free tier eligible; use t3.small for more headroom
}

variable "public_key_path" {
  description = "Path to your local SSH public key file"
  type        = string
  default     = "~/.ssh/id_rsa.pub"
}

variable "ssh_allowed_cidr" {
  description = "CIDR block allowed to SSH into the instance (restrict to your IP!)"
  type        = string
  default     = "0.0.0.0/0"   # ⚠️ Change to your IP: e.g. "203.0.113.5/32"
}
