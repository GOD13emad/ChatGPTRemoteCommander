namespace CommanderOwnerLocal;
internal static class FreshnessWindow
{
 internal static bool TokenCurrent(long now,long lastObserved,long tokenExpiry,double elapsedToken,double tokenBudget)=>now>=lastObserved&&now<tokenExpiry&&double.IsFinite(elapsedToken)&&elapsedToken>=0&&double.IsFinite(tokenBudget)&&tokenBudget>0&&tokenBudget<=300000&&elapsedToken<tokenBudget;
 internal static bool IsFresh(long now,long lastObserved,long tokenExpiry,long stateExpiry,double elapsedState,double elapsedToken,double tokenBudget)=>TokenCurrent(now,lastObserved,tokenExpiry,elapsedToken,tokenBudget)&&stateExpiry>lastObserved&&stateExpiry-lastObserved<=15000&&now<stateExpiry&&double.IsFinite(elapsedState)&&elapsedState>=0&&elapsedState<stateExpiry-lastObserved;
}
