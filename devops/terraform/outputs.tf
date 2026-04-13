# ============================================================
#  Chronicle CMS — Terraform Outputs
# ============================================================

output "instance_id" {
  description = "EC2 Instance ID"
  value       = aws_instance.chronicle_server.id
}

output "public_ip" {
  description = "Elastic (stable) public IP address"
  value       = aws_eip.chronicle_eip.public_ip
}

output "instance_public_dns" {
  description = "EC2 Public DNS"
  value       = aws_instance.chronicle_server.public_dns
}

output "app_url" {
  description = "Application URL"
  value       = "http://${aws_eip.chronicle_eip.public_ip}:3000"
}

output "ssh_command" {
  description = "SSH command to connect to the instance"
  value       = "ssh -i ~/.ssh/id_rsa ec2-user@${aws_eip.chronicle_eip.public_ip}"
}
