using CommanderOwnerConsent;using System.Text;using System.Text.Json;
namespace CommanderOwnerLocal;
internal static class Program
{
 static async Task<byte[]?> Frame(Stream input,CancellationToken cancel){using var m=new MemoryStream();var b=new byte[1];while(true){var n=await input.ReadAsync(b,cancel);if(n==0){ConsentCore.Need(m.Length==0,"LOCAL_TRUNCATED_FRAME_NO_RETRY");return null;}if(b[0]==10){ConsentCore.Need(m.Length>0,"LOCAL_EMPTY_FRAME");return m.ToArray();}ConsentCore.Need(m.Length<4096,"LOCAL_COMMAND_BYTE_BOUND");m.WriteByte(b[0]);}}
 static void Print(byte[] bytes){ConsentCore.Need(bytes.Length<=8192,"LOCAL_STATUS_BYTE_BOUND");Console.WriteLine(Encoding.UTF8.GetString(bytes));}
 static async Task<int> Main(string[] args)
 {
  var id="local";try{
   if(args.SequenceEqual(new[]{"--diagnose"})){var token=WindowsGuard.Inspect();Print(Contracts.Json(w=>{w.WriteString("status","DIAGNOSTIC_ONLY");w.WriteBoolean("elevated",token.Elevated);w.WriteBoolean("authorityOpened",false);w.WriteBoolean("privateKeyOpened",false);w.WriteBoolean("projectAuthorization",false);}));return 0;}
   if(args.Length==2&&args[0]=="--approve"){var token=WindowsGuard.Inspect();WindowsGuard.RequireOwner(token,token.Sid);using var limit=new CancellationTokenSource(120000);await ApprovalBinding.Approve(args[1],limit.Token);Print(Contracts.Json(w=>{w.WriteString("status","LOCAL_FIXED_OWNER_APPROVAL_COMPLETE");w.WriteBoolean("projectAuthorization",false);}));return 0;}
   ConsentCore.Need(args.Length==1&&args[0] is "--stdio" or "--readiness","LOCAL_FINITE_CLI");Contracts.OrdinaryToken();using var policy=SessionPolicy.Load(false);if(args[0]=="--readiness"){policy.Revalidate();Print(Contracts.Json(w=>{w.WriteString("schema","RC_LOCAL_OWNER_READINESS_V1");w.WriteString("state","ENROLLED_LOCKED");w.WriteBoolean("ownerSessionMatched",true);w.WriteString("nativeProviderImagePin",policy.ProviderSha);w.WriteString("enrollmentPolicyFingerprint",policy.Fingerprint);w.WriteBoolean("accountAuthenticationKnown",false);w.WriteBoolean("projectAuthorization",false);w.WriteBoolean("consentStarted",false);}));return 0;}
   await Serve(policy);return 0;
  }catch(Exception error){Console.Error.WriteLine(Encoding.UTF8.GetString(Contracts.Error(id,error)));return 2;}
 }
 static async Task Serve(SessionPolicy policy)
 {
  using var uiAssembly=policy.HoldUiAssembly();using var parent=NativeOwnerPeer.ControlCenterParent(policy);var session=new OwnerSession(policy,parent);Exception? primary=null;try{var seen=new HashSet<string>(StringComparer.Ordinal);using var stdin=Console.OpenStandardInput();for(var count=0;count<256;count++){using var idle=new CancellationTokenSource(300000);var frame=await Frame(stdin,idle.Token);if(frame==null)return;var parsed=LocalCommands.Parse(frame);var id=parsed.Id;var command=parsed.Command;ConsentCore.Need(seen.Add(id),"LOCAL_COMMAND_ID_ALREADY_CONSUMED");try{byte[] status;if(command=="begin-owner-sign-in"){await session.Begin();status=session.Snapshot();}else if(command=="read-current-owner-status")status=await session.Status();else{session.Drop();status=session.Snapshot();}Print(Contracts.Json(w=>{w.WriteNumber("version",1);w.WriteString("id",id);w.WriteBoolean("ok",true);w.WritePropertyName("status");w.WriteRawValue(status);}));}catch(Exception error){Print(Contracts.Error(id,error));}}throw new ConsentFault("LOCAL_COMMAND_QUEUE_LIMIT");}catch(Exception error){primary=error;throw;}finally{try{await session.DisposeAsync();}catch{if(primary==null)throw;primary.Data["ownedObservationCleanupUncertain"]=true;}}
 }
}
