Unicode true
RequestExecutionLevel user
SilentInstall silent
AutoCloseWindow true
Name "AIGEN Studio"
Icon "setup-files\AIGEN.ico"
!ifdef BROWSER
OutFile "setup-files\AIGEN-Browser.exe"
!define MODE "--desktop --browser"
!else
OutFile "setup-files\AIGEN.exe"
!define MODE "--desktop"
!endif
VIProductVersion "0.1.0.47"
VIAddVersionKey "FileDescription" "AIGEN Studio"
VIAddVersionKey "FileVersion" "0.1.0.47"
VIAddVersionKey "LegalCopyright" "AIGEN Studio"
Section
  SetOutPath "$EXEDIR"
  launch:
  nsExec::Exec '"$EXEDIR\runtime\node.exe" "$EXEDIR\server.mjs" ${MODE}'
  Pop $0
  StrCmp $0 "4" launch
  StrCmp $0 "0" done
  StrCmp $0 "2" browser
  StrCmp $0 "3" port
  MessageBox MB_OK|MB_ICONSTOP "เปิด AIGEN Studio ไม่สำเร็จ ($0) กรุณาติดตั้งโปรแกรมใหม่พร้อมไฟล์ runtime"
  Goto done
browser:
  MessageBox MB_OK|MB_ICONSTOP "กรุณาติดตั้ง Microsoft Edge หรือ Google Chrome ก่อนเปิด AIGEN Studio"
  Goto done
port:
  MessageBox MB_OK|MB_ICONSTOP "พอร์ต 3000 ถูกใช้งานอยู่ กรุณาปิด AIGEN รุ่นเดิมหรือโปรแกรมที่ใช้พอร์ตนี้ก่อน"
done:
SectionEnd
