; RC012 transitional duplicate-install guard (NSIS / electron-builder v26).
; This pilot MUST NOT silently install a second Commander beside legacy Inno.
; The production cutover will replace this fail-closed guard only after signed
; artifacts, owner authorization, profile backup, rollback and health receipts.
!macro customInit
  ReadRegStr $R8 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace your existing Remote Commander. No changes made."
  ReadRegStr $R8 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace the machine-level Remote Commander. No changes made."
  ReadRegStr $R8 HKLM "Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\RemoteCommander" "UninstallString"
  StrCmp $R8 "" +2
    Abort "RC012_LEGACY_INNO_PRESENT: This preview cannot replace 32-bit legacy Remote Commander. No changes made."
; Existing Native owner state may only be replaced by the live, owner-approved
; journaled Native updater. A bare NSIS /S, a copied environment value, or a
; stale/replayed nonce has no listening owner broker and MUST abort before effects.
; The immutable PowerShell client is embedded into this exact installer at
; compile time; it sends no credential and performs no owner/profile mutation.
  IfFileExists "$LOCALAPPDATA\Programs\remote-commander-unified\Remote Commander.exe" rc012OwnerHandoffRequired rc012CheckProfiles
rc012CheckProfiles:
  IfFileExists "$APPDATA\ChatGPTRemoteCommander\unified-profiles\*.*" rc012OwnerHandoffRequired rc012OwnerGuardDone
rc012OwnerHandoffRequired:
  ReadEnvStr $R8 "RC012_NATIVE_NSIS_PIPE"
  StrCmp $R8 "" rc012OwnerHandoffDenied
  ReadEnvStr $R9 "RC012_NATIVE_NSIS_NONCE"
  StrCmp $R9 "" rc012OwnerHandoffDenied
  InitPluginsDir
  File /oname=$PLUGINSDIR\rc012-nsis-owner-check.ps1 "${PROJECT_DIR}\windows-nsis-handoff-client.ps1"
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -File "$PLUGINSDIR\rc012-nsis-owner-check.ps1"'
  Pop $R8
  Pop $R9
  StrCmp $R8 "0" 0 rc012OwnerHandoffDenied
  StrCmp $R9 "RC012_NSIS_HANDOFF_PASS" rc012OwnerGuardDone rc012OwnerHandoffDenied
rc012OwnerHandoffDenied:
  Abort "RC012_OWNER_NATIVE_UPGRADE_TRANSACTION_REQUIRED: Existing Native install needs a verified owner-pinned reversible updater. No changes made."
rc012OwnerGuardDone:
!macroend
