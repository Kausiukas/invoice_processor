"""
Deploy evoiq frontend (and optionally API) to your VPS.

Usage:
  Set EVOIQ_VPS_IP, EVOIQ_SSH_KEY_PATH, EVOIQ_REMOTE_DIR (see docs/DEPLOYMENT.md), then:
  python deploy_vps.py              # build + upload dist only
  python deploy_vps.py --api       # also upload api/ and restart evoiq-extract service

First-time: configure Nginx, SSL, and Extract API service on the server (see docs/DEPLOYMENT.md).
"""
import os
import sys
import subprocess
import paramiko

# --- Configuration (from environment; do not commit real values) ---
VPS_IP = os.environ.get("EVOIQ_VPS_IP", "").strip()
VPS_USER = os.environ.get("EVOIQ_VPS_USER", "root").strip() or "root"
KEY_PATH = os.environ.get("EVOIQ_SSH_KEY_PATH", "").strip()
REMOTE_DIR = os.environ.get("EVOIQ_REMOTE_DIR", "").strip()
REMOTE_API_SERVICE = "evoiq-extract"  # systemd service name (or PM2 app name for restart)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
LOCAL_DIST_DIR = os.path.join(SCRIPT_DIR, "dist")
LOCAL_API_DIR = os.path.join(SCRIPT_DIR, "api")
LOCAL_PACKAGE_JSON = os.path.join(SCRIPT_DIR, "package.json")


def run_command(client, command, check_error=True):
    print(f"Running: {command}")
    stdin, stdout, stderr = client.exec_command(command)
    exit_status = stdout.channel.recv_exit_status()
    out_str = stdout.read().decode().strip()
    err_str = stderr.read().decode().strip()
    if exit_status == 0:
        return True, out_str
    if check_error:
        print(f"Error: {err_str}")
    return False, err_str


def create_ssh_client():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"Connecting to {VPS_IP}...")
    client.connect(VPS_IP, username=VPS_USER, key_filename=KEY_PATH)
    print("Connected.")
    return client


def build_frontend():
    print("--- Building frontend ---")
    r = subprocess.run("npm run build", cwd=SCRIPT_DIR, shell=True)
    if r.returncode != 0:
        print("Build failed. Run 'npm run build' in the evoiq repo and fix errors.")
        sys.exit(1)
    if not os.path.isdir(LOCAL_DIST_DIR):
        print("Build did not produce dist/. Aborting.")
        sys.exit(1)
    print("Build OK.")


def deploy_frontend(client, sftp):
    print("--- Deploying frontend ---")
    run_command(client, f"mkdir -p {REMOTE_DIR}")
    for root, dirs, files in os.walk(LOCAL_DIST_DIR):
        for file in files:
            local_path = os.path.join(root, file)
            rel_path = os.path.relpath(local_path, LOCAL_DIST_DIR)
            remote_file_path = f"{REMOTE_DIR}/{rel_path}".replace("\\", "/")
            remote_dir = os.path.dirname(remote_file_path)
            try:
                sftp.stat(remote_dir)
            except OSError:
                run_command(client, f"mkdir -p {remote_dir}")
            sftp.put(local_path, remote_file_path)
    print("Frontend uploaded.")


def deploy_api(client, sftp):
    print("--- Deploying API ---")
    run_command(client, f"mkdir -p {REMOTE_DIR}")
    # Upload package.json (for npm install)
    if os.path.isfile(LOCAL_PACKAGE_JSON):
        sftp.put(LOCAL_PACKAGE_JSON, f"{REMOTE_DIR}/package.json")
    # Upload api/
    for root, dirs, files in os.walk(LOCAL_API_DIR):
        for file in files:
            local_path = os.path.join(root, file)
            rel_path = os.path.relpath(local_path, SCRIPT_DIR)
            remote_file_path = f"{REMOTE_DIR}/{rel_path}".replace("\\", "/")
            remote_dir = os.path.dirname(remote_file_path)
            try:
                sftp.stat(remote_dir)
            except OSError:
                run_command(client, f"mkdir -p {remote_dir}")
            sftp.put(local_path, remote_file_path)
    print("API files uploaded.")
    # npm install and restart (systemd)
    run_command(client, f"cd {REMOTE_DIR} && npm install --production 2>/dev/null || npm install", check_error=False)
    success, _ = run_command(client, f"systemctl restart {REMOTE_API_SERVICE}", check_error=False)
    if success:
        print(f"Service {REMOTE_API_SERVICE} restarted.")
    else:
        print(f"Could not restart {REMOTE_API_SERVICE}. Restart manually: systemctl restart {REMOTE_API_SERVICE}")


def main():
    if not VPS_IP or not KEY_PATH or not REMOTE_DIR:
        print("Missing required environment variables. Set EVOIQ_VPS_IP, EVOIQ_SSH_KEY_PATH, and EVOIQ_REMOTE_DIR.")
        print("See docs/DEPLOYMENT.md for deployment setup.")
        sys.exit(1)
    deploy_api_flag = "--api" in sys.argv
    build_frontend()
    if not os.path.exists(KEY_PATH):
        print(f"SSH key not found: {KEY_PATH}. Upload dist/ manually to {REMOTE_DIR}.")
        sys.exit(1)
    client = create_ssh_client()
    sftp = client.open_sftp()
    try:
        deploy_frontend(client, sftp)
        if deploy_api_flag:
            deploy_api(client, sftp)
    finally:
        sftp.close()
        client.close()
    print("Done.")


if __name__ == "__main__":
    main()
