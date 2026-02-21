# n8n automation

Import the **evoiq Export to Google Drive** workflow into your n8n server to store invoice exports in user-specific Google Drive folders and list them via webhook.

After importing the workflow, open it in your n8n UI (e.g. **Workflows** → select **evoiq Drive Export** or **evoiq Export to Google Drive**). **Activate the workflow** (toggle in the editor) so the webhooks are registered; it is created inactive.

## Webhook URLs

| Action | Method | URL |
|--------|--------|-----|
| Create (upload export to Drive) | POST | `https://your-n8n-host/webhook/evoiq-export` |
| Read (list user’s exports) | GET | `https://your-n8n-host/webhook/evoiq-export-list?userEmail=...` |

## Import (manual)

Use **`evoiq-export-to-drive-import.json`** for a clean manual import in n8n:

1. In n8n: **Workflows** → **Add workflow** → **Import from File** (or menu **⋮** → **Import from File**).
2. Select `evoiq-export-to-drive-import.json`.
3. In **Drive Create User Folder**, set **Parent folder** to your evoiq app folder (replace `YOUR_APP_FOLDER_ID` or pick the folder in the dropdown).
4. In **Drive Search User Folder** and **Drive List Files in Folder**, set the same parent folder if the node asks for it.
5. Assign **Google Drive** and **Gmail** credentials to the nodes that ask for them.
6. **Save** and **Activate** the workflow.

Webhooks will be: `POST /webhook/evoiq-export` and `GET /webhook/evoiq-export-list`.

## Workflow: `evoiq-export-to-drive.json`

- **Create (write):** `POST /webhook/evoiq-export` — receives export payload, creates a per-user folder in Google Drive (if needed), downloads the Excel from the signed URL, and uploads it to that folder.
- **Read:** `GET /webhook/evoiq-export-list?userEmail=...` — returns the list of files in that user’s folder (name, id, webViewLink, createdTime, size).

### Webhook payload (POST)

Send JSON in the request body:

```json
{
  "userId": "uuid",
  "userEmail": "user@example.com",
  "invoiceId": "uuid",
  "invoiceNumber": "INV-001",
  "vendorName": "Acme Ltd",
  "totalAmount": 1234.56,
  "currency": "EUR",
  "exportFileUrl": "https://...signed-url-to-excel...",
  "fileName": "invoice_INV-001_1234567890.xlsx"
}
```

- **exportFileUrl**: Short-lived signed URL (e.g. from Supabase Storage) so n8n can download the file.
- **userEmail** (or **userId**) is used to derive the Drive subfolder name (e.g. `user-example-com`), so each user has their own folder.

### Read (GET)

- **URL:** `GET /webhook/evoiq-export-list?userEmail=user@example.com` (or `userId=...`).
- **Response:** JSON array of files in that user’s folder (id, name, webViewLink, createdTime, size).

### Notification

After uploading the file to Google Drive, the workflow sends an **HTML email** to the user (to the address in the payload) with: a formatted invoice summary (vendor, invoice number, total amount, currency), a link to the file in Google Drive, a timestamp, and the **Excel file attached**. To ensure subject and body are evaluated correctly (no literal `{{ ... }}` in the email), a **Build Email** Code node builds the subject and HTML body from **Process Body** and **Drive Upload File** data; **Send Email to User** then uses `$json.subject` and `$json.bodyHtml`. A **Merge for Email** node combines the Drive upload output with the downloaded Excel binary so the Gmail node can attach the file (binary property `data`). The **Send Email to User** node uses Gmail (OAuth2); add Gmail credentials in n8n and assign them to this node (see Setup).

### Error handling

The workflow uses **Respond to Webhook** nodes so the webhook always receives a response. On success it returns HTTP 200 with `{"success":true}`; on failure (download, Drive, or email error) it returns HTTP 500 with `{"success":false,"message":"Export delivery failed"}` instead of failing silently. Critical nodes have **Continue On Fail** enabled and their error output connected to the error response.

## Setup

1. **Import the workflow** in n8n: Import from File → choose `evoiq-export-to-drive.json`.

2. **Create a Google Drive folder** for the app (e.g. “evoiq-invoices”). In Google Drive, open the folder and copy the **Folder ID** from the URL:
   `https://drive.google.com/drive/folders/FOLDER_ID`.

3. **Add Google Drive credentials** in n8n (Credentials → Add → Google Drive OAuth2 or Service Account). Assign this credential to all Google Drive nodes in the workflow.

4. **Add Gmail credentials** (for the notification email): Credentials → Add → Gmail OAuth2. Assign this credential to the **Send Email to User** node. Replace `YOUR_GMAIL_CREDENTIAL_ID` in the JSON if you use the exported workflow.

5. **Set the app folder ID** in the workflow:
   - Replace `YOUR_APP_FOLDER_ID` in the **Drive Create User Folder** node (parent folder for per-user subfolders).
   - Replace `YOUR_APP_FOLDER_ID` in the **Drive Search User Folder** node (same parent folder for the Read path).
   - If the workflow uses placeholder credential IDs, open each Drive node and select your Google Drive credential.

6. **Activate the workflow** so production webhooks are registered.

**If you see “Referenced node doesn't exist” / “Process Body1”:**  
The **Download Excel from URL** and **Drive Upload File** nodes must reference the Code node by its exact name **Process Body**. In each of those nodes, open the field that uses an expression (URL, File name) and ensure it says `$('Process Body')`, not `$('Process Body1')`. Rename the Code node to **Process Body** if n8n gave it a different name.

## Troubleshooting

### "The provided authorization grant... or refresh token is invalid, expired, revoked"

The **Google Drive OAuth2** credential is no longer valid (expired refresh token, re-authorized elsewhere, or redirect URI changed). In n8n: **Credentials** → open **Google Drive account** → **Reconnect** / **Re-authorize**, sign in with Google again, then run the workflow. All Drive nodes use the same credential, so reconnecting once fixes both export and list.

### "Referenced node doesn't exist" / "Process Body1"

The **Download Excel from URL** and **Drive Upload File** nodes must reference the Code node by its exact name **Process Body**. In each of those nodes, open the field that uses an expression (URL, File name) and ensure it says `$('Process Body')`, not `$('Process Body1')`. Rename the Code node to **Process Body** if n8n gave it a different name.

### POST webhook returns 500 / "Could not find property option"

If `POST /webhook/evoiq-export` returns HTTP 500 with `{"code":0,"message":"Could not find property option"}` and no new execution appears in n8n:

1. **Check node configuration in the n8n UI** (open your evoiq Export to Google Drive workflow):
   - **Drive Upload File**: Resource must be **File**, Operation must be **Upload**. If either is missing or wrong, the node can fail with this error.
   - **Send Email to User**: Resource must be **Message**, Operation must be **Send**.
   - **Webhook POST Export**: Set **On Error** to **Continue (Regular Output)** so the webhook always responds even when a later node fails (otherwise the caller may see 500 with no execution recorded).

2. **Confirm executions** in n8n: **Executions** → filter by this workflow. Successful runs show as “Success”; failed runs show which node failed. 3. **Test the webhook** after fixing (replace `your-n8n-host` with your n8n base URL):  
   `curl -X POST "https://your-n8n-host/webhook/evoiq-export" -H "Content-Type: application/json" -d "{\"userEmail\":\"test@example.com\",\"exportFileUrl\":\"https://example.com/file.xlsx\",\"fileName\":\"test.xlsx\"}"`  
   You should get either `{"success":true}` (200) or `{"success":false,"message":"Export delivery failed"}` (500), and a new execution should appear in the list.

## Test workflow via API key and webhook

You can verify your n8n connection and trigger the evoiq workflow from the command line:

1. In n8n: **Settings > n8n API > Create an API key**. Copy the key.
2. In `.env` add:
   ```
   N8N_BASE_URL=https://your-n8n-host
   N8N_API_KEY=your-api-key
   N8N_WEBHOOK_PATH=evoiq-export
   ```
3. Run: `npm run n8n:test`

The script (1) checks that the API key works (GET /api/v1/workflows), then (2) if `N8N_WEBHOOK_PATH` is set, POSTs a test payload to `{baseUrl}/webhook/evoiq-export`. The n8n public API does not expose a “run workflow” endpoint; workflows are triggered by their webhook URL. Note: the API is not available on the free trial; you need an upgraded plan for the connection check.

**Test payload uses a placeholder URL** (`https://example.com/placeholder.xlsx`), so the workflow run may fail at the “Download Excel from URL” node with a 404. That is expected. When the app sends a real export, it will use a Supabase signed URL and the workflow will complete (create folder → download file → upload to Drive).

## App base URL and proxy

- The evoiq app (when run with Vite) proxies `/n8n-api` to your n8n server (see `vite.config.js`).
- So from the app, call the webhook at **`/n8n-api/webhook/evoiq-export`** (POST) or **`/n8n-api/webhook/evoiq-export-list`** (GET). In production, use your n8n base URL plus the same paths (e.g. `https://your-n8n-host/webhook/evoiq-export`).
- Optional env: set `VITE_N8N_WEBHOOK_URL` to the full POST webhook URL if the app should send exports to n8n after "Confirm & Download Excel", e.g. `https://your-n8n-host/webhook/evoiq-export`.

## Version control

To change the workflow, edit in n8n and re-export the JSON into this folder so the repo stays in sync.
