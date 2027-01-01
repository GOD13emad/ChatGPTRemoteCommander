using System.Text.Json;using CommanderOwnerConsent;using CommanderNativeIssuer;using CommanderOwnerFinalizeK;
namespace CommanderOwnerRecoverL;
internal sealed class AdmittedKStage:IDisposable
{
 internal readonly IStage Previous;internal readonly string KId;internal readonly Dictionary<string,string> Pins=[];readonly List<FileStream> held=[];
 byte[] Read(string name,string pin){var f=WindowsGuard.OpenProtected(LContract.State(name),32768);held.Add(f);var b=WindowsGuard.Read(f);ConsentCore.Need(LContract.Hex(b)==pin,"L_PRIOR_K_INPUT_PIN_CHANGED");Pins.Add(name,pin);return b;}
 internal AdmittedKStage(string owner)
 {
  Previous=new IStage(owner);try{
   using var intent=ConsentCore.Strict(Read("finalization-k.intent.json",LContract.PriorKIntentSha));var k=intent.RootElement;KId=KContract.OpaqueId(k,"kId","^finalize-k:[a-f0-9]{32}$");
   ValidateIntent(k,Previous.Owner,Previous.Session,Previous.Enrollment,Previous.PriorJId,Previous.Pins);
   var script=Read("finalization-k.ps1",LContract.PriorKScriptSha);ConsentCore.Need(script.SequenceEqual(KContract.Script()),"L_FROZEN_K_SCRIPT_RESOURCE_CHANGED");
   var prepared=Read("task-k.prepared.json",LContract.PriorKPreparedSha);ConsentCore.Need(prepared.SequenceEqual(KContract.Prepared(owner,Previous.Enrollment,KId)),"L_PRIOR_K_PREPARED_CHANGED");
   var reg=Read("task-k.registration.intent.json",LContract.PriorKRegistrationSha);ConsentCore.Need(reg.SequenceEqual(Registration(owner,Previous.Enrollment,KId,prepared)),"L_PRIOR_K_REGISTRATION_CHANGED");
   using var outcome=ConsentCore.Strict(Read("finalization-k.outcome.json",LContract.PriorKOutcomeSha));ValidateOutcome(outcome.RootElement,KId);
   KIO.Absent(LContract.State("task-k.attested.json"));KIO.Absent(LContract.State("finalization-k.complete.json"));Revalidate();
  }catch{Dispose();throw;}
 }
 internal static void ValidateIntent(JsonElement k,string owner,int session,string enrollment,string priorJ,IReadOnlyDictionary<string,string> inputPins)
 {
  ConsentCore.Fields(k,"schema","ownerSid","ownerSessionId","bundleSha256","enrollmentId","priorJId","kId","selfSha256","scriptSha256","stagedInputPins");KContract.OpaqueId(k,"kId","^finalize-k:[a-f0-9]{32}$");
  ConsentCore.Need(ConsentCore.Text(k,"schema")=="RC_OWNER_K_INTENT_V1"&&ConsentCore.Text(k,"ownerSid")==owner&&k.GetProperty("ownerSessionId").GetInt32()==session&&ConsentCore.Text(k,"bundleSha256")==KContract.BundleSha&&ConsentCore.Text(k,"enrollmentId")==enrollment&&ConsentCore.Text(k,"priorJId")==priorJ&&ConsentCore.Text(k,"selfSha256")==LContract.PriorKNativeSha&&ConsentCore.Text(k,"scriptSha256")==LContract.PriorKScriptSha,"L_PRIOR_K_INTENT_BINDING");
  var pins=k.GetProperty("stagedInputPins");ConsentCore.Need(pins.ValueKind==JsonValueKind.Object&&pins.EnumerateObject().Count()==inputPins.Count,"L_PRIOR_K_INPUT_SET");foreach(var row in inputPins)ConsentCore.Need(pins.TryGetProperty(row.Key,out var value)&&value.ValueKind==JsonValueKind.String&&value.GetString()==row.Value,"L_PRIOR_K_INPUT_BINDING");
 }
 internal static void ValidateOutcome(JsonElement e,string kId)
 {
  ConsentCore.Fields(e,"schema","status","code","phase","hresult","hresultHex","exceptionType","kId","automaticRetryAllowed","ownedHelperCleanupUncertain","privateKeysOpened","installedCommanderChanged","jobsStoppedOrReplayed");
  ConsentCore.Need(ConsentCore.Text(e,"schema")=="RC_OWNER_K_OUTCOME_V1"&&ConsentCore.Text(e,"status")=="FAILED_NO_RETRY"&&ConsentCore.Text(e,"code")=="K_TASK_XML_NODE_MISSING"&&ConsentCore.Text(e,"phase")=="ReadbackTask"&&e.GetProperty("hresult").GetInt32()==unchecked((int)0x80131509)&&ConsentCore.Text(e,"hresultHex")=="0x80131509"&&ConsentCore.Text(e,"exceptionType")=="InvalidOperationException"&&ConsentCore.Text(e,"kId")==kId&&!e.GetProperty("automaticRetryAllowed").GetBoolean()&&!e.GetProperty("ownedHelperCleanupUncertain").GetBoolean()&&!e.GetProperty("privateKeysOpened").GetBoolean()&&!e.GetProperty("installedCommanderChanged").GetBoolean()&&!e.GetProperty("jobsStoppedOrReplayed").GetBoolean(),"L_PRIOR_K_FAILED_READBACK_REQUIRED");
 }
 internal static byte[] Registration(string owner,string enrollment,string kId,byte[] prepared)=>LContract.Json(w=>{w.WriteString("schema","RC_OWNER_K_REGISTRATION_INTENT_V1");w.WriteString("ownerSid",owner);w.WriteString("bundleSha256",KContract.BundleSha);w.WriteString("enrollmentId",enrollment);w.WriteString("kId",kId);w.WriteString("preparedSha256",LContract.Hex(prepared));w.WriteString("scriptSha256",LContract.PriorKScriptSha);w.WriteString("selfSha256",LContract.PriorKNativeSha);});
 internal void Revalidate(){Previous.Revalidate();foreach(var row in Pins){using var f=WindowsGuard.OpenProtected(LContract.State(row.Key),32768);ConsentCore.Need(LContract.Hex(WindowsGuard.Read(f))==row.Value,"L_PRIOR_K_INPUT_CHANGED");}}
 public void Dispose(){foreach(var f in held)f.Dispose();held.Clear();Previous.Dispose();}
}
