using System.Runtime.InteropServices;using System.ComponentModel;using System.Security.Cryptography;using System.Text;using Microsoft.Win32.SafeHandles;using CommanderNativeIssuer;using CommanderOwnerConsent;
namespace CommanderOwnerRecoverL;
internal static class PolicyRetraction
{
 [StructLayout(LayoutKind.Sequential)]struct FileInformation{internal uint Attributes,CreationLow,CreationHigh,AccessLow,AccessHigh,WriteLow,WriteHigh,Volume,SizeHigh,SizeLow,Links,IndexHigh,IndexLow;}
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern SafeFileHandle CreateFileW(string path,uint access,uint share,nint security,uint disposition,uint flags,nint template);
 [DllImport("kernel32.dll",SetLastError=true)]static extern bool SetFileInformationByHandle(SafeFileHandle h,int kind,nint data,uint length);
 [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandle(SafeFileHandle h,out FileInformation info);
 internal sealed record Receipt(uint Volume,uint FileIndexHigh,uint FileIndexLow,string Sha256,string PreservedPath);
 internal sealed record Identity(uint Volume,uint IndexHigh,uint IndexLow,uint CreationLow,uint CreationHigh,long Length);
 internal static Identity CaptureIdentity(SafeFileHandle file,int expectedLength)
 {
  ConsentCore.Need(IntPtr.Size==8&&Marshal.SizeOf<FileInformation>()==52&&Marshal.OffsetOf<FileInformation>(nameof(FileInformation.Volume)).ToInt32()==28,"L_RETRACT_NATIVE_LAYOUT_REQUIRED");
  ConsentCore.Need(GetFileInformationByHandle(file,out var info)&&(info.Attributes&0x410)==0&&info.SizeHigh==0&&info.SizeLow==expectedLength&&info.Links==1,"L_RETRACT_ORIGINAL_FILE_REQUIRED");return new(info.Volume,info.IndexHigh,info.IndexLow,info.CreationLow,info.CreationHigh,expectedLength);
 }
 internal static Receipt RenameExact(string source,string target,byte[] expected,bool requireProtected,Identity? expectedIdentity=null)
 {
  ConsentCore.Need(!requireProtected||expectedIdentity!=null,"L_RETRACT_CREATION_IDENTITY_REQUIRED");
  var from=Path.GetFullPath(source);var to=Path.GetFullPath(target);ConsentCore.Need(Path.GetDirectoryName(from)==Path.GetDirectoryName(to)&&from!=to,"L_RETRACT_SAME_FIXED_DIRECTORY_REQUIRED");ConsentCore.Need(!File.Exists(to)&&!Directory.Exists(to),"L_RETRACT_TARGET_EXISTS_NO_OVERWRITE");WindowsGuard.NoReparse(from);WindowsGuard.NoReparse(Path.GetDirectoryName(to)!);if(requireProtected){WindowsGuard.Protected(Path.GetDirectoryName(from)!,true);WindowsGuard.Protected(from,false);}
  // READ+DELETE original handle, sharing READ only: another writer/deleter cannot
  // replace this original while the no-replace handle rename is performed.
  using var file=CreateFileW(from,0x80000000|0x00010000,1,0,3,0x00200000,0);if(file.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error());
  var before=CaptureIdentity(file,expected.Length);if(expectedIdentity!=null)ConsentCore.Need(before==expectedIdentity,"L_RETRACT_POLICY_CREATION_IDENTITY_CHANGED");
  using var stream=new FileStream(file,FileAccess.Read,4096,false);var bytes=new byte[expected.Length];stream.ReadExactly(bytes);ConsentCore.Need(bytes.SequenceEqual(expected),"L_RETRACT_POLICY_CONTENT_CHANGED");if(requireProtected)WindowsGuard.Protected(from,false);
  var name=Encoding.Unicode.GetBytes(to);var data=Marshal.AllocHGlobal(20+name.Length);try{for(var i=0;i<20+name.Length;i++)Marshal.WriteByte(data,i,0);Marshal.WriteIntPtr(data,8,0);Marshal.WriteInt32(data,16,name.Length);Marshal.Copy(name,0,data+20,name.Length);if(!SetFileInformationByHandle(file,3,data,(uint)(20+name.Length)))throw new Win32Exception(Marshal.GetLastWin32Error());}finally{Marshal.FreeHGlobal(data);}
  ConsentCore.Need(!File.Exists(from)&&File.Exists(to),"L_RETRACT_RENAME_RESULT_UNCERTAIN_NO_RETRY");ConsentCore.Need(CaptureIdentity(file,expected.Length)==before,"L_RETRACT_ORIGINAL_IDENTITY_CHANGED");
  using var check=File.Open(to,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);var observed=new byte[expected.Length];check.ReadExactly(observed);ConsentCore.Need(check.Length==expected.Length&&observed.SequenceEqual(expected)&&CaptureIdentity(check.SafeFileHandle,expected.Length)==before,"L_RETRACT_TARGET_CONTENT_OR_IDENTITY_CHANGED");if(requireProtected)WindowsGuard.Protected(to,false);
  return new(before.Volume,before.IndexHigh,before.IndexLow,LContract.Hex(expected),to);
 }
}
