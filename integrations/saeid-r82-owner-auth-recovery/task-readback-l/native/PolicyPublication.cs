using System.Security.AccessControl;using System.Security.Principal;using CommanderOwnerConsent;using CommanderNativeIssuer;
namespace CommanderOwnerRecoverL;
internal sealed class PolicyPublication:IDisposable
{
 readonly FileStream stream;readonly byte[] expected;readonly string path;readonly bool protectedFile;internal readonly PolicyRetraction.Identity Identity;
 PolicyPublication(FileStream f,byte[] bytes,string file,bool protect,PolicyRetraction.Identity identity){stream=f;expected=bytes;path=file;protectedFile=protect;Identity=identity;}
 internal static PolicyPublication CreateExact(string path,byte[] bytes,string owner,bool protect,Action<PolicyRetraction.Identity> persistCreation)
 {
  ConsentCore.Need(bytes.Length is >0 and <=32768,"L_POLICY_SIZE");if(protect)WindowsGuard.Protected(Path.GetDirectoryName(path)!,true);WindowsGuard.NoReparse(Path.GetDirectoryName(path)!);ConsentCore.Need(!File.Exists(path)&&!Directory.Exists(path),"L_POLICY_ALREADY_PRESENT_NO_OVERWRITE");FileStream? f=null;
  try{
   if(protect){var acl=new FileSecurity();acl.SetOwner(new SecurityIdentifier("S-1-5-32-544"));acl.SetAccessRuleProtection(true,false);foreach(var sid in new[]{"S-1-5-18","S-1-5-32-544"})acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid),FileSystemRights.FullControl,AccessControlType.Allow));acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(owner),FileSystemRights.ReadAndExecute,AccessControlType.Allow));f=new FileInfo(path).Create(FileMode.CreateNew,FileSystemRights.FullControl,FileShare.Read,4096,FileOptions.WriteThrough,acl);}else f=new FileStream(path,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.Read,4096,FileOptions.WriteThrough);
   f.Write(bytes);f.Flush(true);var id=PolicyRetraction.CaptureIdentity(f.SafeFileHandle,bytes.Length);f.Position=0;var observed=new byte[bytes.Length];f.ReadExactly(observed);ConsentCore.Need(observed.SequenceEqual(bytes),"L_POLICY_CREATE_READBACK_CHANGED");if(protect)WindowsGuard.Protected(path,false);
   // The protected creation record is persisted while this SAME CreateNew handle
   // remains open denying other writers/deleters. No close/reopen ownership claim.
   persistCreation(id);ConsentCore.Need(PolicyRetraction.CaptureIdentity(f.SafeFileHandle,bytes.Length)==id,"L_POLICY_CREATE_IDENTITY_CHANGED");return new(f,bytes,path,protect,id);
  }catch(Exception e){try{f?.Dispose();}catch{e.Data["policyCreateHandleCleanupUncertain"]=true;}e.Data["policyCreationMayExist"]=true;throw;}
 }
 internal void Revalidate(){ConsentCore.Need(PolicyRetraction.CaptureIdentity(stream.SafeFileHandle,expected.Length)==Identity,"L_POLICY_HELD_IDENTITY_CHANGED");stream.Position=0;var b=new byte[expected.Length];stream.ReadExactly(b);ConsentCore.Need(b.SequenceEqual(expected),"L_POLICY_HELD_CONTENT_CHANGED");if(protectedFile)WindowsGuard.Protected(path,false);}
 public void Dispose()=>stream.Dispose();
}
