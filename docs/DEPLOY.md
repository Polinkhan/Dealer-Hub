# Deploying to a VPS with GitHub Actions and pm2

Every push to `main` runs the checks on GitHub, then deploys to the VPS. The
app runs as one more pm2 process next to your other apps, behind nginx with
HTTPS.

```
push to main
  └─ GitHub (ubuntu-22.04):
       pnpm install → lint → typecheck → test → build
       → package a ready-to-run release (~20 MB compressed)
       → stream it over SSH into releases/<id>
  └─ VPS (scripts/deploy.sh), no install and no build:
       check the Node version → back up the database → apply migrations
       → point `current` at the new release → pm2 reload → health check
       (if the new release does not answer, it switches back to the old one)
```

Everything heavy happens on GitHub, so a **1 GB VPS is enough**. The app
itself uses about 200 MB of RAM. The release is Next.js's standalone server,
with only the packages it actually uses.

One rule follows from building elsewhere. The SQLite driver
(`better-sqlite3`) is compiled code, and it only loads under the **same Node
major version** it was built with. GitHub builds with Node 24 unless you say
otherwise (step 5). The deploy script refuses a release built for a
different version, so a mismatch never takes the site down.

Files involved: [.github/workflows/deploy.yml](../.github/workflows/deploy.yml),
[scripts/package-release.sh](../scripts/package-release.sh) (on GitHub),
[scripts/deploy.sh](../scripts/deploy.sh),
[scripts/migrate.mjs](../scripts/migrate.mjs) and
[scripts/backup-db.sh](../scripts/backup-db.sh) (on the VPS), and
[ecosystem.config.cjs](../ecosystem.config.cjs) (pm2).

## Folder layout on the server

```
/home/ubuntu/apps/dealer-hub/
  releases/20261115094648-a1b2c3d/   one folder per deploy (the newest 5 are kept)
  current -> releases/…              the live release; pm2 runs from here
  shared/
    .env                             secrets (linked into every release)
    deploy.env                       pm2 name, port, Node version
    data/prod.db                     THE DATABASE: all business data
    storage/                         uploaded logo
    backups/                         database snapshots (one before every deploy)
```

Nothing in `shared/` is touched by a deploy. Everything in `releases/` can be
thrown away.

---

## One-time setup

The commands below are filled in for the current server,
`vm1.polinkhan.com`. That is Ubuntu 22.04 on x86_64, with user `ubuntu`,
Node 24 from nvm, pm2 with `pm2-ubuntu.service`, and nginx behind Cloudflare.
Run every server step as **`ubuntu`**, the user that already runs the other
pm2 apps. GitHub logs in as this user too, so the app joins the same pm2
list and starts on reboot with the others.

**Already done on `vm1` (15 Nov 2026):**
- step 2 (folders);
- step 3 (`shared/.env` with its own secret, and `deploy.env` on port 3010);
- step 4 (the key `~/.ssh/dealer-hub-deploy` is in `authorized_keys`,
  limited with `restrict`);
- the nginx site in step 6, using a temporary self-signed certificate.

Still to do: step 5 (GitHub secrets), the Cloudflare parts of step 6, and
step 7.

### 1. Check the server toolchain

Already true on `vm1.polinkhan.com`, where nvm's default is Node 24.13 and
there is 2 GB of swap. Recheck if the server changes:

```bash
node -v    # note the major version: 22 or 24 (22 must be 22.12 or newer)
pm2 -v
free -h    # about 250 MB should be free for this app
```

Nothing else is needed: no pnpm, no compiler, no git. Choose one of these
for Node:

- **The server runs Node 24:** nothing to do. GitHub builds with 24 by
  default.
- **The server runs Node 22.12 or newer, and you want to keep it:** set the
  GitHub variable `NODE_VERSION` to `22` (step 5).
- **The server runs something older, or your other apps need an old
  version:** install Node 24 next to it with nvm (`nvm install 24`), and set
  `NODE_VERSION=24` in `deploy.env` (step 3). The deploy script switches to
  it, and pm2 runs only this app with it. Your other apps keep their own
  version.

With 1 GB shared by several apps, swap is a needed safety net against the
out-of-memory killer. `vm1` already has a 2 GB `/swapfile`. On a new server:

```bash
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 2. Create the app folder

Next to the other apps in `~/apps`. It belongs to `ubuntu`, so no sudo is
needed:

```bash
mkdir -p /home/ubuntu/apps/dealer-hub/{releases,shared/data,shared/storage,shared/backups}
```

### 3. Write the two settings files

Create `/home/ubuntu/apps/dealer-hub/shared/.env`:

```bash
cat > /home/ubuntu/apps/dealer-hub/shared/.env <<EOF
DATABASE_URL="file:/home/ubuntu/apps/dealer-hub/shared/data/prod.db"
SESSION_SECRET="$(openssl rand -base64 32)"
STORAGE_DIR="/home/ubuntu/apps/dealer-hub/shared/storage"
EOF
chmod 600 /home/ubuntu/apps/dealer-hub/shared/.env
```

- Both paths must be absolute.
- `SESSION_SECRET` signs the login cookies. If you change it, everyone is
  logged out, but no data is lost.

Create `/home/ubuntu/apps/dealer-hub/shared/deploy.env`:

```bash
cat > /home/ubuntu/apps/dealer-hub/shared/deploy.env <<'EOF'
APP_NAME=dealer-hub   # name in `pm2 list`
PORT=3010             # local port; nginx forwards to it
KEEP_RELEASES=5       # old releases kept for rollback (~70 MB each)
KEEP_BACKUPS=30       # database snapshots kept in shared/backups
# NODE_VERSION=24     # only with nvm: which Node runs this app (see step 1)
EOF
```

Pick a port none of your apps use. `ss -ltn | grep ':3010 '` must print
nothing. On `vm1`, ports 3000, 4000, 5000, 5050, 6000, 8080, 8081 and 9090
are taken, and 3010 is free. The app listens on 127.0.0.1 only, so it is reachable just through
nginx.

### 4. Give GitHub an SSH key

On **your own computer**, create a key only for deploys:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/dealer-hub-deploy -N "" -C "github-actions-deploy"
ssh-copy-id -i ~/.ssh/dealer-hub-deploy.pub ubuntu@vm1.polinkhan.com
ssh -i ~/.ssh/dealer-hub-deploy ubuntu@vm1.polinkhan.com 'node -v && pm2 -v'
```

The last command must print both versions. If it says `node: command not
found` but works in a normal login, Node comes from nvm. That is fine: the
deploy script loads nvm by itself.

Record the server's host key, so GitHub can be sure it is talking to your
VPS:

```bash
ssh-keyscan -p 22 vm1.polinkhan.com > dealer-hub-known-hosts.txt
ssh-keygen -lf dealer-hub-known-hosts.txt    # compare with the server's own key:
ssh ubuntu@vm1.polinkhan.com 'for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf "$f"; done'
```

The fingerprints must match.

### 5. Add the secrets to GitHub

Repository → **Settings → Environments → New environment** → name it
`production`. Add these **environment secrets**:

| Secret            | Value                                                      |
| ----------------- | ---------------------------------------------------------- |
| `SSH_HOST`        | `vm1.polinkhan.com` (DNS only, not proxied by Cloudflare, so SSH reaches the server) |
| `SSH_USER`        | `ubuntu`                                                   |
| `SSH_PORT`        | only if SSH is not on port 22                              |
| `SSH_PRIVATE_KEY` | full contents of `~/.ssh/dealer-hub-deploy`, including the `BEGIN`/`END` lines |
| `SSH_KNOWN_HOSTS` | full contents of `dealer-hub-known-hosts.txt`                    |

Optional **environment variables**, on the same page:

| Variable       | When to set it                                                       |
| -------------- | -------------------------------------------------------------------- |
| `NODE_VERSION` | the app runs on Node 22 on the server (default `24`); see step 1     |
| `APP_DIR`      | you used a folder other than `/home/ubuntu/apps/dealer-hub`                   |

The same with the GitHub CLI:

```bash
gh api -X PUT repos/Polinkhan/Khan-Enterprise/environments/production
gh secret set SSH_HOST        --env production --body "vm1.polinkhan.com"
gh secret set SSH_USER        --env production --body "ubuntu"
gh secret set SSH_PRIVATE_KEY --env production < ~/.ssh/dealer-hub-deploy
gh secret set SSH_KNOWN_HOSTS --env production < dealer-hub-known-hosts.txt
```

Then delete `dealer-hub-known-hosts.txt`. Keep the private key, or just make a new
one if you ever need it.

In the `production` environment you can also tick **Required reviewers**.
Each deploy then waits for you to press "Approve" in the Actions tab.

### 6. Domain, nginx and HTTPS

HTTPS is required, not optional: in production the login cookie is
`Secure`, so the browser will not keep it over plain HTTP. Without HTTPS,
login fails and returns to the login page with no error.

The domain is **dealerhub.shop**, with DNS on Cloudflare (proxied), like the
other sites on this server. nginx uses a Cloudflare Origin certificate, so no
certbot is needed.

1. **Cloudflare → dealerhub.shop → DNS → Records.** Add both as
   **Proxied** (orange cloud):
   - `A`, name `@`, IPv4 `129.159.22.64`
   - `A`, name `www`, IPv4 `129.159.22.64`

   A record at the registrar does nothing while the nameservers are
   Cloudflare's.
2. **Cloudflare → SSL/TLS → Overview:** set the mode to **Full (strict)**.
   - "Flexible" makes an endless redirect loop, because nginx sends HTTP to
     HTTPS.
   - "Full" works, but does not check the certificate.
3. **Cloudflare → SSL/TLS → Origin Server → Create certificate.** Use RSA,
   hostnames `dealerhub.shop` and `*.dealerhub.shop`, valid for 15 years.
   Put the two parts on the server, replacing the temporary self-signed
   pair:

   ```bash
   sudo nano /etc/nginx/certs/star.dealerhub.shop.crt   # paste "Origin Certificate"
   sudo nano /etc/nginx/certs/star.dealerhub.shop.key   # paste "Private Key"
   sudo chmod 600 /etc/nginx/certs/star.dealerhub.shop.key
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. The site file is already installed at
   `/etc/nginx/sites-available/dealerhub.shop.conf`, linked from
   `sites-enabled`. It redirects HTTP and `www` to `https://dealerhub.shop`
   and forwards to `127.0.0.1:3010`. On a new server, create it like this:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name dealerhub.shop www.dealerhub.shop;
    return 301 https://dealerhub.shop$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name www.dealerhub.shop;
    ssl_certificate     /etc/nginx/certs/star.dealerhub.shop.crt;
    ssl_certificate_key /etc/nginx/certs/star.dealerhub.shop.key;
    return 301 https://dealerhub.shop$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name dealerhub.shop;
    ssl_certificate     /etc/nginx/certs/star.dealerhub.shop.crt;
    ssl_certificate_key /etc/nginx/certs/star.dealerhub.shop.key;

    client_max_body_size 5m;

    location / {
        proxy_pass http://127.0.0.1:3010;
        proxy_http_version 1.1;
        # Next.js server actions compare Origin with Host; these must be forwarded.
        proxy_set_header Host              $host;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header Upgrade           $http_upgrade;
        proxy_set_header Connection        "upgrade";
    }
}
```

Use the same port as `PORT` in `deploy.env`. Until the first deploy, the
site shows "502 Bad Gateway"; that is expected.

### 7. First deploy

Commit and push the deployment files to `main`, or run the workflow by hand:
**Actions → Deploy → Run workflow**. The first run takes about 5 minutes,
mostly on GitHub. It creates an empty `prod.db` and applies the migrations.

Then, on the server, create the business and the three logins. Run this
**once**:

```bash
bash /home/ubuntu/apps/dealer-hub/current/scripts/deploy.sh seed /home/ubuntu/apps/dealer-hub
```

It does nothing if a business already exists.

**Immediately** open `https://dealerhub.shop`, log in as `owner` /
`owner123`, and change all three passwords in **Settings → Users**. The
defaults are published in the README, and the site is on the internet.

To preview every screen with sample data (customers, memos, payments,
cheques, stock, staff, incentives), you can load the demo data:

```bash
bash /home/ubuntu/apps/dealer-hub/current/scripts/deploy.sh demo /home/ubuntu/apps/dealer-hub
```

It backs up the database to `shared/backups/` first and does nothing if the
business already has sales. Only do this on a database you will wipe before
real use: demo documents can be cancelled but not deleted.

---

## Day to day

| Task | How |
| --- | --- |
| Deploy | Push to `main`. Watch the progress in the **Actions** tab. |
| Deploy again without changes | Actions → Deploy → **Run workflow** |
| Status and logs | `pm2 status`, `pm2 logs dealer-hub` |
| Restart | `pm2 restart dealer-hub` |
| Change `.env` | Edit `shared/.env`, then `pm2 restart dealer-hub` |
| See releases | `ls /home/ubuntu/apps/dealer-hub/releases` (newest last) |

If a check or the build fails on GitHub, nothing is uploaded. If the Node
version check or a migration fails on the server, the live app keeps
running the old release. A failed migration also leaves a backup taken just
before it.

### Rolling back

To go back to the previous release:

```bash
bash /home/ubuntu/apps/dealer-hub/current/scripts/deploy.sh rollback /home/ubuntu/apps/dealer-hub
```

To go back to a specific one, add its folder name from `releases/`:

```bash
bash /home/ubuntu/apps/dealer-hub/current/scripts/deploy.sh rollback /home/ubuntu/apps/dealer-hub 20261115094648-a1b2c3d
```

A rollback switches the code, not the database. If the release you are
leaving changed the database (it added a migration), the old code may not
work with it. In that case, also restore the backup taken just before that
deploy (see below).

---

## Backups

Your books live in a single file: `shared/data/prod.db`.

- **Before every deploy**, a snapshot is saved to
  `shared/backups/<time>-pre-deploy-<release>.db.gz`. The newest 30 backups
  (pre-deploy and nightly together) are kept; set `KEEP_BACKUPS` to change it.
- **Nightly**: add a cron job for `ubuntu` (`crontab -e`). Use your
  own `node` folder for `PATH`: `dirname "$(which node)"` prints it.

  ```cron
  30 2 * * * PATH=/home/ubuntu/.nvm/versions/node/v24.13.0/bin:/usr/bin:/bin bash /home/ubuntu/apps/dealer-hub/current/scripts/backup-db.sh /home/ubuntu/apps/dealer-hub/shared/data/prod.db /home/ubuntu/apps/dealer-hub/shared/backups nightly >> /home/ubuntu/apps/dealer-hub/shared/backups/cron.log 2>&1
  ```

- **Off the server:** backups on the same VPS do not help if the VPS is lost.
  Copy `shared/backups/` elsewhere regularly, using `rclone` to cloud
  storage, `rsync` to another machine, or the owner's **Settings → Business →
  Download backup** button.

To restore a backup:

```bash
cd /home/ubuntu/apps/dealer-hub/shared
pm2 stop dealer-hub
cp data/prod.db data/prod.db.before-restore
gunzip -c backups/20261115-020000-nightly.db.gz > data/prod.db
rm -f data/prod.db-wal data/prod.db-shm
pm2 start dealer-hub
```

To move an existing database (for example one filled in on a laptop) onto
the server, stop the app, copy the file to `shared/data/prod.db` with `scp`,
and start the app again.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `Permission denied (publickey)` in the deploy job | The public key is not in `~ubuntu/.ssh/authorized_keys`, or `SSH_PRIVATE_KEY` was pasted without its first or last line. |
| `Host key verification failed` | `SSH_KNOWN_HOSTS` is empty or wrong. Redo step 4, and use `-p` if SSH is on another port. |
| `node is not on PATH` / `pm2 is not on PATH` | Node is installed in a way the script cannot find. With nvm it is found automatically. Otherwise make sure `ssh ubuntu@vm1.polinkhan.com 'node -v'` works. |
| `this release was built with Node v24… but the server runs v22…` | The versions differ. Either set the GitHub variable `NODE_VERSION` to the server's major version and run the workflow again, or set `NODE_VERSION` in `deploy.env` (nvm). See step 1. |
| `Migration … failed` | The new migration's SQL did not run. The old release is still live. Restore the pre-deploy backup (see Backups), fix the migration in the repo, and push again. |
| pm2 shows the app restarting over and over | It was killed for memory (`max_memory_restart` is 450 MB in `ecosystem.config.cjs`), or the VPS ran out of RAM. Check `pm2 logs` and `free -h`, and add swap (step 1). |
| Login returns to the login page with no error | The site is not on HTTPS, so the browser drops the `Secure` cookie. Finish step 6. |
| `Invalid Server Actions request` / forms fail behind nginx | nginx is not forwarding `Host`. Use the config in step 6. |
| `the new release did not answer` | The app crashed at start. The script printed the last pm2 log lines and kept the old release live. Common causes: bad `shared/.env`, or the port is taken. |
| Logo disappears after a deploy | `STORAGE_DIR` is missing from `shared/.env`. The deploy script refuses to run without it. |
