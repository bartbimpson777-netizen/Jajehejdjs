package home.tv;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public class MainActivity extends Activity {
    private static final int COLUMNS = 5;
    private final Handler handler = new Handler();
    private TextView clock;
    private int tileW, tileH, gap;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            clock.setText(new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date()));
            handler.postDelayed(this, 10000);
        }
    };

    @Override
    protected void onResume() {
        super.onResume();
        build(); // список приложений всегда свежий
        handler.post(tick);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(tick);
    }

    @Override
    public void onBackPressed() { } // из домашнего экрана выходить некуда

    private void build() {
        int width = getResources().getDisplayMetrics().widthPixels;
        int side = width / 20;
        gap = width / 60;
        tileW = (width - side * 2 - gap * (COLUMNS - 1)) / COLUMNS;
        tileH = tileW * 9 / 16;

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(side, side / 2, side, side);
        page.setClipChildren(false);
        page.setClipToPadding(false);

        clock = new TextView(this);
        clock.setTextColor(Color.WHITE);
        clock.setTextSize(36);
        clock.setTypeface(android.graphics.Typeface.create("sans-serif-light", 0));
        clock.setGravity(Gravity.RIGHT);
        page.addView(clock, new LinearLayout.LayoutParams(-1, -2));

        PackageManager pm = getPackageManager();
        LinearLayout row = null;
        View first = null;
        int n = 0;
        for (final App a : apps(pm)) {
            if (n % COLUMNS == 0) {
                row = new LinearLayout(this);
                row.setClipChildren(false);
                row.setClipToPadding(false);
                page.addView(row, new LinearLayout.LayoutParams(-1, -2));
            }
            View t = tile(a);
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(tileW, -2);
            p.setMargins(0, gap, n % COLUMNS == COLUMNS - 1 ? 0 : gap, 0);
            row.addView(t, p);
            if (first == null) first = t.findViewById(android.R.id.icon);
            n++;
        }

        ScrollView scroll = new ScrollView(this);
        scroll.setVerticalScrollBarEnabled(false);
        scroll.setClipChildren(false);
        scroll.setBackgroundDrawable(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[] {0xFF1B2440, 0xFF0B0D17, 0xFF24142E}));
        scroll.addView(page);
        setContentView(scroll);
        if (first != null) first.requestFocus();
    }

    private static class App {
        String name;
        Intent intent;
        Drawable image;
        boolean banner;
        String pkg;
    }

    private List<App> apps(PackageManager pm) {
        List<App> list = new ArrayList<App>();
        Set<String> seen = new HashSet<String>();
        seen.add(getPackageName());
        // сначала ТВ-приложения (у них красивые баннеры), потом обычные
        String[] categories = {"android.intent.category.LEANBACK_LAUNCHER", Intent.CATEGORY_LAUNCHER};
        for (String category : categories) {
            Intent query = new Intent(Intent.ACTION_MAIN).addCategory(category);
            for (ResolveInfo r : pm.queryIntentActivities(query, 0)) {
                ActivityInfo info = r.activityInfo;
                if (!seen.add(info.packageName)) continue;
                App a = new App();
                a.pkg = info.packageName;
                a.name = r.loadLabel(pm).toString();
                a.intent = new Intent(Intent.ACTION_MAIN).addCategory(category)
                        .setComponent(new ComponentName(info.packageName, info.name))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (Build.VERSION.SDK_INT >= 20) {
                    a.image = info.loadBanner(pm);
                    a.banner = a.image != null;
                }
                if (a.image == null) a.image = r.loadIcon(pm);
                list.add(a);
            }
        }
        Collections.sort(list, new Comparator<App>() {
            @Override
            public int compare(App x, App y) {
                return x.name.compareToIgnoreCase(y.name);
            }
        });
        App s = new App();
        s.name = "Настройки";
        s.intent = new Intent(Settings.ACTION_SETTINGS);
        s.image = getResources().getDrawable(android.R.drawable.ic_menu_preferences);
        list.add(s);
        return list;
    }

    private View tile(final App a) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setClipChildren(false);

        final FrameLayout card = new FrameLayout(this);
        card.setId(android.R.id.icon);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0x26FFFFFF);
        bg.setCornerRadius(tileW / 18f);
        card.setBackgroundDrawable(bg);

        ImageView image = new ImageView(this);
        image.setImageDrawable(a.image);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int pad = a.banner ? tileH / 20 : tileH / 5;
        image.setPadding(pad, pad, pad, pad);
        card.addView(image, new FrameLayout.LayoutParams(-1, -1));
        box.addView(card, new LinearLayout.LayoutParams(tileW, tileH));

        final TextView label = new TextView(this);
        label.setText(a.name);
        label.setTextColor(Color.WHITE);
        label.setTextSize(14);
        label.setSingleLine(true);
        label.setEllipsize(TextUtils.TruncateAt.END);
        label.setGravity(Gravity.CENTER);
        label.setPadding(0, gap / 2, 0, 0);
        label.setAlpha(0f);
        box.addView(label, new LinearLayout.LayoutParams(tileW, -2));

        card.setFocusable(true);
        card.setClickable(true);
        card.setOnFocusChangeListener(new View.OnFocusChangeListener() {
            @Override
            public void onFocusChange(View v, boolean focused) {
                float scale = focused ? 1.1f : 1f;
                v.animate().scaleX(scale).scaleY(scale).setDuration(150);
                label.animate().alpha(focused ? 1f : 0f).setDuration(150);
                GradientDrawable d = (GradientDrawable) v.getBackground();
                d.setColor(focused ? 0x55FFFFFF : 0x26FFFFFF);
                d.setStroke(focused ? 3 : 0, Color.WHITE);
                if (Build.VERSION.SDK_INT >= 21) v.setElevation(focused ? 24 : 0);
            }
        });
        card.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                open(a.intent);
            }
        });
        // долгое нажатие OK: свойства приложения (удалить, остановить)
        card.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                if (a.pkg != null) {
                    open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + a.pkg)));
                }
                return true;
            }
        });
        return box;
    }

    private void open(Intent i) {
        try {
            startActivity(i);
        } catch (Exception e) {
            android.widget.Toast.makeText(this, "Не удалось открыть", 0).show();
        }
    }
}
