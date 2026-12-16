# CRGP demo deployment runbook

Run the steps in order. Commands marked **DESTRUCTIVE** erase data. There are no
backups (owner's decision), so **a reset cannot be undone**.

Three rules hold throughout:

1. Set environment variables **before** any merge. `main` deploys automatically.
2. `DEMO_MODE=true` stays on for as long as the demo ADMIN password is public.
3. If a command is refused, stop and read the message. Never work around it.

## 0. Prepare the shell

Use one zsh window ("main") and a second one ("tunnel").

```zsh
setopt HIST_IGNORE_SPACE          # lines starting with a space are not saved
rw() { pnpm dlx @railway/cli@5.89.3 "$@"; }
vc() { pnpm dlx vercel@69.2.0 "$@"; }
BE=~/Developer/crgp-project/crgp-be
FE=~/Developer/crgp-project/crgp-fe

cd $BE && rw status && rw environment list    # read the exact names
STG=staging            # Railway staging environment name
PRD=production         # Railway production environment name
API_SVC='<backend service name>'
PG_SVC='<Postgres service name>'

# Prints variable NAMES only, never values
names() { rw variable list -s "$API_SVC" -e "$1" --json | node -pe 'Object.keys(JSON.parse(require("fs").readFileSync(0,"utf8"))).sort().join("\n")'; }
```

## 1. Review and commit

The README changes are set aside until step 15.

```zsh
cd $BE && git status && git diff
git stash push -m demo-readme -- README.md
git add .env.example package.json src
git reset -q src/demo-target.spec.ts src/cloud-resource/cloud-resource.category.spec.ts src/common/constant/cloud-resource.constants.ts
git commit -m "feat(demo): enforce read-only demo mode and harden authentication"
git add prisma src/demo-target.spec.ts
git commit -m "feat(seed): add guarded demo seed and reset commands"
git add src/cloud-resource src/common
git commit -m "fix(cloud-resource): align service filter with summary categories"
pnpm test && pnpm build

cd $FE && git status && git diff
git stash push -m demo-readme -- README.md
git add src/lib/api/api-fetch.ts
git commit -m "fix(api): stop logging request bodies"
git add .env.example src
git commit -m "feat(demo): add read-only demo mode"
pnpm build
```

## 2. Push the backend branch

```zsh
cd $BE && git push -u origin feat/demo-seed
```

Push the frontend branch in step 8. Pushing it now would build a preview before
its variables exist.

## 3. Configure Railway Staging

First, in the dashboard (Staging > backend service > Settings > Source), confirm
that the branch is `dev` and note whether auto-deploy is on.

```zsh
E=$STG
names $E
```

Delete each of these **if it is listed**. Deleting redeploys the current version,
which is harmless.

`AWS_ACCESS_KEY_ID` `AWS_SECRET_ACCESS_KEY` `AWS_SESSION_TOKEN` `AWS_PROFILE`
`AWS_ROLE_ARN` `AWS_WEB_IDENTITY_TOKEN_FILE`
`AWS_CONTAINER_CREDENTIALS_RELATIVE_URI` `AWS_CONTAINER_CREDENTIALS_FULL_URI`
`AWS_CONTAINER_AUTHORIZATION_TOKEN` `AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE`
`AWS_SHARED_CREDENTIALS_FILE` `AWS_CONFIG_FILE`

```zsh
rw variable delete AWS_ACCESS_KEY_ID -s "$API_SVC" -e $E     # repeat per name

rw variable set DEMO_MODE=true DEMO_PUBLIC_LOGIN_EMAIL=demo@crgp.com \
  JWT_EXPIRE_IN=86400 -s "$API_SVC" -e $E --skip-deploys
openssl rand -hex 48 | tr -d '\n' | rw variable set JWT_SECRET --stdin -s "$API_SVC" -e $E --skip-deploys
names $E
```

**Stop unless** the list has `DEMO_MODE`, `DEMO_PUBLIC_LOGIN_EMAIL`,
`JWT_SECRET`, `JWT_EXPIRE_IN`, `DATABASE_URL`, `AWS_REGION` and the three
`CLOUDINARY_*` names, and none of the names above.

## 4. Merge the backend into `dev`

```zsh
cd $BE && git switch dev && git pull --ff-only
git merge --no-ff feat/demo-seed && git push origin dev
```

If auto-deploy is off for Staging, start the deployment from the dashboard.

## 5. Verify Railway Staging

```zsh
rw deployment list -s "$API_SVC" -e $STG --limit 3
rw domain list -s "$API_SVC" -e $STG
API_STG='https://<staging backend domain>'      # no trailing slash

demo_on() { curl -s -X POST "$1/auth/register" -H 'content-type: application/json' -d '{}'; echo; }
demo_on $API_STG
```

Continue only if the answer is `This action is disabled in the public demo`
(403). **A validation error (400) means Demo Mode is off: stop.** The empty body
cannot create anything. If the deployment failed, read
`rw logs -s "$API_SVC" -e $STG -d -n 50`; it names any forbidden variable.

## 6. Reset and seed the Staging database

### 6a. Read both database identities

Each PostgreSQL server has a unique ID. The scripts compare it after connecting,
because a tunnel address alone does not prove which database is behind it.

```zsh
rw connect "$PG_SVC" -e $STG
#   SELECT system_identifier FROM pg_control_system();    then \q
rw connect "$PG_SVC" -e $PRD
#   SELECT system_identifier FROM pg_control_system();    then \q

export DEMO_STAGING_SYSTEM_ID='<staging id>'
export DEMO_PRODUCTION_SYSTEM_ID='<production id>'
```

**Stop if the two IDs are equal.**

### 6b. Open the tunnel (tunnel window; define `rw` there too)

```zsh
rw connect '<Postgres service name>' -e staging --tunnel-only -P 55433
```

### 6c. Select the target (main window)

Build the URL from the details the tunnel printed, using `127.0.0.1`:
`postgresql://<user>:<password>@127.0.0.1:55433/<db>`

```zsh
cd $BE && git switch feat/demo-seed
 read -rs DATABASE_URL; export DATABASE_URL
export DEMO_SEED_ENV=staging-demo DEMO_SEED_TUNNEL=ssh \
  DEMO_SEED_TARGET_HOST=127.0.0.1 DEMO_SEED_TARGET_PORT=55433 DEMO_SEED_TARGET_DB='<db>'
unset DEMO_RESET_CONFIRM DEMO_SEED_CONFIRM_APPLY
```

### 6d. Reset

```zsh
pnpm reset:demo                                  # preview, changes nothing
```

Check that it says `env=staging-demo` and that the row counts and masked users
are what you expect in Staging. **Stop if not.**

**DESTRUCTIVE, cannot be undone:**

```zsh
DEMO_RESET_CONFIRM='<phrase printed by the preview>' pnpm reset:demo --apply
```

If it says the phrase no longer matches, the data changed: preview again.

### 6e. Seed

```zsh
 read -rs DEMO_PUBLIC_PASSWORD; export DEMO_PUBLIC_PASSWORD     # 12+ characters
pnpm seed:demo --inspect                         # must say a write is allowed
pnpm seed:demo                                   # dry-run, rolled back
pnpm seed:demo --apply                           # refuses and prints the phrase
DEMO_SEED_CONFIRM_APPLY='<printed phrase>' pnpm seed:demo --apply
pnpm seed:demo --verify                          # must say: verification passed
```

Allow a minute or two for each write. Use a different password for Staging than
for Production. Afterwards:

```zsh
unset DATABASE_URL DEMO_PUBLIC_PASSWORD DEMO_SEED_ENV
```

and press Ctrl+C in the tunnel window.

## 7. Point Vercel Preview at Railway Staging

```zsh
cd $FE && vc env ls
```

**Stop if `API_URL` or `AUTH_SECRET` is one entry shared by Production and
Preview.** Split it in the dashboard first; overwriting it would also change
Production.

```zsh
vc env add API_URL --environment preview --value "$API_STG" --no-sensitive --force
vc env add NEXT_PUBLIC_DEMO_MODE --environment preview --value true --no-sensitive --force
openssl rand -hex 32 | tr -d '\n' | vc env add AUTH_SECRET --environment preview --sensitive --force
```

## 8. Deploy and test the Preview

```zsh
git push -u origin feat/demo-seed
vc list --environment preview
vc inspect '<preview url>' --wait
```

Run the checks in step 14 against the preview URL and `$API_STG`.
**Do not continue to Production until they all pass.**

## 9. Configure Production variables

Railway: repeat step 3 with `E=$PRD`. It generates a new `JWT_SECRET`.

Vercel:

```zsh
rw domain list -s "$API_SVC" -e $PRD
API_PRD='https://<production backend domain>'
cd $FE
vc env add API_URL --environment production --value "$API_PRD" --no-sensitive --force
vc env add NEXT_PUBLIC_DEMO_MODE --environment production --value true --no-sensitive --force
openssl rand -hex 32 | tr -d '\n' | vc env add AUTH_SECRET --environment production --sensitive --force
vc env ls
```

## 10. Merge the backend into `main` (deploys Production)

```zsh
cd $BE && git switch main && git pull --ff-only
git merge --no-ff dev && git push origin main
```

The frontend follows in step 13, once the data is ready.

## 11. Verify Railway Production

```zsh
rw deployment list -s "$API_SVC" -e $PRD --limit 3
demo_on $API_PRD                                 # must be the 403 demo message
```

**Stop if Demo Mode is not confirmed. Do not touch the Production database.**

## 12. Reset and seed the Production database

Repeat steps 6b to 6e with these differences:

| | Staging | Production |
|---|---|---|
| Tunnel | `-e staging ... -P 55433` | `-e production ... -P 55434` |
| `DEMO_SEED_ENV` | `staging-demo` | `production-demo` |
| `DEMO_SEED_TARGET_PORT` | `55433` | `55434` |
| `DATABASE_URL` | staging credentials, port 55433 | production credentials, port 55434 |
| `DEMO_PUBLIC_PASSWORD` | private test password | the password you will publish |

The preview must say `env=production-demo`. **The reset is DESTRUCTIVE and cannot
be undone.**

## 13. Deploy the frontend to Production

```zsh
cd $FE && git switch main && git pull --ff-only
git merge --no-ff feat/demo-seed && git push origin main
vc list --environment production
vc inspect '<production deployment url>' --wait
```

## 14. Smoke tests

```zsh
API=$API_PRD                                     # or $API_STG
 read -rs DEMO_PUBLIC_PASSWORD; export DEMO_PUBLIC_PASSWORD API
TOKEN=$(node -e 'fetch(process.env.API+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"demo@crgp.com",password:process.env.DEMO_PUBLIC_PASSWORD})}).then(r=>r.json()).then(j=>console.log(j.access_token??""))')
[ -n "$TOKEN" ] && echo "login ok"

try() { curl -s -o /dev/null -w "%{http_code}  $1 $2\n" -X $1 "$API$2" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' ${3:+-d "$3"}; }
Z=00000000-0000-4000-8000-000000000000
try GET /project; try GET /user; try GET /aws; try GET /cloud-resource      # 200
try POST /project '{}'; try PATCH /user '{}'; try PATCH /user/password '{}' # 403
try PATCH /user/avatar; try DELETE /project/$Z; try POST /aws '{}'          # 403
try POST /aws/$Z/verify; try POST /aws-sync/$Z/sync-all                     # 403
unset TOKEN DEMO_PUBLIC_PASSWORD
```

In the browser, signed in as the demo administrator:

- [ ] The Demo Mode banner shows on every page
- [ ] Dashboard, Projects, a project's detail, AWS Accounts, Cloud Resources, Cost Analysis and Profile load with data
- [ ] 7 projects, 8 accounts, 53 resources
- [ ] No create, edit, delete, sync, verify, avatar or password controls
- [ ] No Activity Logs or User Management in the sidebar
- [ ] Dashboard "recent resources" open the Cloud Resources list
- [ ] `/register` redirects to login

## 15. Publish

Only after step 14 passes in Production. In both repos:

```zsh
cd $BE    # then repeat in $FE
git switch main && git stash pop
# replace <public demo password> in README.md
git add README.md && git commit -m "docs: publish read-only demo access"
git push origin main
```

Pushing redeploys both services. Then update the portfolio.

## Afterwards

- **Refresh costs** at least on the 1st of every month (costs show 0 until then)
  and before sharing the link. Repeat 6b and 6c for Production, then
  `pnpm seed:demo --costs-only --apply` with the printed phrase, then `--verify`.
- **Rolling back:** never redeploy a backend version from before this release. It
  does not know Demo Mode, so the published ADMIN password would allow writes.
  If something is wrong, take the backend offline with
  `rw down -s "$API_SVC" -e $PRD` and fix forward.
- **Ending the demo:** setting `DEMO_MODE=false` also blocks `demo@crgp.com` and
  every `@aster-demo.example` login, including tokens already issued. Other
  `crgp.com` accounts are not demo accounts and keep working.
- **Databases seeded before the login became `demo@crgp.com`:** the demo ADMIN
  still has its previous `@aster-demo.example` email, and the seed refuses to
  run so that it cannot add a second ADMIN. Do not reset. In this order:
  1. Deploy the backend that recognises `demo@crgp.com`. Older versions would
     treat it as an ordinary ADMIN once `DEMO_MODE` is off.
  2. In one transaction, update `email`, `password_hash` (bcrypt, cost 10) and
     `updated_at` of that one row. Keep its `id`, so every relationship stays
     intact, and roll back unless exactly one row changed.
  3. Set `DEMO_PUBLIC_LOGIN_EMAIL=demo@crgp.com` and redeploy.
