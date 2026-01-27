# Create scheduled task for AdvanX AutoRetrain
# Run this PowerShell as Administrator or a user with permission to create scheduled tasks.
$taskName = 'AdvanX AutoRetrain'
$scriptPath = "C:\Users\Admin\Downloads\HHH\trainer\auto_retrain.ps1"
# Daily at 03:00
schtasks /Create /SC DAILY /TN $taskName /TR "powershell -NoProfile -ExecutionPolicy Bypass -File \"$scriptPath\"" /ST 03:00 /RL HIGHEST /F
Write-Output "Created scheduled task '$taskName' to run daily at 03:00."
Write-Output "To run immediately: schtasks /Run /TN '$taskName'"
