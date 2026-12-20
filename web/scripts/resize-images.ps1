# Writes smaller JPEG copies of every photo in web/public/img (name-640.jpg, name-1024.jpg, name-1600.jpg) so the page
# can serve the right size with srcset. Uses .NET System.Drawing (Windows PowerShell), no extra tools.
param([string]$Dir = (Join-Path $PSScriptRoot '..\public\img'))
Add-Type -AssemblyName System.Drawing
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 76L
Get-ChildItem $Dir -Filter *.jpg | Where-Object { $_.BaseName -notmatch '-(640|1024|1600)$' } | ForEach-Object {
  $src = [System.Drawing.Image]::FromFile($_.FullName)
  foreach ($w in 640, 1024, 1600) {
    if ($src.Width -lt $w) { continue }
    $h = [int]($src.Height * $w / $src.Width)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($src, 0, 0, $w, $h)
    $out = Join-Path $_.DirectoryName ("{0}-{1}.jpg" -f $_.BaseName, $w)
    $bmp.Save($out, $codec, $params)
    $g.Dispose(); $bmp.Dispose()
    "{0}  {1} KB" -f (Split-Path $out -Leaf), [int]((Get-Item $out).Length / 1024)
  }
  $src.Dispose()
}
