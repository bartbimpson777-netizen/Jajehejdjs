package home.tv;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.view.accessibility.AccessibilityEvent;
import java.util.HashSet;
import java.util.Set;

/** Когда открывается штатный лаунчер, поверх него открывается наш. */
public class HomeService extends AccessibilityService {
    private final Set<String> stock = new HashSet<String>();

    @Override
    protected void onServiceConnected() {
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo r : getPackageManager().queryIntentActivities(home, 0)) {
            String p = r.activityInfo.packageName;
            // настройки тоже объявляют себя "домом", их не трогаем
            if (!p.equals(getPackageName()) && !p.contains("settings")) stock.add(p);
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        CharSequence p = e.getPackageName();
        if (p != null && stock.contains(p.toString())) {
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }

    @Override
    public void onInterrupt() { }
}
