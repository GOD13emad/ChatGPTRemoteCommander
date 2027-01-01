// Fixture-only dependencies. Never compile this file into the production project.
// It executes the actual LocalTransaction delta against local memory and files,
// without loading protected policy, production transaction roots or authentication.
using System.Security.Cryptography;
using System.Text.Json;
using CommanderOwnerConsent;

namespace CommanderOwnerConsent
{
 internal sealed class ConsentFault(string message):Exception(message){}
 internal static class ConsentCore
 {
  internal static void Need(bool condition,string code){if(!condition)throw new ConsentFault(code);}
  internal static string B64(byte[] bytes){CommanderOwnerLocal.Fixture.Encoded.Add(bytes);return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');}
  internal static string Digest(byte[] bytes)=>Convert.ToHexString(SHA256.HashData(bytes));
 }
 internal static class WindowsGuard
 {
  internal static byte[] Read(FileStream file){CommanderOwnerLocal.Fixture.Fail("readback");if(CommanderOwnerLocal.Fixture.Stage=="mismatch")return [0];file.Position=0;using var m=new MemoryStream();file.CopyTo(m);return m.ToArray();}
 }
}
namespace CommanderOwnerLocal
{
 internal sealed class FixtureAuthority{internal byte[] NativeBytes=[],OAuthBytes=[];}
 internal sealed class SessionPolicy
 {
  internal string Owner="fixture-owner",ProviderSha="fixture-provider",ApprovalSha="fixture-approval",SourceManifestSha="fixture-source",Fingerprint="fixture-policy",Epoch="fixture-epoch";
  internal int Session=1;internal FixtureAuthority Authority=new();
 }
 internal static class Contracts
 {
  internal static long Now=>1;
  internal static string Id()=>Guid.NewGuid().ToString("D");
  internal static string Hex(byte[] bytes)=>Convert.ToHexString(SHA256.HashData(bytes));
  internal static string SafeCode(Exception error)=>"FIXTURE_FAILURE";
  internal static byte[] Json(Action<Utf8JsonWriter> write){using var m=new MemoryStream();using(var w=new Utf8JsonWriter(m)){w.WriteStartObject();write(w);w.WriteEndObject();}return m.ToArray();}
 }
 internal static class NativeOwnerPeer{internal static long OwnCreation(){Fixture.Fail("generation");return 1;}}
 internal sealed class TrackingFileStream(string path):FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)
 {
  internal bool Disposed;protected override void Dispose(bool disposing){base.Dispose(disposing);if(disposing){Disposed=true;if(Fixture.ThrowOnDispose)throw new IOException("FIXTURE_CLEANUP_FAILURE");}}
 }
 internal static class TransactionFiles
 {
  static byte[] contents=[];
  internal static void CreateTransaction(string id,string owner){Fixture.Fail("create");}
  internal static void WritePrivate(string id,string name,byte[] bytes,string owner){Fixture.Fail("write");contents=bytes;}
  internal static FileStream ReadPrivate(string id,string name,string owner){Fixture.Fail("open");var path=Path.Combine(Fixture.Root,"own-"+Guid.NewGuid().ToString("N")+".bin");File.WriteAllBytes(path,contents);var file=new TrackingFileStream(path);Fixture.Files.Add(file);return file;}
 }
 internal static class Fixture
 {
  internal static string Stage="",Root="";internal static bool ThrowOnDispose;
  internal static Exception Primary=new IOException("FIXTURE_PRIMARY");
  internal static readonly List<byte[]> Encoded=[];internal static readonly List<TrackingFileStream> Files=[];
  internal static void Fail(string stage){if(Stage==stage)throw Primary;}
  static void Need(bool value,string name){if(!value)throw new Exception(name);}
  static void Reset(string stage,bool cleanupFailure=false){Stage=stage;ThrowOnDispose=cleanupFailure;Primary=new IOException("FIXTURE_PRIMARY_"+stage);Encoded.Clear();Files.Clear();}
  static byte[] Verifier()=>Encoded.Count>=2?Encoded[1]:throw new Exception("VERIFIER_NOT_CAPTURED");
  static void Failure(string stage,bool cleanupFailure=false)
  {
   Reset(stage,cleanupFailure);Exception? caught=null;
   try{using var tx=new LocalTransaction(new SessionPolicy());}catch(Exception error){caught=error;}
   Need(caught!=null,"FAILURE_NOT_OBSERVED");
   Need(stage=="mismatch"?caught!.Message=="LOCAL_METADATA_WRITE_READBACK":ReferenceEquals(caught,Primary),"PRIMARY_REPLACED");
   Need(Verifier().All(b=>b==0),"VERIFIER_NOT_ZEROED");Need(Files.All(f=>f.Disposed),"OWNED_HANDLE_NOT_DISPOSED");
   Need((caught!.Data["ownedObservationCleanupUncertain"] is true)==cleanupFailure,"CLEANUP_UNCERTAINTY_LOST_OR_FALSE");
  }
  static int Main(string[] args)
  {
   if(args.Length!=1||!Path.IsPathFullyQualified(args[0]))return 3;
   Root=Path.GetFullPath(args[0]);Directory.CreateDirectory(Root);var results=new List<object>();var failed=0;
   void Test(string name,Action action){try{action();results.Add(new{name,pass=true});}catch(Exception error){failed++;results.Add(new{name,pass=false,error=error.Message});}}
   foreach(var stage in new[]{"generation","create","write","open","readback","mismatch"})Test("constructor_"+stage,()=>Failure(stage));
   Test("constructor_primary_survives_cleanup_failure",()=>Failure("readback",true));
   Test("success_then_dispose_zeroes_and_closes",()=>{Reset("");var tx=new LocalTransaction(new SessionPolicy());Need(Verifier().Any(b=>b!=0),"VERIFIER_DROPPED_BEFORE_USE");Need(Files.Count==1&&!Files[0].Disposed,"HANDLE_NOT_RETAINED");tx.Dispose();Need(Verifier().All(b=>b==0)&&Files.All(f=>f.Disposed),"NORMAL_DISPOSAL_FAILED");tx.Dispose();});
   Console.WriteLine(JsonSerializer.Serialize(new{schema="RC_R82_CONSTRUCTOR_FAILURE_FIXTURE_V1",pass=results.Count-failed,fail=failed,cases=results,realOwnerLogin=false,protectedPolicyRootAuthIo=false,productionRootCreated=false}));return failed==0?0:2;
  }
 }
}
