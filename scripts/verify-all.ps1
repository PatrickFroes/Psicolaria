$ErrorActionPreference = "Stop"

Write-Host "=== 1/4: Building @psicolaria/shared ===" -ForegroundColor Cyan
npm --workspace=@psicolaria/shared run build

Write-Host "=== 2/4: Building @psicolaria/api & running E2E Security Tests ===" -ForegroundColor Cyan
npm --workspace=@psicolaria/api run build
npm --workspace=@psicolaria/api run test:e2e

Write-Host "=== 3/4: Building @psicolaria/web (Next.js) ===" -ForegroundColor Cyan
npm --workspace=@psicolaria/web run build

Write-Host "=== 4/4: Typechecking @psicolaria/mobile (Android Expo) ===" -ForegroundColor Cyan
npm --workspace=@psicolaria/mobile run typecheck

Write-Host "=== TUDO VALIDADO COM SUCESSO! ===" -ForegroundColor Green
