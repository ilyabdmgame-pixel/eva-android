package ru.eva.envtest;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.StatusBarManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;

/** Only navigation is allowed here. An intent never supplies JavaScript, text or a voice command. */
public final class EvaDestinations {
    private static final String TAG = "EvaDestinations";
    private static final String PREFIX = "ru.eva.envtest.SHOW.";
    private static final String[] KEYS = {"actions", "notes", "tasks", "materials"};
    private static final String[] NAMES = {"Быстрые действия", "Заметки", "Задачи", "Материалы"};
    private EvaDestinations() {}

    public static boolean allowed(String key) {
        for (String value : KEYS) if (value.equals(key)) return true;
        return false;
    }

    static String panel(Intent intent) {
        String action = intent == null ? null : intent.getAction();
        for (String key : KEYS) if ((PREFIX + key).equals(action)) return key;
        return null;
    }

    public static Intent chat(Context context, String key) {
        return new Intent(context, MainActivity.class)
            .setAction(allowed(key) ? PREFIX + key : Intent.ACTION_MAIN)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }

    static PendingIntent pending(Context context, String key, int code) {
        return PendingIntent.getActivity(context, code, chat(context, key),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // Both the Gradle app and the offline release with a different package use these resources.
    static int resource(Context context, String type, String name) {
        return context.getResources().getIdentifier(name, type, context.getPackageName());
    }

    static void refreshShortcuts(Activity owner) {
        try {
            ShortcutManager manager = owner.getSystemService(ShortcutManager.class);
            if (manager == null || manager.isRateLimitingActive()) return;
            int limit = Math.min(KEYS.length, manager.getMaxShortcutCountPerActivity());
            List<ShortcutInfo> existing = manager.getDynamicShortcuts();
            ArrayList<ShortcutInfo> missing = new ArrayList<>();
            for (int i = 0; i < limit; i++) {
                String key = KEYS[i], id = "eva-" + key;
                boolean present = false;
                for (ShortcutInfo info : existing) if (id.equals(info.getId())) present = true;
                if (present) continue;
                int icon = resource(owner, "drawable", "shortcut_" + key);
                if (icon == 0) continue;
                missing.add(new ShortcutInfo.Builder(owner, id)
                    .setShortLabel(i == 0 ? "Действия" : NAMES[i]).setLongLabel(NAMES[i])
                    .setIcon(Icon.createWithResource(owner, icon))
                    .setIntent(chat(owner, key)).setRank(i).build());
            }
            if (!missing.isEmpty() && !manager.addDynamicShortcuts(missing)) {
                Log.w(TAG, "Launcher deferred shortcut update");
            }
        } catch (RuntimeException unavailable) {
            // Some launchers do not implement shortcuts when the user profile is locked.
            Log.w(TAG, "Shortcut menu unavailable", unavailable);
        }
    }

    private static void hint(Context context, String text) {
        Toast.makeText(context, text, Toast.LENGTH_LONG).show();
    }

    /** Called only by an explicit tap in the Android section of the full chat. */
    static void requestSurface(Activity owner, String target) {
        if (owner.isFinishing() || owner.isDestroyed()) return;
        try {
            if ("widget".equals(target)) {
                AppWidgetManager manager = AppWidgetManager.getInstance(owner);
                if (manager != null && manager.isRequestPinAppWidgetSupported() &&
                        manager.requestPinAppWidget(new ComponentName(owner, EvaWidget.class), null, null)) return;
                hint(owner, "Открой список виджетов в лаунчере и выбери «Ева».");
            } else if ("tile".equals(target)) {
                if (Build.VERSION.SDK_INT >= 33) {
                    StatusBarManager manager = owner.getSystemService(StatusBarManager.class);
                    if (manager != null) {
                        Icon icon = Icon.createWithResource(owner, resource(owner, "drawable", "eva_spark"));
                        manager.requestAddTileService(new ComponentName(owner, EvaQuickTile.class), "Ева", icon,
                            owner.getMainExecutor(), result -> {
                                if (result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED)
                                    hint(owner, "Плитка Евы уже в шторке.");
                                else if (result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED)
                                    hint(owner, "Плитка Евы добавлена.");
                                else if (result != StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED)
                                    hint(owner, "Добавь «Еву» через редактор плиток в шторке.");
                            });
                        return;
                    }
                }
                hint(owner, "Открой редактор плиток в шторке и добавь «Еву».");
            }
        } catch (RuntimeException unavailable) {
            Log.w(TAG, "System picker unavailable", unavailable);
            hint(owner, "Android не открыл окно добавления. Используй системный список виджетов или плиток.");
        }
    }
}
