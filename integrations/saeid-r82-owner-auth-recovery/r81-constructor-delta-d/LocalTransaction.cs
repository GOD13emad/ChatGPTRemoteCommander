using System.Diagnostics;using System.Security.Cryptography;using System.Text;using System.Text.Json;using CommanderOwnerConsent;
namespace CommanderOwnerLocal;
internal sealed class LocalTransaction:IDisposable
{
 internal readonly string Id,State,Challenge;byte[] verifierBytes=[];internal string Verifier{get{ConsentCore.Need(verifierBytes.Length==32,"LOCAL_PKCE_ALREADY_DROPPED");return ConsentCore.B64(verifierBytes);}}internal readonly int ProviderPid;internal readonly long ProviderGeneration,Created;internal string RequestId="",RequestDigest="",LastPhase="begin";internal long PendingExpiry;internal byte[] PendingBytes=[];readonly SessionPolicy policy;readonly List<FileStream> held=[];int stateRequests;
 internal LocalTransaction(SessionPolicy p)
 {
  try{
  policy=p;Id=Contracts.Id();verifierBytes=RandomNumberGenerator.GetBytes(32);State=ConsentCore.B64(RandomNumberGenerator.GetBytes(32));Challenge=ConsentCore.Digest(Encoding.ASCII.GetBytes(Verifier));ProviderPid=Environment.ProcessId;ProviderGeneration=NativeOwnerPeer.OwnCreation();Created=Contracts.Now;TransactionFiles.CreateTransaction(Id,p.Owner);var intent=Base(w=>{w.WriteString("phase","begin");w.WriteString("rpcId",BeginRpcId);w.WriteString("challenge",Challenge);w.WriteString("state",State);});WriteHeld("begin.intent.json",intent);
  }catch(Exception primary){
   try{DropVerifier();}catch{primary.Data["ownedObservationCleanupUncertain"]=true;}
   foreach(var file in held){try{file.Dispose();}catch{primary.Data["ownedObservationCleanupUncertain"]=true;}}
   held.Clear();throw;
  }
 }
 internal readonly string BeginRpcId=Contracts.Id();
 internal byte[] Base(Action<Utf8JsonWriter> add)=>Contracts.Json(w=>{w.WriteString("schema","RC_LOCAL_OWNER_TRANSACTION_V1");w.WriteString("transactionId",Id);w.WriteString("ownerSid",policy.Owner);w.WriteNumber("ownerSessionId",policy.Session);w.WriteNumber("providerPid",ProviderPid);w.WriteNumber("providerGeneration",ProviderGeneration);w.WriteString("providerSha256",policy.ProviderSha);w.WriteString("approvalSha256",policy.ApprovalSha);w.WriteString("sourceManifestSha256",policy.SourceManifestSha);w.WriteString("sessionPolicySha256",policy.Fingerprint);w.WriteString("nativePolicySha256",Contracts.Hex(policy.Authority.NativeBytes));w.WriteString("oauthPolicySha256",Contracts.Hex(policy.Authority.OAuthBytes));w.WriteString("enrollmentEpoch",policy.Epoch);w.WriteNumber("createdAtMs",Created);add(w);});
 void WriteHeld(string name,byte[] bytes){TransactionFiles.WritePrivate(Id,name,bytes,policy.Owner);var f=TransactionFiles.ReadPrivate(Id,name,policy.Owner);held.Add(f);ConsentCore.Need(WindowsGuard.Read(f).SequenceEqual(bytes),"LOCAL_METADATA_WRITE_READBACK");}
 internal void BindPending(string id,string digest,long expires){RequestId=id;RequestDigest=digest;PendingExpiry=expires;PendingBytes=Base(w=>{w.WriteString("requestId",id);w.WriteString("requestDigest",digest);w.WriteString("challenge",Challenge);w.WriteString("state",State);w.WriteNumber("expiresAtMs",expires);});WriteHeld("pending.json",PendingBytes);}
 internal string Effect(string phase){LastPhase=phase;var id=Contracts.Id();var name=phase switch{"approval-launch"=>"approval-launch.intent.json","complete"=>"complete.intent.json","exchange"=>"exchange.intent.json","state"=>"state-"+(++stateRequests).ToString(System.Globalization.CultureInfo.InvariantCulture)+".intent.json",_=>throw new ConsentFault("LOCAL_FIXED_EFFECT_PHASE")};ConsentCore.Need(stateRequests<=64,"LOCAL_SESSION_REQUEST_QUOTA");WriteHeld(name,Base(w=>{w.WriteString("requestId",RequestId);w.WriteString("requestDigest",RequestDigest);w.WriteString("phase",phase);w.WriteString("rpcId",id);w.WriteBoolean("automaticRetryAllowed",false);}));return id;}
 internal void Mark(string state,Exception? failure=null){try{var name=state=="DROPPED"?"dropped.json":"uncertain.json";TransactionFiles.WritePrivate(Id,name,Base(w=>{w.WriteString("status",state);w.WriteString("phase",LastPhase);w.WriteString("failureClass",failure==null?"NONE":Contracts.SafeCode(failure));w.WriteNumber("hresult",failure?.HResult??0);w.WriteString("exceptionType",failure?.GetType().Name??"None");w.WriteBoolean("automaticRetryAllowed",false);}),policy.Owner);}catch{/* A consumed marker is never overwritten or repaired. No auth success follows. */}}
 internal void DropVerifier(){CryptographicOperations.ZeroMemory(verifierBytes);verifierBytes=[];}
 public void Dispose(){DropVerifier();foreach(var f in held)f.Dispose();held.Clear();}
}
