using CommanderOwnerConsent;using CommanderOwnerAcceptance;using CommanderNativeIssuer;using System.Text.Json;
namespace CommanderOwnerLocal;
internal sealed class SessionPolicy:IDisposable
{
 internal readonly ProbeAuthority Authority;internal readonly string ProviderSha,ApprovalSha,UiSha,SourceManifestSha,Fingerprint,Epoch;internal readonly byte[] Bytes;readonly bool elevated;readonly List<FileStream> held=[];
 internal string Owner=>Authority.OwnerSid;internal int Session=>Authority.Session;
 private SessionPolicy(bool admin)
 {
  elevated=admin;Contracts.RequireRoots();Authority=ProbeAuthority.Load(admin);try{
   var f=WindowsGuard.OpenProtected(Path.Combine(Contracts.StateRoot,"local-owner-session-policy.json"),32768);held.Add(f);Bytes=WindowsGuard.Read(f);Fingerprint=Contracts.Hex(Bytes);using var d=ConsentCore.Strict(Bytes);var p=d.RootElement;ConsentCore.Fields(p,"schema","ownerSid","ownerSessionId","enrollmentEpoch","providerSha256","approvalSha256","controlCenterSha256","sourceManifestSha256","nativePolicySha256","oauthPolicySha256","hostPolicySha256","clientPolicySha256","consentSha256","proxySha256","privateRoot","approvalRoot","scope");ConsentCore.Need(ConsentCore.Text(p,"schema")=="RC_LOCAL_OWNER_PROVIDER_POLICY_V1"&&ConsentCore.Text(p,"ownerSid")==Owner&&p.GetProperty("ownerSessionId").GetInt32()==Session,"LOCAL_POLICY_OWNER_SESSION");Epoch=ConsentCore.Text(p,"enrollmentEpoch");ConsentCore.Need(Epoch==ConsentCore.Text(Authority.Native.RootElement,"enrollmentEpoch")&&ConsentCore.Text(p,"scope")=="no-project-selftest-only"&&ConsentCore.Text(p,"privateRoot")==Contracts.PrivateRoot&&ConsentCore.Text(p,"approvalRoot")==Contracts.ApprovalRoot,"LOCAL_POLICY_FIXED_SCOPE");
   ProviderSha=Contracts.Hash(p,"providerSha256");ApprovalSha=Contracts.Hash(p,"approvalSha256");UiSha=Contracts.Hash(p,"controlCenterSha256");SourceManifestSha=Contracts.Hash(p,"sourceManifestSha256");ConsentCore.Need(Contracts.Hash(p,"nativePolicySha256")==Contracts.Hex(Authority.NativeBytes)&&Contracts.Hash(p,"oauthPolicySha256")==Contracts.Hex(Authority.OAuthBytes)&&Contracts.Hash(p,"hostPolicySha256")==Authority.ClientPolicy.HostPolicySha256&&Contracts.Hash(p,"clientPolicySha256")==Contracts.Hex(Authority.ClientPolicy.Bytes)&&Contracts.Hash(p,"consentSha256")==ProbeAuthority.ConsentPin&&Contracts.Hash(p,"proxySha256")==Authority.ClientPolicy.ProxySha256,"LOCAL_POLICY_EXISTING_AUTHORITY_PINS");
   var expected=Path.Combine(Contracts.ProgramRoot,admin?Contracts.ApprovalName:Contracts.ProviderName);ConsentCore.Need(Path.GetFullPath(Environment.ProcessPath??"").Equals(expected,StringComparison.OrdinalIgnoreCase),"LOCAL_PROTECTED_ROLE_IMAGE_REQUIRED");held.Add(NativeImage.OpenPinned(expected,admin?ApprovalSha:ProviderSha,Contracts.ProgramRoot));held.Add(NativeImage.OpenPinned(Path.Combine(Contracts.ProgramRoot,Contracts.ProviderName),ProviderSha,Contracts.ProgramRoot));held.Add(NativeImage.OpenPinned(Path.Combine(Contracts.ProgramRoot,Contracts.ApprovalName),ApprovalSha,Contracts.ProgramRoot));
  }catch{Dispose();throw;}
 }
 internal static SessionPolicy Load(bool admin)=>new(admin);
 internal void Revalidate(){Authority.Revalidate();Authority.ClientPolicy.DemandOwner(WindowsGuard.Inspect(),elevated);using var f=WindowsGuard.OpenProtected(Path.Combine(Contracts.StateRoot,"local-owner-session-policy.json"),32768);ConsentCore.Need(WindowsGuard.Read(f).SequenceEqual(Bytes),"LOCAL_SESSION_POLICY_CHANGED");}
 public void Dispose(){foreach(var f in held)f.Dispose();held.Clear();Authority.Dispose();}
}
