@echo off
chcp 65001 >nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*serve_surge_lan.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host ('已停止后台更新服务 PID=' + $_.ProcessId) }"
echo 完成。
pause
