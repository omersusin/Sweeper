#!/data/data/com.termux/files/usr/bin/bash
# ============================================================================
# Sweeper — push the Android app source to GitHub and trigger the build.
#
# Run this from INSIDE the extracted Sweeper-app/ folder, in Termux:
#     bash push_to_github.sh
#
# It pushes everything to a NON-main branch (default: app) because main/mosule
# belong to the original module, then GitHub Actions builds the APK.
# Assumes your GitHub login is already set up in Termux (gh auth login, or a
# git credential helper / PAT). Override defaults with env vars if you like:
#     REPO=https://github.com/omersusin/Sweeper.git BRANCH=app bash push_to_github.sh
# ============================================================================
set -e

REPO="${REPO:-https://github.com/omersusin/Sweeper.git}"
BRANCH="${BRANCH:-app}"
COMMIT_MSG="${COMMIT_MSG:-feat: Sweeper as a standalone rooted Android app (WebView + libsu)}"

# Always operate from the directory this script lives in (the project root).
cd "$(dirname "$0")"
ROOT="$(pwd)"
echo "📂 Project: $ROOT"
echo "🌿 Branch : $BRANCH"
echo "🔗 Repo   : $REPO"
echo

# --- sanity check: are we in the right place? -------------------------------
if [ ! -f "settings.gradle.kts" ] || [ ! -d "app/src/main" ]; then
  echo "✗ This doesn't look like the Sweeper-app project root."
  echo "  Run the script from inside the extracted Sweeper-app/ folder."
  exit 1
fi

# --- .gitignore so we never push build junk ---------------------------------
cat > .gitignore <<'EOF'
*.iml
.gradle/
.idea/
build/
local.properties
captures/
.externalNativeBuild/
.cxx/
*.apk
*.jks
*.keystore
EOF

# --- init repo if needed ----------------------------------------------------
if [ ! -d .git ]; then
  echo "🆕 git init"
  git init -q
fi

# identity (only sets if missing, never overwrites your global config)
git config user.name  >/dev/null 2>&1 || git config user.name  "Omer SUSIN"
git config user.email >/dev/null 2>&1 || git config user.email "omersusin03@gmail.com"

# --- remote -----------------------------------------------------------------
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REPO"
else
  git remote add origin "$REPO"
fi

# --- branch -----------------------------------------------------------------
# Create/switch to the target branch without disturbing main/mosule.
if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  git checkout -q "$BRANCH"
else
  git checkout -q -B "$BRANCH"
fi

# --- commit -----------------------------------------------------------------
git add -A
if git diff --cached --quiet; then
  echo "ℹ️  Nothing changed since last commit — making an empty commit to retrigger CI."
  git commit -q --allow-empty -m "$COMMIT_MSG"
else
  git commit -q -m "$COMMIT_MSG"
fi

# --- push -------------------------------------------------------------------
echo "🚀 Pushing to origin/$BRANCH ..."
# force-with-lease keeps main/mosule safe and only updates the app branch.
git push -u --force-with-lease origin "$BRANCH"

echo
echo "✅ Pushed. GitHub Actions will build the APK on push to '$BRANCH'."

# --- trigger / surface the run ----------------------------------------------
SLUG="$(echo "$REPO" | sed -E 's#(\.git)?/?$##; s#.*github.com[:/]##')"
if command -v gh >/dev/null 2>&1; then
  # Explicit dispatch too, in case the branch already existed.
  gh workflow run build.yml --ref "$BRANCH" >/dev/null 2>&1 && \
    echo "🔁 Also dispatched workflow build.yml on $BRANCH." || true
  echo "🔎 Actions: https://github.com/$SLUG/actions"
  echo "   (watch with:  gh run watch  )"
else
  echo "🔎 Open Actions to watch the build:"
  echo "   https://github.com/$SLUG/actions"
fi

echo
echo "📦 When the run finishes, download the APK from the run's Artifacts"
echo "   (sweeper-apks) or from the auto-created Release. Install Sweeper-debug.apk"
echo "   on your rooted device and grant root on first launch."
