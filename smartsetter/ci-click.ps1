# CI only: a real left mouse click at screen pixel (x, y).
param([int]$X, [int]$Y)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SsMouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
}
"@
[SsMouse]::SetProcessDPIAware() | Out-Null
[SsMouse]::SetCursorPos($X, $Y) | Out-Null
Start-Sleep -Milliseconds 80
[SsMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[SsMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
"clicked $X,$Y"
