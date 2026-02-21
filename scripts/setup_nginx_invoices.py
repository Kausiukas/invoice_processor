"""
One-time Nginx + SSL setup for your domain on the VPS.
Run from evoiq repo root: python scripts/setup_nginx_invoices.py

Requires env: EVOIQ_VPS_IP, EVOIQ_SSH_KEY_PATH, EVOIQ_DOMAIN (e.g. invoices.yourdomain.com).
Optional: EVOIQ_VPS_USER (default root), EVOIQ_CERTBOT_EMAIL (for Certbot --email).
"""
import os
import sys

# Add parent so we can reuse deploy config if needed
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
sys.path.insert(0, REPO_ROOT)

import paramiko

VPS_IP = os.environ.get("EVOIQ_VPS_IP", "").strip()
VPS_USER = os.environ.get("EVOIQ_VPS_USER", "root").strip() or "root"
KEY_PATH = os.environ.get("EVOIQ_SSH_KEY_PATH", "").strip()
DOMAIN = os.environ.get("EVOIQ_DOMAIN", "").strip()
CERTBOT_EMAIL = os.environ.get("EVOIQ_CERTBOT_EMAIL", "your-email@example.com").strip() or "your-email@example.com"
REMOTE_DIR = os.environ.get("EVOIQ_REMOTE_DIR", "/var/www/invoices").strip() or "/var/www/invoices"
SITES_AVAILABLE = f"/etc/nginx/sites-available/{DOMAIN}" if DOMAIN else ""

# HTTP-only first (for Certbot challenge)
NGINX_HTTP_ONLY = f"""server {{
    listen 80;
    server_name {DOMAIN};
    root {REMOTE_DIR};
    index index.html;

    location /api/ {{
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}

    location / {{
        try_files $uri $uri/ /index.html;
    }}
}}
"""

# Full config with HTTPS (use after cert exists)
NGINX_FULL = f"""# HTTP -> HTTPS
server {{
    listen 80;
    server_name {DOMAIN};
    return 301 https://$host$request_uri;
}}

server {{
    listen 443 ssl;
    server_name {DOMAIN};

    ssl_certificate /etc/letsencrypt/live/{DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/{DOMAIN}/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    root {REMOTE_DIR};
    index index.html;

    location /api/ {{
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}

    location / {{
        try_files $uri $uri/ /index.html;
    }}
}}
"""


def run(client, cmd, check=True):
    print(f"  $ {cmd}")
    stdin, stdout, stderr = client.exec_command(cmd)
    exit_status = stdout.channel.recv_exit_status()
    out = stdout.read().decode().strip()
    err = stderr.read().decode().strip()
    if exit_status != 0 and check:
        print(f"  stderr: {err}")
        raise RuntimeError(f"Command failed: {cmd}")
    return out, err


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--skip-certbot":
        skip_certbot = True
    else:
        skip_certbot = False

    if not VPS_IP or not KEY_PATH or not DOMAIN:
        print("Set EVOIQ_VPS_IP, EVOIQ_SSH_KEY_PATH, and EVOIQ_DOMAIN. See docs/DEPLOYMENT.md.")
        sys.exit(1)
    if not os.path.exists(KEY_PATH):
        print(f"SSH key not found: {KEY_PATH}")
        sys.exit(1)

    print("Connecting to VPS...")
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(VPS_IP, username=VPS_USER, key_filename=KEY_PATH)

    try:
        sftp = client.open_sftp()

        # 1. Write HTTP-only config
        print("\n1. Writing Nginx config (HTTP only for Certbot)...")
        with sftp.file(SITES_AVAILABLE, "w") as f:
            f.write(NGINX_HTTP_ONLY)
        sftp.close()

        # 2. Enable site and reload
        print("2. Enabling site and reloading Nginx...")
        run(client, f"ln -sf {SITES_AVAILABLE} /etc/nginx/sites-enabled/")
        run(client, "nginx -t")
        run(client, "systemctl reload nginx")
        print("   Nginx reloaded.")

        # 3. Certbot (unless --skip-certbot)
        if not skip_certbot:
            print("3. Running Certbot for SSL...")
            run(
                client,
                f"certbot certonly --nginx -d {DOMAIN} --non-interactive --agree-tos --email {CERTBOT_EMAIL}",
                check=False,
            )
            # Check if cert was created
            run(client, f"test -f /etc/letsencrypt/live/{DOMAIN}/fullchain.pem")

            # 4. Write full HTTPS config
            print("4. Writing full Nginx config (HTTPS)...")
            sftp = client.open_sftp()
            with sftp.file(SITES_AVAILABLE, "w") as f:
                f.write(NGINX_FULL)
            sftp.close()

            run(client, "nginx -t")
            run(client, "systemctl reload nginx")
            print("   Nginx with SSL reloaded.")
        else:
            print("3. Skipping Certbot (--skip-certbot). Run certbot manually, then run this script again without --skip-certbot to write HTTPS config.")

        print(f"\nDone. https://{DOMAIN} should be live.")
    finally:
        client.close()


if __name__ == "__main__":
    main()
