# Deploy evoiq to your VPS

This guide covers deploying the evoiq app (frontend + Extract API) to your domain on a VPS.

## Deployment target

| Item   | Value |
|--------|--------|
| Domain | **invoices.yourdomain.com** (or your chosen domain) |
| VPS    | Set `EVOIQ_VPS_IP` (e.g. your server IP) |
| SSH    | User `root` (or set `EVOIQ_VPS_USER`), key path: set `EVOIQ_SSH_KEY_PATH` (e.g. `path/to/your/private_key`) |
| App dir | Set `EVOIQ_REMOTE_DIR` (e.g. `/var/www/invoices`) |

**Architecture:** Nginx serves the static frontend from the app directory and proxies `https://your-domain/api/` to the Extract API on `http://127.0.0.1:3001`.

## Pre-deploy checklist

1. **DNS** — Create an A (or CNAME) record for your domain pointing to your VPS IP (`EVOIQ_VPS_IP`). Wait for propagation before running Certbot.
2. **Build env** — For production build, set in evoiq `.env`:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (required)
   - `VITE_API_URL` can be omitted (frontend uses relative `/api` when served from same origin)
   - Optional: `VITE_N8N_WEBHOOK_URL` (e.g. `https://your-n8n-host/webhook/evoiq-export-list`)
3. **Server .env for Extract API** — On the VPS, create a `.env` (e.g. in `/var/www/invoices` or `/opt/evoiq`) with:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (or `SUPABASE_URL`, `SUPABASE_ANON_KEY`; the API reads both)
   - One of: `OPENAI_API_KEY` or `GOOGLE_API_KEY` / `GEMINI_API_KEY`
   - Optional: `PORT=3001`

### Supabase Auth (URL configuration)

For email confirmation and sign-in redirects to work correctly:

- In **Supabase Dashboard** → **Authentication** → **URL Configuration**:
  - Set **Site URL** to your production app (e.g. `https://invoices.yourdomain.com`)
  - Add **Redirect URLs**: `https://invoices.yourdomain.com/**`, `http://localhost:5173/**` (add others if you use different dev origins)

The app sends `emailRedirectTo: window.location.origin` on sign-up, so the confirmation link in the email will point to the same origin the user registered from (production or dev). Ensure **Confirm email** is enabled under **Authentication** → **Providers** → **Email** so users must confirm before signing in.

## Server setup steps

### 1. Create app directory

```bash
# Use your SSH key path (EVOIQ_SSH_KEY_PATH) and VPS IP (EVOIQ_VPS_IP)
ssh -i "$EVOIQ_SSH_KEY_PATH" root@$EVOIQ_VPS_IP
mkdir -p $EVOIQ_REMOTE_DIR
```

Frontend `dist` will go here. The Extract API can run from the same directory (with `api/` and its deps) or from a separate path (e.g. `/opt/evoiq-api`).

### 2. Nginx configuration

Add a new server block for your domain. Create the file `/etc/nginx/sites-available/invoices.yourdomain.com` (replace with your domain) with the content below, then enable and reload.

**Nginx config template (replace `invoices.yourdomain.com` with your domain):**

```nginx
# HTTP — redirect to HTTPS (or use for Certbot challenge before SSL)
server {
    listen 80;
    server_name invoices.yourdomain.com;
    return 301 https://$host$request_uri;
}

# HTTPS
server {
    listen 443 ssl;
    server_name invoices.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/invoices.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/invoices.yourdomain.com/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    root /var/www/invoices;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:3001/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        client_max_body_size 10M;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Commands on the VPS (after creating the file; replace DOMAIN with your domain):

```bash
ln -sf /etc/nginx/sites-available/invoices.yourdomain.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

If SSL certs do not exist yet, use a temporary HTTP-only server block for Certbot (see SSL step), then add the HTTPS block and cert paths above.

### 3. SSL (Certbot)

After DNS for your domain points to the VPS:

```bash
certbot certonly --nginx -d invoices.yourdomain.com --agree-tos --email your-email@example.com
```

Certbot will place certificates under `/etc/letsencrypt/live/invoices.yourdomain.com/`. Ensure the Nginx HTTPS server block uses `fullchain.pem` and `privkey.pem` as in the template. If you use `include /etc/letsencrypt/options-ssl-nginx.conf;`, ensure that file exists (created by Certbot).

### 4. Extract API (Node.js)

- Copy the evoiq repo (or at least `api/`, root `package.json`, and root `.env`) to the server, e.g. `/var/www/invoices` (so you have `api/extract.js` and `package.json` at repo root).
- On the server:
  ```bash
  cd /var/www/invoices
  npm install
  ```
- Run the API with a process manager.

**Option A — systemd**

One-time setup from your machine (recommended): create `/var/www/invoices/.env` on the VPS first (Supabase URL/anon key, and `OPENAI_API_KEY` or `GOOGLE_API_KEY`), then run `python scripts/setup_extract_api_vps.py`. This checks VPS resources, uploads the unit from `scripts/evoiq-extract.service`, and runs daemon-reload, enable, and start for `evoiq-extract`.

Or create `/etc/systemd/system/evoiq-extract.service` manually:

```ini
[Unit]
Description=Evoiq Extract API
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/var/www/invoices
ExecStart=/usr/bin/node api/extract.js
Restart=on-failure
Environment=NODE_ENV=production
MemoryMax=300M

[Install]
WantedBy=multi-user.target
```

Then:

```bash
systemctl daemon-reload
systemctl enable evoiq-extract
systemctl start evoiq-extract
systemctl status evoiq-extract
```

If you don’t use `EnvironmentFile`, `.env` must be in `WorkingDirectory` (extract.js reads it from the project root). The optional `MemoryMax=300M` limits RAM on a shared VPS; omit it if you have plenty of free memory.

**Option B — PM2**

```bash
cd /var/www/invoices
pm2 start api/extract.js --name evoiq-extract
pm2 save
pm2 startup
```

Ensure the app listens on `0.0.0.0:3001` or `127.0.0.1:3001`; Nginx proxies from localhost.

### 5. Deploy frontend

- Locally, in the evoiq repo:
  ```bash
  npm run build
  ```
- Upload the contents of `dist/` to `/var/www/invoices` on the VPS (e.g. rsync, SFTP, or the deploy script in this repo).

Example with rsync (set EVOIQ_VPS_IP and EVOIQ_REMOTE_DIR, use your SSH key path):

```bash
rsync -avz --delete dist/ root@$EVOIQ_VPS_IP:$EVOIQ_REMOTE_DIR/
```

Or use the optional **deploy script** (see README and `deploy_vps.py`): set `EVOIQ_VPS_IP`, `EVOIQ_SSH_KEY_PATH`, `EVOIQ_REMOTE_DIR`, then run it to build and upload.

## Optional: deploy script

The repo includes [deploy_vps.py](../deploy_vps.py) that:

- Runs `npm run build` locally, then uploads the contents of `dist/` to the VPS (directory from `EVOIQ_REMOTE_DIR`).
- With `--api`: also uploads `api/` and `package.json`, runs `npm install` on the server, and restarts the `evoiq-extract` systemd service.

Set environment variables before running: `EVOIQ_VPS_IP`, `EVOIQ_SSH_KEY_PATH`, `EVOIQ_REMOTE_DIR` (optional: `EVOIQ_VPS_USER`, default `root`). Usage: `python deploy_vps.py` or `python deploy_vps.py --api`. The script does not configure Nginx or Certbot; use the steps above for first-time setup.

## Verification

After deploying the Extract API, check (replace with your domain):

```bash
curl -s https://invoices.yourdomain.com/api/health
```

Expected: `{"ok":true}`. If you get **502 Bad Gateway**, the backend is not responding: ensure `.env` exists in the app directory on the VPS (Supabase URL/anon key and `OPENAI_API_KEY` or `GOOGLE_API_KEY`), then run `systemctl restart evoiq-extract` and check `systemctl status evoiq-extract`.

## Summary

| Step              | Action |
|-------------------|--------|
| DNS               | A/CNAME for your domain → your VPS IP (`EVOIQ_VPS_IP`) |
| App directory     | `mkdir -p $EVOIQ_REMOTE_DIR` (e.g. `/var/www/invoices`) |
| Nginx             | New site for your domain, root = app dir, proxy `/api/` → 3001 |
| SSL               | `certbot certonly --nginx -d your-domain --email your-email@example.com` |
| Extract API       | Copy app, `npm install`, run via systemd or PM2 on port 3001 |
| Frontend          | `npm run build` locally, upload `dist/` to app dir on VPS |
