"""
One-time setup for evoiq Extract API on the VPS: check resources, install systemd unit, enable and start.
Run from evoiq repo root: python scripts/setup_extract_api_vps.py

Requires env: EVOIQ_VPS_IP, EVOIQ_SSH_KEY_PATH. Optional: EVOIQ_REMOTE_DIR (default /var/www/invoices), EVOIQ_VPS_USER (default root).
Prerequisite: Create .env on the VPS in EVOIQ_REMOTE_DIR with VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and OPENAI_API_KEY or GOOGLE_API_KEY (see docs/DEPLOYMENT.md).
"""
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
SERVICE_FILE = os.path.join(SCRIPT_DIR, "evoiq-extract.service")
REMOTE_SERVICE_PATH = "/etc/systemd/system/evoiq-extract.service"
REMOTE_DIR = os.environ.get("EVOIQ_REMOTE_DIR", "/var/www/invoices").strip() or "/var/www/invoices"
VPS_IP = os.environ.get("EVOIQ_VPS_IP", "").strip()
VPS_USER = os.environ.get("EVOIQ_VPS_USER", "root").strip() or "root"
KEY_PATH = os.environ.get("EVOIQ_SSH_KEY_PATH", "").strip()


def main():
    if not VPS_IP or not KEY_PATH:
        print("Set EVOIQ_VPS_IP and EVOIQ_SSH_KEY_PATH. See docs/DEPLOYMENT.md.")
        sys.exit(1)
    if not os.path.exists(KEY_PATH):
        print(f"SSH key not found: {KEY_PATH}")
        sys.exit(1)
    if not os.path.exists(SERVICE_FILE):
        print(f"Service file not found: {SERVICE_FILE}")
        sys.exit(1)

    import paramiko
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Connecting to {VPS_IP}...")
    client.connect(VPS_IP, username=VPS_USER, key_filename=KEY_PATH)

    def run(cmd, check=True):
        stdin, stdout, stderr = client.exec_command(cmd)
        exit_status = stdout.channel.recv_exit_status()
        out = stdout.read().decode().strip()
        err = stderr.read().decode().strip()
        if exit_status != 0 and check:
            print(f"  stderr: {err}")
            raise RuntimeError(f"Command failed: {cmd}")
        return out, err

    try:
        print("\n--- Resource check ---")
        run("free -m")
        out, _ = run("free -m")
        print(out)
        out, _ = run("nproc")
        print(f"CPU cores: {out}")
        stdin, stdout, stderr = client.exec_command(f"test -f {REMOTE_DIR}/.env")
        if stdout.channel.recv_exit_status() != 0:
            print(f"  Warning: {REMOTE_DIR}/.env not found. Create it with Supabase and AI keys or the API will not work.")
        else:
            print(f"  Found {REMOTE_DIR}/.env")

        print("\n--- Installing systemd unit ---")
        sftp = client.open_sftp()
        sftp.put(SERVICE_FILE, REMOTE_SERVICE_PATH)
        sftp.close()
        run("systemctl daemon-reload")
        run("systemctl enable evoiq-extract")
        run("systemctl start evoiq-extract")
        run("systemctl status evoiq-extract --no-pager")
        print("\nDone. Run 'python deploy_vps.py --api' to upload api/ and restart the service.")
    finally:
        client.close()


if __name__ == "__main__":
    main()
