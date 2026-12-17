param([Parameter(Mandatory=$true)][string]$File)
$ErrorActionPreference = 'Stop'
$thumb = $env:AIGEN_SIGN_THUMBPRINT
if ($thumb -notmatch '^[0-9a-fA-F]{40}$') { throw 'Expected a certificate thumbprint from CurrentUser\My' }
$cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumb"
if (!$cert.HasPrivateKey -or $cert.NotAfter -lt (Get-Date)) { throw 'Signing key unavailable or expired' }
# NSIS may hand us a temporary file without the .exe suffix.
$original = $File
if ([IO.Path]::GetExtension($File) -ne '.exe') {
    $File = Join-Path $PSScriptRoot 'AIGEN-Uninstall.exe'
    Copy-Item -LiteralPath $original -Destination $File
}
$tool = (Get-Command signtool.exe -CommandType Application -ErrorAction Stop).Source
& $tool sign /sha1 $thumb /s My /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /d 'AIGEN Studio' $File
if ($LASTEXITCODE -ne 0) { throw "Signing failed for $File" }
& $tool verify /pa /all /tw /v $File
if ($LASTEXITCODE -ne 0) { throw "Authenticode verification failed for $File" }
$sig = Get-AuthenticodeSignature -LiteralPath $File
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $thumb -or !$sig.TimeStamperCertificate) {
    throw "Missing timestamp, invalid trust chain or wrong publisher for $File"
}
if ($original -ne $File) {
    Copy-Item -LiteralPath $File -Destination $original -Force
    if ((Get-FileHash -LiteralPath $original).Hash -ne (Get-FileHash -LiteralPath $File).Hash) {
        throw 'Uninstaller changed while copying'
    }
}
