namespace RemoteCommander;
// UI-thread confined: the first cancelled close owns the finite asynchronous drain.
// Repeated closing events cannot start a second drain or end the message loop early.
internal sealed class OwnerCloseDrain
{
 internal bool Running { get; private set; }
 internal bool Completed { get; private set; }
 internal bool Uncertain { get; private set; }
 internal async Task Run(Func<Task> drain)
 {
  if (Running || Completed) return;
  Running = true;
  try { await drain(); }
  catch { Uncertain = true; }
  finally { Completed = true; Running = false; }
 }
}
