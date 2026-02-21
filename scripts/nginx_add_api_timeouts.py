#!/usr/bin/env python3
"""Add proxy timeouts to Nginx location /api/. Run on VPS. Set EVOIQ_NGINX_SITE_PATH or pass path as first arg (e.g. /etc/nginx/sites-available/invoices.yourdomain.com)."""
import os
path = os.environ.get("EVOIQ_NGINX_SITE_PATH", "").strip() or (os.argv[1] if len(os.argv) > 1 else "")
if not path:
    print("Set EVOIQ_NGINX_SITE_PATH or pass the Nginx site config path as first argument.")
    exit(1)
with open(path) as f:
    s = f.read()
if 'proxy_read_timeout' in s:
    print('Already has timeouts')
    exit(0)
old = """        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {"""
new = """        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        client_max_body_size 10M;
    }

    location / {"""
if old not in s:
    print('Block not found')
    exit(1)
s = s.replace(old, new)
with open(path, 'w') as f:
    f.write(s)
print('Updated')
