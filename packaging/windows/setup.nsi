Unicode true
RequestExecutionLevel user
Name "AIGEN Studio"
OutFile "AIGEN-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\AIGEN Studio"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "x64.nsh"
!define MUI_ICON "setup-files\AIGEN.ico"
!define MUI_UNICON "setup-files\AIGEN.ico"
!define MUI_WELCOMEPAGE_TITLE "ติดตั้ง AIGEN Studio"
!define MUI_WELCOMEPAGE_TEXT "สร้างซีรีส์ วางสตอรีบอร์ด และจัดคิวเรนเดอร์บนเครื่องของคุณ$\r$\n$\r$\nตัวติดตั้งจะลงโปรแกรมพร้อม Node.js และสร้างทางลัดบนเดสก์ท็อปและเมนูเริ่มสำหรับบัญชีนี้$\r$\n$\r$\nการเรนเดอร์ AI ต้องเตรียม NVIDIA CUDA, Tela, FFmpeg และโมเดล H3 เพิ่มเติม$\r$\n$\r$\nหากเปิด AIGEN อยู่ ให้ปิดก่อนติดตั้ง"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!define MUI_FINISHPAGE_RUN_TEXT "เปิด AIGEN Studio"
!define MUI_FINISHPAGE_TEXT "เริ่มจากทางลัด AIGEN Studio ระบบจะเปิดหน้าสตูดิโอในเบราว์เซอร์ เปิดหน้าต่างคำสั่งไว้ระหว่างใช้งานและกด Ctrl+C เมื่อต้องการปิด"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Thai"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIGENStudioPreview"
VIProductVersion "0.1.0.2"
VIAddVersionKey "ProductName" "AIGEN Studio"
VIAddVersionKey "FileDescription" "AIGEN Studio Windows Setup"
VIAddVersionKey "FileVersion" "0.1.0.2"
VIAddVersionKey "LegalCopyright" "AIGEN Studio - see bundled license notices"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "ต้องใช้ Windows 64 บิต"
    Abort
  ${EndIf}
FunctionEnd
Function Launch
  SetOutPath "$INSTDIR"
  ExecShell "open" "$INSTDIR\AIGEN.cmd"
FunctionEnd
Section
  SetOutPath "$INSTDIR"
  File /r "setup-files\*.*"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\AIGEN Studio.lnk" "$INSTDIR\AIGEN.cmd" "" "$INSTDIR\AIGEN.ico"
  CreateShortcut "$SMPROGRAMS\AIGEN Studio.lnk" "$INSTDIR\AIGEN.cmd" "" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "AIGEN Studio (Preview)"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "0.1.0.2"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\AIGEN.ico"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\AIGEN Studio.lnk"
  Delete "$SMPROGRAMS\AIGEN Studio.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
