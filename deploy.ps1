# Deploy script for Toki Mafia Bot

Write-Host "🚀 Deploying Toki Mafia Bot..." -ForegroundColor Cyan

# Check if gh is authenticated
$authStatus = & .\gh.exe auth status 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ GitHub CLI not authenticated. Run: .\gh.exe auth login" -ForegroundColor Red
    exit 1
}

# Create GitHub repository
Write-Host "📦 Creating GitHub repository..." -ForegroundColor Yellow
& .\gh.exe repo create tokibot-mafia --public --source=. --remote=origin --push

if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Repository created successfully!" -ForegroundColor Green
    Write-Host ""
    Write-Host "🌐 Repository URL: https://github.com/$(git remote get-url origin | ForEach-Object { $_ -replace 'https://github.com/', '' -replace '\.git$', '' })" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "📋 Next steps for Railway deployment:" -ForegroundColor Yellow
    Write-Host "1. Go to https://railway.app" -ForegroundColor White
    Write-Host "2. Sign in with GitHub" -ForegroundColor White
    Write-Host "3. Click 'New Project' → 'Deploy from GitHub repo'" -ForegroundColor White
    Write-Host "4. Select 'tokibot-mafia' repository" -ForegroundColor White
    Write-Host "5. Add environment variable: TOKI_BOT_TOKEN" -ForegroundColor White
    Write-Host "6. Deploy!" -ForegroundColor White
} else {
    Write-Host "❌ Failed to create repository. Check if it already exists." -ForegroundColor Red
}
