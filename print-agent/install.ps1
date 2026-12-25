$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Get-Command py -ErrorAction SilentlyContinue)) { throw 'Instale Python 3.12 ou 3.13 com o launcher py.' }
py -3 -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Falha no ambiente Python.' }
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Falha na instalação.' }
& $python setup.py
if ($LASTEXITCODE -ne 0) { throw 'Configuração não concluída.' }
& $python agent.py --test
if ($LASTEXITCODE -ne 0) { throw 'Teste do spooler falhou.' }
$confirm = Read-Host 'A impressão física saiu corretamente? Digite SIM para iniciar automaticamente'
if ($confirm -ne 'SIM') { Write-Host 'Corrija o driver e repita o teste.'; exit }
$pythonw = Join-Path $PSScriptRoot '.venv\Scripts\pythonw.exe'
$agent = Join-Path $PSScriptRoot 'agent.py'
$action = New-ScheduledTaskAction -Execute $pythonw -Argument ('"' + $agent + '"') -WorkingDirectory $PSScriptRoot
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'PizzaFlow USB' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName 'PizzaFlow USB'
Write-Host 'Agente registrado para iniciar a cada logon.'
