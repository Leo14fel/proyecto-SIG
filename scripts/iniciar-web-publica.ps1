param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8080
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$webProject = Join-Path $repositoryRoot 'src\VisorDatosSIG.Web\VisorDatosSIG.Web.csproj'
$origin = "http://127.0.0.1:$Port"
$proxyHeaders = @{ 'X-Forwarded-Proto' = 'https' }

if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
    $login = Invoke-WebRequest "$origin/Cuenta/Login" -Headers $proxyHeaders -TimeoutSec 10
    $diagnostics = Invoke-WebRequest "$origin/api/diagnostico/capas" -Headers $proxyHeaders -TimeoutSec 10 -SkipHttpErrorCheck
    if ($login.StatusCode -eq 200 -and $diagnostics.StatusCode -eq 404) {
        Write-Host "La Web ya responde en $origin con diagnosticos de desarrollo deshabilitados."
        return
    }
    throw "El puerto $Port esta ocupado por un servidor que debe revisarse antes de publicarlo."
}

$previousConnection = $env:ConnectionStrings__DefaultConnection
$previousEnvironment = $env:ASPNETCORE_ENVIRONMENT
$previousDotnetEnvironment = $env:DOTNET_ENVIRONMENT
try {
    if ([string]::IsNullOrWhiteSpace($env:ConnectionStrings__DefaultConnection)) {
        [xml]$project = Get-Content -LiteralPath $webProject
        $secretsId = [string]($project.Project.PropertyGroup.UserSecretsId | Where-Object { $_ } | Select-Object -First 1)
        $secretPath = Join-Path $env:APPDATA "Microsoft\UserSecrets\$secretsId\secrets.json"
        $settings = Get-Content -LiteralPath $secretPath -Raw | ConvertFrom-Json -AsHashtable
        $env:ConnectionStrings__DefaultConnection = $settings['ConnectionStrings:DefaultConnection']
        if (-not $env:ConnectionStrings__DefaultConnection -and $settings.ContainsKey('ConnectionStrings')) {
            $env:ConnectionStrings__DefaultConnection = $settings['ConnectionStrings']['DefaultConnection']
        }
        $settings = $null
    }
    if ([string]::IsNullOrWhiteSpace($env:ConnectionStrings__DefaultConnection)) {
        throw 'Falta ConnectionStrings:DefaultConnection en User Secrets o en el entorno.'
    }
    $env:ASPNETCORE_ENVIRONMENT = 'Production'
    $env:DOTNET_ENVIRONMENT = 'Production'
    Write-Host "Iniciando la Web en Production, $origin. Mantener esta terminal abierta."
    dotnet run --project $webProject -c Release --no-launch-profile --urls $origin
    if ($LASTEXITCODE -ne 0) { throw 'El servidor Web termino con un error.' }
}
finally {
    $env:ConnectionStrings__DefaultConnection = $previousConnection
    $env:ASPNETCORE_ENVIRONMENT = $previousEnvironment
    $env:DOTNET_ENVIRONMENT = $previousDotnetEnvironment
}
